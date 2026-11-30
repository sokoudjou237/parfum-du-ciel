---
title: 'Story 2.4 : Traitement idempotent des webhooks Stripe et création atomique des commandes'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: '891605a4f11baea197565b7a4207b0c4588e6c6c'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Aucune commande n'existe après un paiement Stripe : pas de route `/api/webhooks/stripe`, ni tables `orders`/`order_items`/`webhook_events`/`payment_incidents`, ni confirmation définitive du stock, des quotas précommande et des codes promo.

**Approach:** Ajouter le schéma + migration, la route Node.js lisant le corps brut et vérifiant la signature via `paymentProvider.verifyWebhook`, et une transaction SQL courte, dédupliquée par `webhook_events`, qui confirme (`payment_intent.succeeded`) ou libère (`payment_failed` / `canceled`) la tentative de paiement.

## Boundaries & Constraints

**Always:**
- `AD-1` : la route n'importe jamais `stripe` ni `src/infra/**` ; elle passe par `getContainer().checkoutOrders` et le port `PaymentProvider`. Route `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `Cache-Control: no-store`, corps lu via `request.text()` ; signature invalide ou absente -> `400` avant tout `JSON.parse`.
- `webhook_events` : `UNIQUE(provider, event_id)` ; doublon -> `200` idempotent sans effet. L'insertion se fait dans la même transaction que les effets métier (rollback complet -> Stripe réessaie, `500`).
- `succeeded` : verrouille `products ORDER BY id ASC FOR UPDATE`, puis par `stock_reservations.reserved_pool` décrémente `stock_quantity` (`CLASSIC`) ou incrémente `preorder_sold_count` (`PREORDER`), passe réservations et `promotion_redemptions` à `CONFIRMED` (+ `order_id`), `checkout_intents` à `CONFIRMED` (`confirmed_at`), génère un jeton de suivi 256 bits (seul `tracking_token_hash` SHA-256 est stocké), insère `orders` + `order_items` avec snapshots complets issus des snapshots du `checkout_intent`. `order_number = CMD-AAAA-[10 Base32 Crockford]` aléatoire non séquentiel (retry sur collision). `status = 'PREORDER_PAID'` dès `>= 1` ligne `PREORDER`, sinon `'PAID'` ; `order_type` repris de l'intent.
- `payment_failed` / `canceled` : réservations -> `RELEASED`, redemptions -> `RELEASED`, intent -> `RELEASED` ; jamais de modification de `stock_quantity`/`preorder_sold_count`.
- `orders.user_id` nullable indexé, sans FK (ajoutée Story 3.4). Aucune PII dans les logs.

**Never:**
- Périmètre Story 2.5 : cron `60 s`, récupération tardive (`EXPIRED_RECOVERY_CONFIRMED`), `OVERSOLD_REFUNDED` / `EXPIRED_REFUNDED`, `/commande/reprise/[token]`, remboursement automatique. Périmètre Épic 3 : facture PDF, emails, `/suivi`.
- Stock négatif, appel Stripe/réseau dans la transaction SQL, parsing JSON avant vérification HMAC, log du corps brut ou de la signature.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Succès classique | `succeeded`, intent `PAYMENT_CREATED`, lignes `CLASSIC` | `200` ; `stock_quantity` décrémenté, `orders.status = 'PAID'`, intent/réservations/redemptions `CONFIRMED` | N/A |
| Précommande / mixte | `succeeded` avec `>= 1` ligne `PREORDER` | `preorder_sold_count` incrémenté (pool exact de la réservation), `PREORDER_PAID` | N/A |
| Doublon | même `event.id` rejoué | `200` `{ duplicate: true }`, 0 écriture supplémentaire, 1 seule commande | N/A |
| Signature invalide | HMAC faux / en-tête absent | `400`, 0 écriture DB | Aucun détail exposé |
| Échec / annulation | `payment_failed` ou `canceled` | `200` ; réservations + redemptions + intent `RELEASED`, quantités physiques intactes | Intent déjà terminal -> `200` sans effet |
| Intent inconnu ou non éligible | `succeeded` sans intent `PAYMENT_CREATED` (ex. `EXPIRED`) | `200` ; événement journalisé dans `webhook_events`, aucune commande, `console.error` sans PII (traitement tardif = Story 2.5) | N/A |
| Type non géré | autre `event.type` | `200` ignoré, non persisté | N/A |
| Échec transactionnel | erreur SQL en cours de traitement | rollback total (dont `webhook_events`), `500` pour retry Stripe | `console.error` générique |

