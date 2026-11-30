---
title: 'Story 3.2 (lot 2) : Alertes admin par email — nouvelle commande et franchissement du seuil de stock bas'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: '7ab0c90042a4db9194534cfb0f9599dc238b26d0'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La créatrice n'est prévenue ni de l'arrivée d'une nouvelle commande, ni du moment où un produit passe sous son seuil de stock ou de quota précommande ; elle doit surveiller l'application.

**Approach:** Réutiliser l'infrastructure email du lot 1 pour envoyer à `store_settings.admin_alert_email`, après commit du webhook, une alerte « nouvelle commande » et, sur franchissement descendant exact du seuil (calculé dans la transaction de confirmation), une alerte « stock bas ».

## Boundaries & Constraints

**Always:**
- Nouveaux types `email_logs` : `NEW_ORDER_ALERT` et `LOW_STOCK_ALERT`, `related_id` = id de la commande (un seul email par type et par commande, même si plusieurs produits franchissent le seuil) ; mise à jour de la contrainte `email_logs_type_chk` et de `EMAIL_LOG_TYPES` par migration Drizzle générée (`pnpm db:generate`). Envoi par le service du lot 1 (idempotence, statuts `PENDING`/`SENT`/`FAILED`, aucune erreur propagée, logs sans PII).
- Franchissement : dans `processPaymentWebhookInTx`, pour chaque ligne confirmée, pool = `reserved_pool` figé de la réservation ; `previousAvailable` / `nextAvailable` = capacité du pool avant/après la mise à jour (`stock_quantity`, ou `preorder_quota - preorder_sold_count` borné à `0`) ; alerte seulement si `previousAvailable > low_stock_threshold && nextAvailable <= low_stock_threshold` (seuil du produit). Le résultat du webhook expose la liste `{ productId, title, pool, remaining, threshold }` ; aucune écriture supplémentaire en base ni changement des verrous. S'applique aussi à la récupération tardive (`RECOVERED`).
- Envoi uniquement après `ORDER_CREATED`/`RECOVERED`, hors transaction SQL, après l'email de confirmation ; destinataire `adminAlertEmail` lu via le module `settings` (vide ou absent : pas d'envoi, log technique). Contenu en français, gabarits du lot 1 : nouvelle commande (numéro `CMD-…`, type classique/précommande/mixte, lignes, total, zone de livraison, sans téléphone ni adresse complète) ; stock bas (produit, pool concerné, quantité restante, seuil).
- Sans `NEXT_PUBLIC_SITE_URL` aucun lien n'est requis (pas de page admin encore) ; respect de `AD-1`.

**Never:**
- Emails d'expédition, retrait, annulation ou compte ; relance des `FAILED` ; page ou lien `/admin/*` ; modification du calcul de `disponible_vente` ou des verrous `products` ; alerte pour les commandes remboursées ou ignorées (`IGNORED_*`, `OVERSOLD_REFUNDED`, `EXPIRED_REFUNDED`).
- PII client (email, téléphone, adresse) dans le contenu des alertes ou les logs.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Nouvelle commande | `ORDER_CREATED` | 1 email `NEW_ORDER_ALERT` à `admin_alert_email` | Échec Resend -> `FAILED`, webhook `200` |
| Franchissement exact | seuil `3`, stock `4`, vente de 1 | 1 email `LOW_STOCK_ALERT` (reste `3`) | idem |
| Déjà sous le seuil | stock `3`, vente de 1 (`2`) | Aucune alerte stock | N/A |
| Plusieurs produits | 2 produits franchissent le seuil | 1 seul email listant les 2 | N/A |
| Précommande | pool `PREORDER`, quota restant `4`->`3` | Alerte sur le quota restant | N/A |
| Rejeu | même `event.id` | Aucun second email | N/A |
| Remboursée / ignorée | `OVERSOLD_REFUNDED`, `IGNORED_*` | Aucune alerte | N/A |
| Sans destinataire | `admin_alert_email` vide | Aucun envoi, log technique | Aucune erreur |

</frozen-after-approval>

## Code Map

