---
title: 'Story 2.2 : Verrouillage atomique de stock, quotas précommande et paniers mixtes'
type: 'feature'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
baseline_commit: '1c081099a7f4ce8e7ecd26a7f3fd19d5d14dd19c'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sans tables de réservation ni comptage temps réel (`createPgInventoryRepository` retourne `{}`), deux achats simultanés peuvent provoquer une survente stock/précommande, dépasser les limites promo par cliente et ne jamais afficher `Temporairement indisponible` en vitrine.

**Approach:** Créer `checkout_intents`, `stock_reservations`, `promotion_redemptions` et `promotions.max_uses_per_customer`, brancher `disponible_vente` temps réel (`reserved_pool = sale_mode`), consolider les paniers mixtes (`order_type = 'MIXED'` + fenêtre précommande la plus tardive) et livrer le moteur transactionnel `checkout-orders` (`FOR UPDATE` trié, auto-libération session, TTL `reservation_ttl_minutes`, `PRICE_CHANGED`).

## Boundaries & Constraints

**Always:**
- `AD-1` : `src/modules/checkout-orders/index.ts` n'importe jamais `src/infra/**` ni les internals voisins ; câblage unique via `src/lib/container.ts`.
- `AD-2` : Montants, poids et TVA en entiers (`_cents`, `_grams`, `_bps`). `reserveCheckoutIntent` recalcule panier + livraison dans la transaction et rejette `PRICE_CHANGED` si `expectedTotalTtcCents` diffère. `max_uses_per_customer` vérifié via `user_id` (`u:<id>`) ou `HMAC-SHA256(email_normalisé)` (`CHECKOUT_HMAC_SECRET`, requis en `production`).
- `AD-3` : En vitrine, `disponible_vente = capacite_mode_actif - SUM(stock_reservations.quantity WHERE status = 'RESERVED' AND reserved_pool = products.sale_mode AND expires_at > NOW())` (`stock_quantity` en `CLASSIC`, `GREATEST(0, preorder_quota - preorder_sold_count)` en `PREORDER`). Transaction courte : verrouille `products ORDER BY id ASC FOR UPDATE` puis `promotions ORDER BY id ASC FOR UPDATE`, passe en `'RELEASED'` les réservations `'RESERVED'` du même `checkoutSessionTokenHash`, vérifie stock/quotas/promos et insère `checkout_intents` (`recovery_token_hash` 256 bits, `user_id` nullable, `payment_intent_id` nullable unique), `stock_reservations` (`reserved_pool` figé) et `promotion_redemptions` (`order_id` nullable) avec `expires_at = NOW() + reservation_ttl_minutes` (`10 min` défaut).
- `UX-DR20` / WCAG 2.2 AA : Panier mixte en `order_type = 'MIXED'` avec date de précommande la plus tardive affichée dans `TiroirPanier` et `TunnelCheckout` (étape 3). En vitrine : `Temporairement indisponible` + bouton `aria-disabled="true"` (zéro `opacity-50`) si `disponible_vente == 0 && activeReserved > 0`, sinon `Épuisé` à capacité `0`.

