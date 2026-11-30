---
title: 'Story 3.2 (lot 1) : Infrastructure email et 3 emails clientes (confirmation, échec/expiration CB, remboursement automatique)'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: 'acc6825c9aa5e037754d0cd2aff923119bd30b38'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Aucune acheteuse ne reçoit d'email après son paiement : ni confirmation avec lien de suivi, ni lien de reprise après échec ou expiration CB, ni avis de remboursement automatique ; les jetons de suivi et de reprise bruts ne sont de plus pas récupérables (seul leur hash est stocké).

**Approach:** Ajouter la table `email_logs`, des gabarits `react-email` aux couleurs de la marque et un service d'envoi post-commit déclenché par le webhook, le cron et le remboursement, en rendant les jetons dérivables par HMAC pour pouvoir reconstruire les liens.

## Boundaries & Constraints

**Always:**
- Dépendances `react-email@6.11.16` (+ paquets `@react-email/*` nécessaires au rendu) ; gabarits blanc / doré `#C5A049` / rose poudré, en français, avec version texte ; charte et accessibilité de `DESIGN.md` (contraste, liens soulignés). Envoi via le port `EmailSender` (no-op sans `RESEND_API_KEY`) ; respect de `AD-1` (`tests/unit/ad1-boundaries.test.ts` vert).
- `email_logs` (migration Drizzle générée) : `type`, `related_id`, destinataire, `status` (`PENDING`/`SENT`/`FAILED`), `provider_message_id`, `error_code`, dates ; `UNIQUE(type, related_id)` pour l'idempotence. Insérer `PENDING` avant l'envoi, `SENT`/`FAILED` après ; un doublon `SENT` n'est jamais renvoyé. Aucun envoi dans une transaction SQL ; une erreur d'email ne fait jamais échouer webhook, cron ni remboursement. `stdout` sans destinataire ni contenu (identifiants techniques seulement).
- Jetons dérivables : `recoveryToken = HMAC-SHA256(secret, 'recovery:' + checkoutIntentId)` (id de l'intent généré côté application avant insertion) et `trackingToken = HMAC-SHA256(secret, 'tracking:' + orderNumber)`, 256 bits hex ; seuls les hash restent stockés/recherchés (`recovery_token_hash`, `tracking_token_hash`). Secret = `resolveCheckoutHmacSecret()`. Les intents/commandes existants ne changent pas.
- Emails : (1) `ORDER_CONFIRMATION` après `ORDER_CREATED`/`RECOVERED` : numéro `CMD-…`, lignes, total, livraison, mention de régime TVA (`vat_mention`, art. 293 B), fenêtre d'expédition précommande ou retrait Toulouse le cas échéant, lien `{NEXT_PUBLIC_SITE_URL}/suivi/{trackingToken}` et lien du reçu Stripe si `orders.receipt_url` est connu (envoi après `recordStripeReceipt`) ; (2) `PAYMENT_FAILED_OR_EXPIRED` : sur webhook `payment_failed`/`canceled` (`RELEASED`) et sur expiration par le cron, uniquement si l'intent a un `payment_intent_id` (jamais pour un panier abandonné sans clic sur Payer), lien `…/commande/reprise/{recoveryToken}` ; (3) `AUTO_REFUND` après succès de `refundIntent` (webhook et relance cron) : montant remboursé, motif (article indisponible), aucune commande créée.

**Never:**
- Alertes admin (nouvelle commande, seuil bas), emails `SHIPPED`/`READY_FOR_PICKUP`/annulation, compte/mot de passe oublié, facture PDF, relance automatique des `FAILED` (reportés dans `deferred-work.md`).
- Jeton brut stocké en base ou journalisé, PII dans les logs, rendu React hors Node.js, modification du tunnel, de `initiate-payment` ou de la logique de réservation.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Confirmation | webhook `succeeded` -> `ORDER_CREATED` | 1 email `ORDER_CONFIRMATION` avec lien `/suivi/{token}` dont le hash = `orders.tracking_token_hash` | `FAILED` journalisé, webhook `200` |
| Précommande / Toulouse | ligne `PREORDER` ou zone `LOCAL_TOULOUSE` | Mention fenêtre d'expédition / retrait dans le corps | N/A |
| Échec CB | webhook `payment_failed`, intent avec PI | 1 email avec lien de reprise dont le hash = `recovery_token_hash` | idem |
| Expiration | cron expire un intent `PAYMENT_CREATED` | 1 email ; intent `INITIATED` sans PI : aucun | idem |
| Remboursement auto | `OVERSOLD_REFUNDED`/`EXPIRED_REFUNDED`, `refundIntent` OK | 1 email `AUTO_REFUND` ; échec Stripe : aucun | idem |
| Idempotence | rejeu du webhook / second passage cron | Pas de second email (`UNIQUE(type, related_id)`) | N/A |
| Sans clé Resend | `RESEND_API_KEY` vide | Pas d'appel réseau, ligne `email_logs` cohérente | Aucune erreur |

</frozen-after-approval>

## Code Map

- `package.json`, `src/db/schema/{emails.ts,index.ts}`, `drizzle/0008_*` -- dépendances, table `email_logs`, migration générée par `pnpm db:generate`.
- `src/emails/*` (gabarits react-email) et `src/modules/notifications/{index.ts,repository.ts}` + `src/infra/db/*` (dépôt `email_logs`) -- service `sendTransactionalEmail` (idempotence, statuts), câblé dans `src/lib/container.ts` ; port `EmailSender` et adaptateur `src/infra/resend/index.ts` inchangés.
- `src/modules/checkout-orders/{crypto.ts,index.ts,repository.ts}`, `src/infra/db/checkout-repository.ts` -- `deriveRecoveryToken`/`deriveTrackingToken`, `id` d'intent fourni à l'insertion, remplacement de `generateRecoveryToken`/`generateTrackingToken` aléatoires, résultats webhook/cron exposant `checkoutIntentId`/`orderId`, déclenchement post-commit des 3 emails (`handleStripeWebhook`, `runExpirationCron`, `runPostCommitRefund`).
- `tests/unit/{notifications.test.ts,checkout-webhook.test.ts,checkout-cron.test.ts}` -- matrice complète, dérivation des jetons, idempotence ; mettre à jour les faux fournisseurs.

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `src/db/schema/*`, `drizzle/0008_*` -- `react-email` et `email_logs` -- journal d'envoi.
- [x] `src/emails/*`, `src/modules/notifications/*`, `src/infra/db/*`, `src/lib/container.ts` -- gabarits et service d'envoi idempotent -- `FR19`, `AD-9`.
- [x] `src/modules/checkout-orders/*`, `src/infra/db/checkout-repository.ts` -- jetons dérivés et 3 déclencheurs post-commit -- `FR12`, `FR19`.
- [x] `tests/unit/*` -- matrice I/O, hash des liens, idempotence -- `NFR1`.

**Acceptance Criteria:**
- Given une commande payée, when le webhook la confirme (même rejoué), then exactement un email de confirmation part avec un lien `/suivi/{token}` dont le hash correspond à `tracking_token_hash` et aucun jeton brut n'est stocké.
- Given un paiement échoué, expiré ou remboursé automatiquement, when le cron ou le webhook s'exécute, then l'acheteuse reçoit un seul email adapté et une panne Resend ne casse ni le webhook, ni le cron, ni le remboursement.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-markSent / EC-1 / VG-other / EC-14 | blind-hunter, edge-case, verification-gap | `sendOnce` : `markSent` qui échoue après un envoi réussi, `markSent`/`markFailed` sans garde de statut | medium | patch | L'email est parti mais la ligne passe `FAILED` puis est reprise et renvoyée (doublon) ; un `markFailed` tardif peut écraser `SENT`. Séparer les `try`, ne jamais `markFailed` après un envoi réussi, garder `status = 'PENDING'` dans les `UPDATE`. |
| EC-15 | edge-case | `NEXT_PUBLIC_SITE_URL` absent en production | medium | patch | Les emails contiendraient des liens `http://localhost:3000` ; en production sans URL de site, ne pas envoyer et journaliser l'erreur technique. |
| VG-1 | verification-gap | CI : `notifications.test.ts` absent de l'étape Postgres | high | patch | Les tests SQL des emails (hash des liens = hash stockés, doublons) ne tournent jamais en CI ; ajouter `notifications`, `checkout-webhook` et `checkout-cron` à la liste de l'étape Postgres. |
| BH-FAILED / EC-2 / EC-3 / BH-PENDING | blind-hunter, edge-case | `FAILED` jamais rejoué, `PENDING` bloqué après crash | medium | defer | Relance automatique exclue par le frozen (`Never`) ; à traiter par un balayage cron (`FAILED`, `PENDING` périmé) dans un lot ultérieur (`deferred-work.md`). |
| BH-retention | blind-hunter | `email_logs.recipient_email` sans purge | medium | defer | Donnée personnelle sans durée de conservation ; politique de purge à ajouter au cron (`deferred-work.md`). |
| BH-legacy / EC-4 / EC-5 / VG-2 | blind-hunter, edge-case, verification-gap | liens dérivés pour des intents/commandes antérieurs ou après rotation du secret | low | reject | Le projet n'est pas en production (Stripe test, base locale) : aucune donnée antérieure à migrer ; la rotation du secret est documentée dans les `Design Notes` du spec. |
| BH-latence / EC-6 / EC-7 | blind-hunter, edge-case | emails envoyés en ligne dans webhook et cron | low | reject | Un envoi Resend dure quelques centaines de ms ; le verrou du cron évite tout chevauchement ; échec de l'email jamais bloquant. |
| BH-cancel / EC-8 / EC-9 | blind-hunter, edge-case | email d'expiration malgré `cancelFailures`, email d'échec puis confirmation | low | reject | Cas rare (paiement abouti pile à l'expiration, ou nouvel essai réussi après `payment_failed`) hérité de la libération immédiate imposée par la 2.4 ; le tie-breaker confirme la commande. |
| BH-clé unique / BH-sujet unique | blind-hunter | une seule ligne par intent, sujet unique `FAILED`/`EXPIRED` | low | reject | Un email par intent est le comportement voulu (`UNIQUE(type, related_id)`). |
| EC-10 / EC-11 / EC-12 / EC-13 / EC-16 | edge-case | `checkoutIntentId` nul, copie « totalité », `guestEmail` vide, destinataire retake | false | reject | Incidents créés avec l'id d'intent ; montant reçu = total avant tout remboursement ; `guest_email NOT NULL` ; destinataire inchangé entre essais. |
| BH-codes d'erreur / BH-logs | blind-hunter | `SEND_FAILED` unique, logs minces | low | reject | Pas de conséquence métier ; même pattern que les remboursements. |

## Design Notes

- Dériver les jetons plutôt que les stocker : un envoi tardif (cron, relance de remboursement) peut reconstruire le lien sans conserver de secret en base ; une rotation du secret ne casse que les envois ultérieurs, pas les liens déjà émis (la recherche se fait par hash stocké).
- Un clic sur Payer crée le `PaymentIntent` : seul un intent avec `payment_intent_id` correspond à une vraie tentative de paiement et justifie l'email d'échec/expiration (pas de relance de panier abandonné).

## Verification

**Commands:**
- `pnpm db:generate && pnpm typecheck && pnpm lint && pnpm test` -- expected: migration propre, 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/notifications.test.ts tests/unit/checkout-webhook.test.ts tests/unit/checkout-cron.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build` -- expected: build `standalone` OK (rendu react-email en runtime Node.js).