- `src/db/schema/emails.ts`, `drizzle/0009_*` -- `EMAIL_LOG_TYPES`, contrainte `email_logs_type_chk` (migration générée, jamais éditée à la main).
- `src/emails/{new-order-alert.tsx,low-stock-alert.tsx}` -- gabarits (modèle `src/emails/auto-refund.tsx` et `layout.tsx`).
- `src/modules/notifications/index.ts` -- `sendNewOrderAlert`, `sendLowStockAlert` (réutiliser `sendOnce`).
- `src/infra/db/checkout-repository.ts` (`processPaymentWebhookInTx` CONFIRM, boucle de mise à jour des quantités) et `src/modules/checkout-orders/{repository.ts,index.ts}` -- `lowStock` dans `ProcessPaymentWebhookResult`, déclenchement post-commit dans `handleStripeWebhook` après `notifyOrderConfirmation` ; lecture de `adminAlertEmail` (dépendance `getStoreSettings` déjà injectée) ; `findOrderEmailData` existant réutilisable.
- `tests/unit/{notifications.test.ts,checkout-webhook.test.ts}` -- matrice I/O (suites Postgres incluses) ; `ad1-boundaries.test.ts` vert.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/emails.ts`, `drizzle/0009_*` -- nouveaux types d'email -- journal.
- [x] `src/emails/*`, `src/modules/notifications/index.ts` -- gabarits et envoi des 2 alertes -- `FR19`, `AD-9`.
- [x] `src/infra/db/checkout-repository.ts`, `src/modules/checkout-orders/*` -- détection du franchissement et déclenchement post-commit -- `AD-3`/`AD-9`.
- [x] `tests/unit/*` -- matrice complète, exactitude du franchissement, idempotence -- `NFR1`.

**Acceptance Criteria:**
- Given une commande confirmée par le webhook, when un produit passe de `> seuil` à `<= seuil`, then un seul email « stock bas » part à l'adresse d'alerte, et aucun autre ne part tant que le stock reste sous le seuil.
- Given une commande confirmée, when le webhook est rejoué ou Resend est en panne, then au plus un email « nouvelle commande » est envoyé et le webhook répond `200`.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 / EC-1 | blind-hunter, edge-case | `notifyAdminAlerts` : un seul `try/catch` pour les deux envois | medium | patch | Si `sendNewOrderAlert` lève, l'alerte « stock bas » n'est jamais tentée : la créatrice rate le franchissement. Isoler chaque envoi. |
| VG-1 | verification-gap | dérivation `kind` CLASSIC/PREORDER/MIXED | medium | patch | Inverser les branches ne fait échouer aucun test (assertions `CLASSIC`, `Précommande` en majuscule, rendu direct `MIXED`) ; ajouter les cas mixte et tout-précommande. |
| BH-2 / EC-2 / VG-note | blind-hunter, edge-case, verification-gap | crossing non persisté, pas de reprise après panne | medium | reject | Décidé dans le spec (Design Notes : perte acceptée si crash) et couvert par le report du balayage cron des emails `FAILED` dans `deferred-work.md`. |
| EC-3 | edge-case | `nextAvailable` négatif en stock classique | false | reject | La confirmation vérifie `capacité >= quantité` avant toute écriture (sinon chemin de remboursement) : jamais négatif. |
| EC-4 | edge-case | produit absent / seuil nul | false | reject | `low_stock_threshold` est `NOT NULL` ; un produit absent du verrou passe déjà par le chemin « stock insuffisant » avant le calcul. |
| EC-5 / EC-7 / BH-8 | edge-case, blind-hunter | adresse d'alerte invalide ou vide non journalisée | low | reject | Adresse validée par les réglages ; l'absence est journalisée techniquement, sans effet métier. |
| EC-6 | edge-case | commande sans lignes | low | reject | Une commande confirmée a toujours au moins une ligne. |
| BH-3 | blind-hunter | double lecture `findOrderEmailData`, latence | low | reject | Deux lectures indexées et un appel Resend de quelques centaines de ms ; échec jamais bloquant. |
| BH-4 | blind-hunter | formule de franchissement sans test hors Postgres | low | reject | Formule de deux comparaisons, testée en Postgres (exact, sous seuil, multi-unités, deux produits, précommande) et ces suites tournent en CI (étape ajoutée au lot 1). |
| BH-5 / BH-6 / BH-9 | blind-hunter | contenu des emails, typage `split(':')`, migration sans newline | low | reject | Aucun effet fonctionnel ; clés `uuid:POOL` sans ambiguïté. |
| EC-claim | edge-case | fichier de test de la matrice | false | reject | La matrice est couverte dans `notifications.test.ts`, déclaré en CI. |

## Design Notes

- Le calcul se fait dans la transaction, sur les lignes `products` déjà verrouillées (`ORDER BY id ASC FOR UPDATE`) : `previousAvailable` est exact même en cas de ventes concurrentes ; seul l'envoi est hors transaction.
- Une alerte par commande (et non par produit) évite un envoi par ligne et tient dans la clé unique `(type, related_id)` existante.

## Verification

**Commands:**
- `pnpm db:generate && pnpm typecheck && pnpm lint && pnpm test` -- expected: migration propre, 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/notifications.test.ts tests/unit/checkout-webhook.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build` -- expected: build `standalone` OK.