**Never:**
- Périmètres Stories 2.3–2.5 : SDK Stripe / `PaymentProvider`, `/api/checkout/initiate-payment` ou `release-draft`, `PaymentElement`, webhooks, `orders`/`order_items`/`webhook_events`/`payment_incidents`, cron `60 s`, `/commande/reprise/[token]`.
- Flottants monétaires, `drizzle-zod`, `disabled:opacity-50`, survente (`< 0`), FK prématurée vers `users`/`orders`, ou `FOR UPDATE` non trié.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Concurrence `CLASSIC`/`PREORDER` | 2 réservations parallèles sur la dernière unité (`stock = 1` ou `quota - sold = 1`) | 1 seule réussit (`RESERVED`, `reserved_pool` figé, `expires_at = now + ttl`) ; 0 survente | `OUT_OF_STOCK` / `TEMPORARILY_UNAVAILABLE`, rollback |
| Multi-articles inversés | `[P1, P2]` et `[P2, P1]` en parallèle | Verrouillage `ORDER BY id ASC FOR UPDATE` : 0 deadlock | Aucune erreur `40P01` |
| Panier mixte | `CLASSIC` + 2 `PREORDER` (`mi-décembre 2026`, `fin janvier 2027`) | `orderType = 'MIXED'`, pools figés, `consolidatedShipWindow = 'fin janvier 2027'` | Rollback atomique si 1 ligne manque |
| Ré-essai même session | Même `checkoutSessionToken` rappelle `reserveCheckoutIntent` | Anciens intent/réservations/promo `'RESERVED'` passent `'RELEASED'` avant re-vérif | Zéro auto-blocage client |
| Limites promo & prix | `max_uses`, `max_uses_per_customer` (HMAC email/`user_id`) ou `expectedTotalTtcCents` obsolète | Refus atomique, aucune réservation créée | `PROMO_LIMIT_REACHED` ou `PRICE_CHANGED` |
| Vitrine temps réel | Réservation active couvrant la capacité (`reserved_pool = sale_mode`, `expires_at > now`) | Badge `Temporairement indisponible` + CTA `aria-disabled="true"` sans `opacity-50` (`Épuisé` si capacité `0`) | Expirée ou autre pool ignorée |

</frozen-after-approval>

## Code Map

