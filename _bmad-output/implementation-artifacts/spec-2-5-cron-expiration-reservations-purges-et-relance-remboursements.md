---
title: 'Story 2.5 (livrable 1) : Cron 60 s d''expiration des réservations, purges et relance des remboursements'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: '9bf8cb75fbb7bdb5b6630acc3036951504f4c77a'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Les tentatives de paiement abandonnées gardent leurs réservations `RESERVED` (et leur `PaymentIntent` actif) indéfiniment, les tables éphémères ne sont jamais purgées, et un remboursement `REFUND_PENDING`/`REFUND_FAILED` (Story 2.5 livrable 2) n'est jamais relancé.

**Approach:** Exposer `POST /api/internal/cron/expire-reservations`, appelée toutes les `60 s` par Coolify avec un secret, qui sous verrou consultatif expire par lots les intents dépassés, annule leurs `PaymentIntent`, purge les données éphémères et relance les remboursements ouverts.

## Boundaries & Constraints

**Always:**
- Sécurité : `Authorization: Bearer <secret>` comparé via `sha256(header)` vs `sha256(CRON_SECRET)` avec `crypto.timingSafeEqual` ; `CRON_SECRET` absent -> `500` (échec fermé), en-tête absent/faux -> `401` sans détail. Route `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `Cache-Control: no-store`, passe par `getContainer().checkoutOrders` (AD-1).
- Verrou : `pg_try_advisory_lock(hashtext('cron_expire_reservations'))` ; non obtenu -> `200 { skipped: true }`, aucune écriture. Les écritures d'expiration sont dans une transaction courte ; **aucun appel Stripe dans une transaction SQL**.
- Expiration par lots (100, 5 lots max par appel) : intents `INITIATED`/`PAYMENT_CREATED` avec `expires_at <= now` sélectionnés `FOR UPDATE SKIP LOCKED` ; dans la même transaction réservations `RESERVED` -> `EXPIRED`, `promotion_redemptions` `RESERVED` -> `EXPIRED`, intent -> `EXPIRED`. **Après commit**, `paymentProvider.cancelIntent` (tolérant `already succeeded`) pour chaque `payment_intent_id` ; une erreur d'annulation est journalisée (sans PII) sans interrompre le lot — un paiement tardif est repris par le tie-breaker du webhook.
- Purges : lignes `rate_limits` avec `expires_at <= now` ; `checkout_intents` de statut `INITIATED`, `EXPIRED` ou `RELEASED` créés il y a plus de `30 jours` (cascade sur réservations/promos). Jamais les intents `CONFIRMED`, `EXPIRED_RECOVERY_CONFIRMED`, `*_REFUNDED`.
- Relance remboursements : `payment_incidents` `OPEN` de kind `REFUND_PENDING` ou `REFUND_FAILED` créés il y a plus de `2 min`, avec `refundIntent` utilisant la `idempotencyKey`/`amountCents` stockées dans `details` (même clé que l'original) ; succès -> `RESOLVED` + `refundId`, échec -> reste `OPEN` `REFUND_FAILED`. Au plus `20` incidents par appel.
- Réponse `200` JSON de compteurs (`expiredIntents`, `cancelFailures`, `purgedRateLimits`, `purgedIntents`, `refundsRetried`) ; `CRON_SECRET` documenté dans `.env.example` avec la commande `curl` à planifier dans Coolify.

**Never:**
- Page `/commande/reprise/[token]`, relance des PDF `PENDING` (aucune facture avant Story 3.1), emails/alertes (Épic 3), nouvelle migration de schéma.
- Libérer du stock physique (aucune modification de `stock_quantity`/`preorder_sold_count`), supprimer des commandes, annuler un `PaymentIntent` dans une transaction SQL.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Auth invalide | secret absent/faux | `401`, 0 requête DB | `CRON_SECRET` non défini -> `500` |
| Expiration nominale | 3 intents `PAYMENT_CREATED` dépassés | intents/réservations/promos `EXPIRED`, `cancelIntent` x3, compteurs `200` | Annulation en erreur -> `cancelFailures`, expiration conservée |
| Paiement déjà abouti | `cancelIntent` signale `already succeeded` | Pas d'erreur ; intent déjà `EXPIRED`, le webhook tardif le récupère | N/A |
| Intent non dépassé | `expires_at > now` ou statut `CONFIRMED` | Intact | N/A |
| Concurrence | 2 appels simultanés | Un seul traite ; l'autre `200 { skipped: true }` | N/A |
| Purge | intents `EXPIRED` > 30 j ; `CONFIRMED` > 30 j | Premiers supprimés avec cascade ; `CONFIRMED` conservés ; `rate_limits` expirés supprimés | N/A |
| Relance remboursement | incident `REFUND_FAILED` `OPEN` > 2 min | `refundIntent` même clé -> `RESOLVED` | Échec -> reste `OPEN` |

</frozen-after-approval>

## Code Map

- `src/app/api/internal/cron/expire-reservations/route.ts` -- nouveau Route Handler (modèle `src/app/api/webhooks/stripe/route.ts`) ; contrôle du secret, appel module.
- `src/modules/checkout-orders/{crypto.ts,repository.ts,index.ts}` -- helper `verifyCronSecret` (`timingSafeEqual`), nouveau port repository (`expireDueCheckoutIntents`, `purgeEphemeralData`, `listOpenRefundIncidents`, `resolvePaymentIncident` existant) et `runExpirationCron(now)` ; réutiliser `runPostCommitRefund`-style de 2.5.
- `src/infra/db/checkout-repository.ts` -- implémentation PG (verrou `pg_try_advisory_lock` sur connexion dédiée, `FOR UPDATE SKIP LOCKED`, suppressions) ; ne pas toucher `processPaymentWebhookInTx`.
- `src/infra/stripe/index.ts` -- `cancelIntent`/`refundIntent` inchangés.
- `.env.example` -- `CRON_SECRET`.
- `tests/unit/{checkout-cron.test.ts,checkout-cron-route.test.ts}` -- tests PG (modèle `tests/unit/checkout-webhook.test.ts`) et route ; `tests/unit/ad1-boundaries.test.ts` doit rester vert.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/checkout-orders/{crypto.ts,repository.ts,index.ts}` + `src/infra/db/checkout-repository.ts` -- port, verrou consultatif, expiration par lots, purges, relance remboursements -- `AD-3`/`AD-4`.
- [x] `src/app/api/internal/cron/expire-reservations/route.ts`, `.env.example` -- route sécurisée et configuration -- `AD-11`.
- [x] `tests/unit/{checkout-cron.test.ts,checkout-cron-route.test.ts}` -- matrice complète dont concurrence de 2 appels et `already succeeded` -- `FR12`, `NFR1`.