</frozen-after-approval>

## Code Map

- `src/db/schema/{enums.ts,orders.ts,index.ts,checkout.ts}` -- ajouter `order_status` enum, tables `orders`, `order_items`, `webhook_events`, `payment_incidents` ; rien à changer sur `promotion_redemptions.order_id` (déjà nullable, simplement renseigné).
- `drizzle/0006_*.sql` + `drizzle/meta/*` -- migration générée via `pnpm db:generate` (jamais éditée à la main).
- `src/modules/checkout-orders/{repository.ts,index.ts,schema.ts}` -- nouveau port `confirmPaidCheckout` / `releaseFailedCheckout` (transaction webhook) et `handleStripeWebhook(rawBody, signature)` dans le module ; réutiliser `sha256Hex`, `generateRecoveryToken`-style pour jeton 256 bits ; ajouter génération `order_number` dans `crypto.ts`.
- `src/infra/db/checkout-repository.ts` -- implémentation PG (verrous triés, `ON CONFLICT DO NOTHING` sur `webhook_events`) ; ne pas toucher `releaseSessionRowsInTx` existant.
- `src/app/api/webhooks/stripe/route.ts` -- Route Handler (calqué sur `src/app/api/checkout/status/route.ts`).
- `src/infra/stripe/index.ts`, `src/ports/payment-provider.ts` -- `verifyWebhook` existant à réutiliser tel quel.
- `tests/unit/{checkout-webhook.test.ts,checkout-orders.test.ts}` -- tests PG (modèle `checkout-orders.test.ts`) et route avec mock du port ; `tests/unit/ad1-boundaries.test.ts` doit rester vert.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/{enums.ts,orders.ts,index.ts}` + migration `drizzle/0006_*` -- tables et enum, index `orders(user_id)`, `UNIQUE(order_number)`, `UNIQUE(webhook_events provider,event_id)`, `UNIQUE(orders.checkout_intent_id)` -- idempotence et traçabilité.
- [x] `src/modules/checkout-orders/{crypto.ts,repository.ts,schema.ts,index.ts}` -- `generateOrderNumber`, jeton de suivi 256 bits, port transactionnel et `handleStripeWebhook` -- logique métier hors infra.
- [x] `src/infra/db/checkout-repository.ts` -- transactions `confirm` / `release` (dédup, verrous `products` triés, décrément par `reserved_pool`, snapshots commande) -- atomicité `AD-3`/`AD-4`.
- [x] `src/app/api/webhooks/stripe/route.ts` -- route `nodejs`, `request.text()`, `400`/`200`/`500` -- frontière HTTP `AD-4`/`AD-11`.
- [x] `tests/unit/checkout-webhook.test.ts` -- couvrir toute la matrice I/O, concurrence de 2 webhooks identiques, panier mixte, stock jamais négatif -- `FR11`, `FR13`, `FR14`, `NFR1`, `NFR4`.

**Acceptance Criteria:**
- Given un intent `PAYMENT_CREATED` et un `payment_intent.succeeded` signé, when le webhook est reçu (une ou plusieurs fois, y compris en parallèle), then une seule commande `orders` + ses `order_items` existent, les quantités physiques sont décrémentées exactement une fois et l'intent est `CONFIRMED`.
- Given `payment_failed` ou `canceled`, when le webhook est reçu, then stock et quotas physiques sont inchangés et les réservations/promotions sont libérées.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 | blind-hunter | `index.ts` `generateTrackingTokenHash` | medium | defer | Le jeton brut est jeté : aucun lien de suivi n'est possible ; livraison par email/outbox = Épic 3 (3.2/3.3), mécanisme de régénération à y prévoir. |
| BH-2 / EC-1 / EC-2 / EC-3 | blind-hunter, edge-case | `checkout-repository.ts` branches `IGNORED_*` | medium | defer | `succeeded` sur intent `RELEASED`/réservations perdues -> paiement sans commande ni incident ; le frozen `Never` exclut récupération tardive et remboursement (Story 2.5, qui réutilise `webhook_events`). |
| BH-3 | blind-hunter | stock insuffisant à la confirmation | medium | defer | Intent reste `PAYMENT_CREATED`, réservations `RESERVED` : libération/remboursement relèvent du cron et du tie-breaker de la Story 2.5. |
| BH-4 / EC-5 / EC-14 | blind-hunter, edge-case | `sufficient` (pool `PREORDER`) | high | patch | Une réservation `RESERVED` dont `expires_at` est passé ne compte plus dans `disponible_vente` ; `preorder_sold_count` peut dépasser `preorder_quota` à la confirmation. Somme par produit : fausse (unique `intent,product`). |
| BH-5 / EC-4 | blind-hunter, edge-case | `processPaymentWebhookInTx` CONFIRM | high | patch | `amount_received`/`currency` jamais comparés à `total_ttc_cents` : commande `PAID` sur paiement altéré ; le payload est déjà fourni par `verifyWebhook`. |
| BH-6 / EC-8 | blind-hunter, edge-case | `payment_failed` libère immédiatement | medium | defer | Exigé par l'AC frozen de la story ; retry sur le même PaymentIntent puis `succeeded` = cas « RELEASED » du tie-breaker Story 2.5. |
| BH-7 / EC-9 | blind-hunter, edge-case | `handleStripeWebhook` regex `/not configured/` | low | reject | Message émis par notre propre adaptateur ; typer les erreurs ajoute une surface publique. Test de non-régression ajouté (VG-3). |
| BH-8 | blind-hunter | schéma (rétention, enums, CHECK, newline) | low | reject | Aucune conséquence démontrée ; purge `webhook_events` hors périmètre. |
| EC-6 | edge-case | violation unique `orders_checkout_intent`/`payment_intent` | false | reject | L'intent est verrouillé `FOR UPDATE` et son statut vérifié `PAYMENT_CREATED` : pas de seconde commande possible. |
| EC-7 | edge-case | sonde réservations avant verrou | false | reject | Le jeu de réservations d'un intent est figé après `reserveCheckoutIntent` ; seuls les statuts changent, sous verrou intent. |
| EC-10 | edge-case | `catch {` sans `eventId` | low | patch | Correction directe : journaliser `eventId` (sans PII ni corps brut) dans le log d'échec. |
| EC-11 | edge-case | `IGNORED_*` en HTTP 200 | medium | defer | Même cause que BH-2 (Story 2.5). |
| EC-12 | edge-case | route sans `try/catch` | low | reject | Une exception renvoie un `500` Next : Stripe réessaie ; en-tête `no-store` non critique. |
| EC-13 | edge-case | claim `schema.ts` inchangé | false | reject | Aucun schéma Zod requis : le port prend des primitives. |
| VG-1 | verification-gap | stock insuffisant non testé | high | patch | Aucune assertion sur `IGNORED_INSUFFICIENT_STOCK`/`payment_incidents` ; supprimer la garde laisse les tests verts. |
| VG-2 | verification-gap | redemptions promo non testées | high | patch | Assertion `every(... 'RELEASED')` vacuous (tableau vide) ; aucun test de `CONFIRMED` + `order_id`. |
| VG-3 | verification-gap | mapping « not configured » -> `INTERNAL_ERROR` | medium | patch | Branche non testée ; mauvaise config = 400 silencieux. |
| VG-4 | verification-gap | retry collision `order_number` | low | reject | Collision ~2^-50 ; test coûteux sans valeur pratique. |

## Design Notes

- Les snapshots (`items_snapshot_json`, `customer_snapshot_json`, `shipping_snapshot_json`, `pricing_snapshot_json`) de `checkout_intents` sont la source unique des colonnes `orders`/`order_items` : aucun recalcul de prix au webhook.
- Un `succeeded` sur intent non éligible est volontairement journalisé sans commande : le traitement tardif/remboursement est livré en 2.5 avec le même `webhook_events`.

## Verification

**Commands:**
- `pnpm db:generate && pnpm typecheck && pnpm lint && pnpm test` -- expected: migration propre, 0 erreur TS/ESLint, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/checkout-webhook.test.ts tests/unit/checkout-orders.test.ts` -- expected: tests PG 100 % verts, 0 skippé.
- `pnpm build` -- expected: build `standalone` OK.