- `src/db/schema/{enums.ts,promotions.ts,checkout.ts,index.ts}`, `drizzle/`, `.env.example` -- Enums (`order_type`, statuts réservation/intent/promo), `promotions.max_uses_per_customer`, tables `checkout_intents`/`stock_reservations`/`promotion_redemptions`, migration SQL et `CHECKOUT_HMAC_SECRET`.
- `src/infra/db/inventory-repository.ts` -- Agrégation PG `stock_reservations` jointe à `products` (`status = 'RESERVED'`, `reserved_pool = products.sale_mode`, `expires_at > now`).
- `src/modules/pricing-shipping/{schema.ts,calculator.ts,index.ts}` -- `maxUsesPerCustomer` dans `promotionRowSchema`, `orderType` et `consolidatedShipWindow` (plus tardive) dans `calculateCartPricing`.
- `src/modules/checkout-orders/{schema.ts,repository.ts,index.ts}`, `src/infra/db/{checkout-repository.ts,index.ts}`, `src/lib/container.ts` -- Module métier + dépôt transactionnel PG (`ORDER BY id ASC FOR UPDATE` produits puis promos, auto-libération session, `reserveCheckoutIntent`, `releaseCheckoutDraft`) et câblage container.
- `src/components/storefront/tiroir-panier.tsx`, `src/components/checkout/tunnel-checkout.tsx` -- Affichage explicite de `consolidatedShipWindow` sur panier mixte/précommande.
- `tests/unit/{inventory-module.test.ts,pricing-module.test.ts,shipping-module.test.ts,checkout-orders.test.ts,checkout-ui.test.tsx}`, `tests/e2e/checkout.spec.ts` -- Fixtures `maxUsesPerCustomer: null`, dépôt `inventory`, concurrence réelle PG (0 deadlock/survente/promo/session/`PRICE_CHANGED`) et vitrine `Temporairement indisponible`.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/{enums.ts,promotions.ts,checkout.ts,index.ts}`, `drizzle/`, `.env.example` -- Créer enums, `max_uses_per_customer`, tables `checkout_intents`/`stock_reservations`/`promotion_redemptions`, migration SQL et `CHECKOUT_HMAC_SECRET` -- Persistance `AD-3`.
- [x] `src/infra/db/inventory-repository.ts`, `src/modules/inventory/index.ts` -- Brancher `findActiveReservedByProductIds` sur PG avec jointure `reserved_pool = products.sale_mode` et `expires_at > now` -- Disponibilité temps réel `AD-3`/`UX-DR20`.
- [x] `src/modules/pricing-shipping/{schema.ts,calculator.ts,index.ts}` -- Ajouter `maxUsesPerCustomer`, `orderType` (`CLASSIC|PREORDER|MIXED`) et `consolidatedShipWindow` (date précommande la plus tardive) -- Consolidation mixte `AD-2`/`AD-4`.
- [x] `src/modules/checkout-orders/{schema.ts,repository.ts,index.ts}`, `src/infra/db/{checkout-repository.ts,index.ts}`, `src/lib/container.ts` -- Implémenter `reserveCheckoutIntent` (`FOR UPDATE` trié, auto-libération session, vérifs stock/quotas/promo/`PRICE_CHANGED`, TTL) et `releaseCheckoutDraft` -- Anti-survente `AD-1`–`AD-3`.
- [x] `src/components/storefront/tiroir-panier.tsx`, `src/components/checkout/tunnel-checkout.tsx` -- Mettre en avant `consolidatedShipWindow` sur panier mixte/précommande -- Clarté `UX-DR20`.
- [x] `tests/unit/{inventory-module.test.ts,pricing-module.test.ts,shipping-module.test.ts,checkout-orders.test.ts,checkout-ui.test.tsx}`, `tests/e2e/checkout.spec.ts` -- Prouver 0 deadlock, 0 survente, limites promo, auto-libération, `PRICE_CHANGED` et rendu vitrine `Temporairement indisponible` -- Vérification `NFR4`/`AD-3`.

**Acceptance Criteria:**
- Given la migration appliquée sur PostgreSQL, when deux requêtes concurrentes réservent les dernières unités `CLASSIC`/`PREORDER`, un panier `MIXED` (IDs inversés) ou le dernier usage promo, then 0 deadlock ni survente ne survient, 1 seule réservation réussit (`expires_at = now + reservation_ttl_minutes`), et un ré-essai avec le même `checkoutSessionToken` libère sa réservation précédente.
- Given un produit entièrement réservé (`disponible_vente == 0`, `activeReserved > 0`), when une visiteuse ouvre la vitrine ou la fiche produit, then elle voit `Temporairement indisponible` et un bouton `aria-disabled="true"` sans `opacity-50` (`Épuisé` si capacité `0`).

## Implementation Notes

- **Schéma, migration `0005` & config (`AD-3`) :** enums (`order_type`, `checkout_intent_status`, `stock_reservation_status`, `promotion_redemption_status`) dans [enums.ts](../../src/db/schema/enums.ts), `promotions.max_uses_per_customer` dans [promotions.ts](../../src/db/schema/promotions.ts), tables `checkout_intents`, `stock_reservations` et `promotion_redemptions` dans [checkout.ts](../../src/db/schema/checkout.ts), migration [0005_exotic_mister_fear.sql](../../drizzle/0005_exotic_mister_fear.sql) et documentation `CHECKOUT_HMAC_SECRET` dans [.env.example](../../.env.example).
- **Disponibilité temps réel & consolidation mixte (`AD-2`/`UX-DR20`) :** `findActiveReservedByProductIds` joint `stock_reservations` à `products` (`reserved_pool = products.sale_mode` et `expires_at > now`) dans [inventory-repository.ts](../../src/infra/db/inventory-repository.ts) ; calcul `orderType` (`CLASSIC | PREORDER | MIXED`) et `consolidatedShipWindow` (plus tardive) dans [calculator.ts](../../src/modules/pricing-shipping/calculator.ts), affichés dans [tiroir-panier.tsx](../../src/components/storefront/tiroir-panier.tsx) et [tunnel-checkout.tsx](../../src/components/checkout/tunnel-checkout.tsx).
- **Moteur transactionnel `checkout-orders` (`AD-1`–`AD-3`) :** [index.ts](../../src/modules/checkout-orders/index.ts), [crypto.ts](../../src/modules/checkout-orders/crypto.ts) et [checkout-repository.ts](../../src/infra/db/checkout-repository.ts) câblés via [container.ts](../../src/lib/container.ts) (`FOR UPDATE` trié sur `products` puis `promotions`, auto-libération session, limites `max_uses`/`max_uses_per_customer`, rejet `PRICE_CHANGED`, TTL `store_settings.reservation_ttl_minutes`).
- **Vérifications (post-patch) :** `pnpm typecheck && pnpm lint && pnpm test` OK (`0` erreur TS/ESLint, `21/21` fichiers Vitest, `113` réussis / `3` tests PG skippés sans `DATABASE_URL`) ; `checkout-orders.test.ts` + `inventory-module.test.ts` + `shipping-module.test.ts` avec `.env` OK (`23/23`, `0` skippé sur PostgreSQL réel) ; `pnpm build` OK (`standalone`) ; `pnpm db:migrate && pnpm db:seed && pnpm exec playwright test --workers=2` OK (`51/51` sur `desktop-1280`, `mobile-375`, `mobile-320`).

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 | blind-hunter | `src/modules/checkout-orders/index.ts:366-472` | high | patch | `calculateCartPricing` applique les campagnes automatiques sans tenir compte des réservations actives ni de `maxUsesPerCustomer`, puis `reserveCheckoutIntent` rejette tout le checkout en `PROMO_LIMIT_REACHED` au lieu d'écarter les campagnes automatiques épuisées. |
| BH-2 | blind-hunter | `src/modules/checkout-orders/index.ts:269-286`, `src/infra/db/checkout-repository.ts:44-100,457-478` | high | patch | Sans verrou consultatif transactionnel sur `sessionTokenHash`, deux `reserveCheckoutIntent` concurrents sur produits disjoints ou un `releaseCheckoutDraft` parallèle peuvent laisser deux réservations actives ou une libération perdue. |
| BH-3 | blind-hunter | `src/modules/checkout-orders/index.ts:322-353` | medium | patch | Lorsque `0 < availableForSale < item.quantity` et `activeReserved > 0`, le code retourne `TEMPORARILY_UNAVAILABLE` au lieu de `OUT_OF_STOCK` (« Il ne reste que X exemplaire(s)... »). |
| BH-4 | blind-hunter | `src/infra/db/checkout-repository.ts:292-301` | medium | patch | `getPromotionUsageCounts` scanne les lignes historiques `RELEASED`/`EXPIRED` faute de filtre `status IN ('RESERVED', 'CONFIRMED')` dans le `WHERE`. |
| BH-5 | blind-hunter | `src/components/storefront/tiroir-panier.tsx:248-254`, `src/components/checkout/tunnel-checkout.tsx:1482-1488` | low | patch | Les fenêtres précommande antérieures affichées sous `consolidatedShipWindow` n'ont pas de libellé contextuel, pouvant suggérer deux dates contradictoires. |
| EC-1 | edge-case-hunter | `src/modules/checkout-orders/index.ts:400-472` | high | patch | Confirmé (même cause racine que BH-1) : une campagne automatique plafonnée bloque le checkout au lieu d'être ignorée. |
| EC-2 | edge-case-hunter | `src/modules/checkout-orders/index.ts:476-528` | medium | patch | Si l'option `selectedRateId` / `selectedZoneCode` / `selectedCarrierMethod` demandée est indisponible et que le repli a le même tarif, `reserveCheckoutIntent` réserve silencieusement sous une autre méthode de livraison. |
| EC-3 | edge-case-hunter | `src/modules/checkout-orders/index.ts:269-286` | high | patch | Confirmé (même cause racine que BH-2) : absence de verrou session sur `sessionTokenHash`. |
| EC-4 | edge-case-hunter | `src/modules/checkout-orders/schema.ts:85-92` | medium | patch | `billingCountryCode: ""` échoue sur `.regex(/^[A-Z]{2}$/)` même quand `billingSameAsShipping` est `true`. |
| VG-1 | verification-gap | `src/infra/db/checkout-repository.ts:1-480`, `.github/workflows/ci-build-ghcr.yml:56-68` | high | patch | Pré-vérifié (broken-verification gap) : les 3 tests PostgreSQL de `checkout-orders.test.ts` sont skippés en `pnpm test` et jamais exécutés dans la CI après `pnpm db:migrate && pnpm db:seed`. |
| VG-2 | verification-gap | `src/modules/checkout-orders/index.ts:297-306,338-353,387-397,488-512` | medium | patch | Pré-vérifié (regression gap) : branches d'erreur `OUT_OF_STOCK`, `PROMO_NOT_APPLICABLE`, `SHIPPING_UNAVAILABLE` et `shipping.relayPointName` non testées. |
| VG-3 | verification-gap | `src/modules/checkout-orders/index.ts:133-152,257-261,357-363`, `src/infra/db/checkout-repository.ts:136-149,208-235,279-312` | medium | patch | Pré-vérifié (regression gap) : `userId` (`u:<id>`), redemptions `CONFIRMED`/expirées/`RELEASED`, promos ciblées `PRODUCT`/`CATEGORY` et `store_settings` non défaut (`reservationTtlMinutes`/`vatEnabled`) non testés. |
| VG-4 | verification-gap | `src/components/storefront/tiroir-panier.tsx:238-254`, `src/components/checkout/tunnel-checkout.tsx:1472-1488` | medium | patch | Pré-vérifié (regression gap) : préfixe `Expédition groupée prévue :` et non-duplication sur panier `MIXED` multi-fenêtres non vérifiés en tests UI. |
| VG-5 | verification-gap | `src/modules/pricing-shipping/calculator.ts:73-81` | low | patch | Pré-vérifié (regression gap) : branche `DD/MM/YYYY` de `parseShipWindowSortKey` non testée. |
| VG-Other-1 | verification-gap | `src/modules/checkout-orders/index.ts:400-472` | high | patch | Confirmé (même cause racine que BH-1/EC-1) : campagne automatique plafonnée bloquant le checkout. |

## Design Notes

- **Ordre de verrouillage :** UUID produits dédupliqués et triés (`ORDER BY id ASC FOR UPDATE`), puis `promotions` (`ORDER BY id ASC FOR UPDATE`) avant toute mutation.
- **Jointure `reserved_pool = products.sale_mode` :** Conserve la signature `findActiveReservedByProductIds(productIds, now)` tout en isolant les réservations après bascule `PREORDER -> CLASSIC`.
- **HMAC `customer_key_hash` & fenêtre tardive :** Secret `CHECKOUT_HMAC_SECRET ?? BETTER_AUTH_SECRET` (refus si absent en `production`, fallback déterministe en dev/test) ; parser ISO (`YYYY-MM-DD`) et mois FR (`début/mi-/fin` + mois + année) pour élire la fenêtre précommande la plus tardive sans tronquer le texte.

## Verification

**Commands:**
- `pnpm db:generate && pnpm db:migrate && pnpm db:seed` -- expected: migration `0005` appliquée sans erreur et seed idempotent vert.
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build` -- expected: 0 erreur TS/ESLint, tests unitaires et build `standalone` verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/checkout-orders.test.ts tests/unit/inventory-module.test.ts` -- expected: tests de concurrence PG (0 deadlock/survente/promo/session) verts.
- `pnpm exec playwright test --workers=2` -- expected: suites E2E vertes incluant `Temporairement indisponible` (`320px`/`375px`/`1280px`).

**Manual checks (if no CLI):**
- Vérifier le SQL `drizzle/` : contraintes `CHECK`, index composites, et aucune FK prématurée vers `users`/`orders`.