**Acceptance Criteria:**
- Given des intents dépassés, when le cron s'exécute (y compris deux fois simultanément), then chaque intent est expiré une seule fois, ses réservations/promos sont libérées sans toucher aux quantités physiques et son `PaymentIntent` est annulé hors transaction.
- Given un secret invalide ou absent, when la route est appelée, then aucune lecture/écriture DB n'a lieu.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| EC-1 / BH-2 | edge-case, blind-hunter | `runWithCronLock` unlock avalé | medium | patch | Verrou de session resté sur une connexion rendue au pool : tous les appels suivants répondent `skipped` en `200` sans alerte ; journaliser et forcer `pg_advisory_unlock_all`. |
| VG-1 / EC-18 / EC-19 / BH-11 | verification-gap, edge-case, blind-hunter | `runExpirationCron` boucle de lots, plafond, `paymentIntentId` nul ; garde CI | medium | patch | Inverser la condition d'arrêt, plafonner à 1 lot ou retirer la garde `null` ne fait échouer aucun test ; tests mockés à ajouter, `canConnectPg` doit échouer en CI sans `DATABASE_URL`. |
| VG-2 | verification-gap | `listOpenRefundIncidents` filtres | medium | patch | Élargir le filtre `kind` ou retirer les gardes `typeof` ne fait échouer aucun test ; ajouter incidents mal formés, autre `kind`, déjà `RESOLVED`. |
| BH-1 / VG-note / EC-3 / EC-20 | blind-hunter, verification-gap, edge-case | annulation Stripe en échec jamais rejouée | medium | reject | Conception actée dans `Design Notes` : un PaymentIntent resté payable puis réglé est repris ou remboursé par le tie-breaker (2.5 livrable 2, testé) ; `cancelIntent` tolère déjà `already succeeded` (`stripe-provider.test.ts:102`). |
| EC-7 / BH-3 / BH-8 | edge-case, blind-hunter | remboursements en échec permanent monopolisent les 20 places | low | reject | Exige > 20 incidents durablement en échec ; correctif (compteur/backoff) ajoute une colonne ou un état. |
| EC-6 / BH-5 | edge-case, blind-hunter | durée de run sans plafond | low | reject | Le verrou empêche tout chevauchement ; pire cas 500 annulations séquentielles, jamais atteint (lots de 100, purge 60 s). |
| EC-5 | edge-case | `runPostCommitRefund` qui lève | false | reject | La fonction capture toutes ses erreurs en interne (livrable 2) et ne relance jamais. |
| EC-8 / EC-9 / BH-4 | edge-case, blind-hunter | `details` mal formé ou montant invalide | low | reject | `details` n'est écrit que par notre transaction webhook (entier validé) ; aucun producteur externe. |
| EC-10 / EC-11 / BH-6 | edge-case, blind-hunter | purge : lignes référencées, suppression non bornée | false | reject | Seuls `INITIATED`/`EXPIRED`/`RELEASED` sont purgés : aucune commande (`ON DELETE SET NULL`) ni incident ouvert sur ces statuts ; Stripe n'envoie plus de webhook après 30 jours. |
| EC-12 / BH-7 | edge-case, blind-hunter | `UPDATE` sans garde de statut | false | reject | Lignes verrouillées `FOR UPDATE SKIP LOCKED` dans la même transaction, statut filtré à la sélection. |
| EC-13 / BH-9 | edge-case, blind-hunter | schéma `Bearer` sensible à la casse, secret trimé | low | reject | Le `curl` documenté utilise `Bearer` ; aucun client réel concerné. |
| EC-14 / EC-15 / BH-9 | edge-case, blind-hunter | route sans try/catch, pas de rate-limit/IP allow-list | low | reject | Exception -> `500` Next, secret fort exigé ; durcissement réseau relève de Traefik/Coolify. |
| EC-16 / BH-10 | edge-case, blind-hunter | `getPgClient` couplé à l'état global, méthodes optionnelles | low | reject | Même pattern que `getDb()` ; un oubli de câblage échoue en `500` visible au premier appel. |
| EC-17 / BH-11 | edge-case, blind-hunter | tests : concurrence `>= 3`, spies non restaurés, base partagée | low | reject | Le compteur exact d'annulations par intent protège l'exactement-une-fois ; effets limités à la base de dev. |
| EC-2 / EC-4 | edge-case | `reserve()` épuise le pool, expiration partielle | low | reject | Pool `max: 10` ; échec d'un lot remonte `500` et le prochain appel reprend. |

## Design Notes

- L'expiration est commitée **avant** l'annulation Stripe : si l'annulation échoue ou répond `already succeeded`, le webhook tardif (tie-breaker déjà livré) récupère ou rembourse ; l'ordre inverse laisserait un stock réservé en cas d'erreur réseau.
- Verrou consultatif de session : l'acquérir et le libérer sur la même connexion réservée (`pg_advisory_unlock` dans `finally`).

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur ; seuls les 2 échecs préexistants (`checkout-ui`, `checkout-payment-api`) tolérés.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/checkout-cron.test.ts tests/unit/checkout-cron-route.test.ts tests/unit/checkout-webhook.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build` -- expected: build `standalone` OK.
