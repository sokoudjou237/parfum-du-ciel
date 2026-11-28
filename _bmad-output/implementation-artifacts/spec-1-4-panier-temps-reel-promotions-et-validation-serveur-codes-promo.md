---
title: 'Story 1.4 : Panier temps réel, promotions et validation serveur des codes promo'
type: 'feature'
created: '2026-11-27'
status: 'done'
route: 'dispatch'
baseline_commit: 'a35767e7b220519cfee23c77305445b13f1aedaa'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Les CTA produits (`carte-produit`, `galerie-fiche-produit`) ouvrent un tiroir statique vide (`TiroirPanierVide`) sans persistance invité, moteur de promotions ni validation serveur des codes promo.

**Approach:** Créer `promotions` et `promotion_targets` (migration + code démo `PARFUM10`), livrer le module `pricing-shipping` (recalcul TTC, campagnes auto puis 1 code promo max sous `rate_limits`, TVA) et connecter le `tiroir-panier` dynamique aux compteurs de navigation et aux CTA produits.

## Boundaries & Constraints

**Always:**
- `AD-1` : UI/actions appellent uniquement `src/modules/pricing-shipping/index.ts` via `src/lib/container.ts` (zéro import `src/infra/**` ou internals voisins ; `RateLimitStore` depuis `@/ports` ; zéro `node:*` dans `'use client'`).
- `AD-2` : `localStorage` (`pdc_cart_v1`) et requêtes client transmettent uniquement `[{ productId, quantity }]` + `promoCode?` (zéro prix/stock en cache). Calcul serveur en centimes TTC (`_cents`) et `_bps` (zéro flottant, `Math.round` réconcilié, plancher `0,00 €`).
- Promotions : campagnes auto actives (`code IS NULL`, portée `PRODUCT|CATEGORY|CART`, fenêtre `starts_at`–`ends_at`, `promotion_targets`) puis `1` code promo max (`code` majuscule trimé, `is_active`, dates, `min_subtotal_cents`, `max_uses`/`used_count`, `is_stackable = false` par défaut).
- TVA `store_settings` : `vat_enabled = false` → `Total net à payer (TVA non applicable, art. 293 B du CGI)` ; `vat_enabled = true` → extraction inverse `HT + TVA = TTC` sans modifier le TTC.
- `AD-8` / `AD-11` : `force-dynamic` + `runtime = 'nodejs'`, Zod, `UNLOGGED TABLE rate_limits` (`x-real-ip` IPv6 `/64`, `10` essais / `15 min` sur `applyPromoCode` et codes invalides de `recalculateCart`), `ActionResult`, `CACHE_TAGS.PROMOTIONS`.
- `UX-DR21` / WCAG 2.2 AA : notice non-réservation stock, `+/-`/`Supprimer` `>= 44×44 px`, plafond `disponible_vente` (`aria-live="polite"`), transfert de focus à la suppression/passage à `0`, pastilles `#7E5E16`/`#FFFFFF` masquées à `0` + `aria-label` dynamique, encart précommande `#FAF3E1`/`#6E4F0E` (fenêtre complète), erreur `#B91C1C` conservant la saisie, zéro toast derrière le `Sheet`, zéro `disabled:opacity-50`, zéro débordement `320px`/`375px`/`1280px`.
- `src/db/seed.ts` autonome Docker (`promotion-defaults.ts` zéro import) seedant idempotentement `PARFUM10` (`-10 %` panier, `is_stackable = false`), sans campagne auto pour préserver les prix du catalogue 2027.

**Never:**
- Flottants monétaires, `drizzle-zod`, `disabled:opacity-50`, rate-limit mémoire ou cache de prix côté client.
- Tables ou écrans des Stories 2.1–5.3 (`shipping_zones`, `shipping_rates`, `checkout_intents`, `stock_reservations`, `promotion_redemptions`, `/commande`, `/admin/promotions`, `/favoris`, avis).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Ajout & stock | `+1` (`carte-produit`) ou `+N` (`galerie-fiche-produit`), `+/-` tiroir | Ouvre `tiroir-panier` sans toast, recalcule serveur, plafonne à `disponible_vente` (`aria-live="polite"`), MAJ compteurs | Produit inactif/supprimé/`0` dispo -> retiré/ajusté calmement |
| Suppression & focus | Clic `Supprimer` ou décrément `1 -> 0` | Retire la ligne, recalcule serveur, focus ligne suivante (ou CTA vide / titre tiroir) | Vide -> état vide chaleureux + CTA `/collections/toutes` |
| Campagnes & cumul | Campagne auto `%`/`€` + code `is_stackable` `false` vs `true` | Campagne auto d'abord ; code non cumulable refusé si remise auto ; cumulable empilé, `Math.round` réconcilié | Plancher `0,00 €` |
| Code promo | `PARFUM10`, inconnu, expiré, `used_count >= max_uses`, `< min_subtotal_cents` | Valide -> ligne remise + bouton retirer `>= 44 px` ; invalide -> erreur `#B91C1C`, saisie conservée, total inchangé | Quota IP -> `RATE_LIMITED` inline, saisie conservée |
| Précommande & TVA | `>= 1` article `PREORDER` ; `vat_enabled` `false` vs `true` | Encart `#FAF3E1`/`#6E4F0E` fenêtre complète (expédition consolidée si mixte) ; `art. 293 B` ou `HT + TVA = TTC` | `vat_enabled = false` -> `vatCents = 0` |
| Persistance | Reload avec `pdc_cart_v1` valide ou corrompu | Réhydratation serveur depuis `productId`/`quantity`/`promoCode` ; JSON invalide ignoré sans crash | Erreur réseau -> message calme sans perte locale |

</frozen-after-approval>

## Code Map

- `src/db/schema/{enums,promotions,index}.ts`, `drizzle/`, `src/db/{promotion-defaults,seed}.ts` -- Enums (`promotion_scope`, `promotion_discount_type`), `promotions` + `promotion_targets`, migration SQL et seed `PARFUM10`.
- `src/lib/{cache-tags,container,cart-storage}.ts` -- `CACHE_TAGS.PROMOTIONS`, câblage `pricingShipping` dans `AppContainer` et helpers `localStorage` `pdc_cart_v1`.
- `src/infra/db/{pricing-repository,rate-limit,index}.ts` -- Dépôt PG Drizzle (produits actifs + images/catégories, campagnes auto, code promo + cibles) et import `RateLimitStore` depuis `@/ports`.
- `src/modules/pricing-shipping/{schema,calculator,repository,index}.ts` -- Zod, moteur pur `calculateCartPricing` et cas d'usage `evaluateCart`/`applyPromoCode` sous `rateLimitStore`.
- `src/app/(storefront)/cart-actions.ts` -- Server Actions `'use server'` (`recalculateCartAction`, `applyPromoCodeAction`) avec `getClientIpFromHeaders`.
- `src/components/storefront/{storefront-shell-provider,tiroir-panier,tiroir-panier-vide,barre-navigation-vitrine,barre-navigation-mobile-basse,carte-produit,galerie-fiche-produit,storefront-chrome}.tsx` -- Contexte panier, `TiroirPanier` dynamique (ré-export `TiroirPanierVide`), compteurs et CTA produits.
- `tests/{unit/pricing-module.test.ts,unit/cart-ui.test.tsx,unit/ops-infra.test.ts,e2e/cart.spec.ts}` -- Tests moteur, arrondis, rate-limit, focus, `promotion-defaults.ts` et E2E multi-viewports.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/{enums,promotions,index}.ts`, `drizzle/`, `src/db/{promotion-defaults,seed}.ts` -- Créer enums, tables `promotions`/`promotion_targets`, migration Drizzle et seed `PARFUM10` -- Persistance `AD-2`/`AD-10`.
- [x] `src/modules/pricing-shipping/{schema,calculator,repository,index}.ts` -- Implémenter Zod, `calculateCartPricing` et `evaluateCart`/`applyPromoCode` sous `rateLimitStore` -- Autorité serveur `AD-1`/`AD-2`/`AD-11`.
- [x] `src/infra/db/{pricing-repository,rate-limit,index}.ts`, `src/lib/{cache-tags,container,cart-storage}.ts` -- Implémenter `createPgPricingRepository`, corriger l'import `@/ports`, câbler `AppContainer`, ajouter `CACHE_TAGS.PROMOTIONS` et `pdc_cart_v1` -- DI et stockage invité.
- [x] `src/app/(storefront)/cart-actions.ts` -- Créer `recalculateCartAction` et `applyPromoCodeAction` (`ActionResult`) -- Frontière Actions `AD-11`.
- [x] `src/components/storefront/{storefront-shell-provider,tiroir-panier,tiroir-panier-vide,storefront-chrome}.tsx` -- Livrer état panier réhydraté et `TiroirPanier` WCAG 2.2 AA (focus, promo, précommande, TVA, CTA `/commande`, ré-export `TiroirPanierVide`) -- Conformité `UX-DR21`.
- [x] `src/components/storefront/{barre-navigation-vitrine,barre-navigation-mobile-basse,carte-produit,galerie-fiche-produit}.tsx` -- Connecter pastilles compteurs (`0` masqué), `aria-label` dynamique et CTA produits `addItem` -- Parcours panier unifié.
- [x] `tests/{unit/pricing-module.test.ts,unit/cart-ui.test.tsx,unit/ops-infra.test.ts,e2e/cart.spec.ts}` -- Couvrir matrice I/O, `rate_limits`, focus suppression, persistance et E2E `320px`/`375px`/`1280px` -- Qualité automatisée.

**Acceptance Criteria:**
- Given migration appliquée et `PARFUM10` seedé, when une visiteuse ajoute des créations depuis `/` ou `/produits/[slug]`, ajuste les quantités, applique/retire `PARFUM10` et recharge la page, then le panier persiste uniquement `productId`/`quantity`/`promoCode`, recalcule tout en TTC côté serveur sans flottant ni débordement (`320px`/`375px`/`1280px`).
- Given un code promo invalide, expiré, non cumulable ou au-delà du quota IP `rate_limits`, when la visiteuse le valide dans `tiroir-panier`, then la saisie est conservée, une erreur inline `#B91C1C` s'affiche et le sous-total reste inchangé.

## Implementation Notes

- **Persistance & seed (`AD-2`/`AD-10`) :** enums `promotion_scope`/`promotion_discount_type`, tables `promotions`/`promotion_targets` dans [promotions.ts](../../src/db/schema/promotions.ts), migration [0003_clammy_calypso.sql](../../drizzle/0003_clammy_calypso.sql) et seed autonome `PARFUM10` (`-10 %` panier, non cumulable) via [promotion-defaults.ts](../../src/db/promotion-defaults.ts) et [seed.ts](../../src/db/seed.ts).
- **Module `pricing-shipping` (`AD-1`/`AD-2`/`AD-11`) :** calcul pur TTC en centimes entiers (`_cents`) / `_bps` avec allocation `Math.round` réconciliée, plancher `0,00 €`, campagnes auto avant `1` code promo max, extraction TVA inverse (`HT + TVA = TTC`) dans [calculator.ts](../../src/modules/pricing-shipping/calculator.ts) et [index.ts](../../src/modules/pricing-shipping/index.ts), avec quota `rate_limits` (`10` / `15 min`, anti-contournement sur `evaluateCart`) et dépôt [pricing-repository.ts](../../src/infra/db/pricing-repository.ts).
- **Actions & stockage invité :** Server Actions [cart-actions.ts](../../src/app/(storefront)/cart-actions.ts), `CACHE_TAGS.PROMOTIONS` dans [cache-tags.ts](../../src/lib/cache-tags.ts), câblage DI dans [container.ts](../../src/lib/container.ts) et persistance `pdc_cart_v1` minimale dans [cart-storage.ts](../../src/lib/cart-storage.ts).
- **Vitrine & accessibilité (`UX-DR21`) :** état panier dans [storefront-shell-provider.tsx](../../src/components/storefront/storefront-shell-provider.tsx), tiroir dynamique [tiroir-panier.tsx](../../src/components/storefront/tiroir-panier.tsx) (ré-exporté par [tiroir-panier-vide.tsx](../../src/components/storefront/tiroir-panier-vide.tsx)), compteurs `>= 12px` masqués à `0` dans en-tête/barre basse et liaison des CTA produits.
- **Ajustements post-revue :** contrôle `peek` anti-oracle sur `evaluateCart` dans [rate-limit-store.ts](../../src/ports/rate-limit-store.ts), [rate-limit.ts](../../src/infra/db/rate-limit.ts) et [index.ts](../../src/modules/pricing-shipping/index.ts), verrou/séquence `applyPromoCode` et reprise `RATE_LIMITED` sans tiroir vide, bornage `cart-storage` (`128` car. / `50` lignes), rejet `CODE_NOT_APPLICABLE` sur remise arrondie à `0`, repli `onError` miniature et tests dépôt/arrondis/stepper.
- **Vérifications :** `pnpm db:migrate && pnpm db:seed` OK (`PARFUM10` seedé) ; `pnpm typecheck && pnpm lint && pnpm test` OK (`18` fichiers / `88` tests Vitest, `0` erreur ESLint, `5` warnings `@next/next/no-img-element`) ; `pnpm build` OK (`standalone`) ; `pnpm exec playwright test --workers=2` OK (`39/39` tests sur `desktop-1280`, `mobile-375`, `mobile-320`).

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| EH-1 | edge-case-hunter | `src/modules/pricing-shipping/index.ts:161-186` | `high` | `patch` | `evaluateCart` ne consulte `rateLimitStore` qu'en cas de `promoRejection`, permettant à une IP déjà bloquée de tester des codes valides (oracle) ; ajout d'un `peek` bloquant dès `count >= limit`. |
| EH-2 | edge-case-hunter | `src/components/storefront/storefront-shell-provider.tsx:341-395` | `high` | `patch` | `applyPromoCode` n'incrémente ni ne contrôle `requestSeqRef.current`, pouvant écraser un état panier plus récent avec une réponse tardive. |
| EH-3 | edge-case-hunter | `src/components/storefront/storefront-shell-provider.tsx:164-169` | `high` | `patch` | Un retour `RATE_LIMITED` dans `runRecalculate` laisse `cart === null` (ou obsolète) avec `storedCart` non vide, produisant un tiroir vide sans afficher `promoError`. |
| EH-4 | edge-case-hunter | `src/components/storefront/tiroir-panier.tsx:103-106` | `medium` | `patch` | Appuyer sur Entrée pendant `isPromoSubmitting` soumet à nouveau le formulaire promo et consomme inutilement le quota IP. |
| EH-5 | edge-case-hunter | `src/components/storefront/storefront-shell-provider.tsx:370-383` | `medium` | `patch` | `applyPromoCode` ignore `evaluated.notices` lors d'un ajustement/retrait stock et retombe sur `normalized` si `appliedPromo` est `null`. |
| EH-6 | edge-case-hunter | `src/components/storefront/storefront-shell-provider.tsx:414-419` | `medium` | `patch` | `totalItemCount` privilégie `cart.totalQuantity` obsolète au lieu de `storedCart.items` lorsqu'un recalcul échoue. |
| EH-7 | edge-case-hunter | `src/components/storefront/storefront-shell-provider.tsx:234-262` | `low` | `patch` | `addItem`/`updateItemQuantity` ne bornent pas `NaN`/`Infinity` ni le plafond `999` avant envoi au schéma Zod serveur. |
| EH-8 | edge-case-hunter | `src/lib/cart-storage.ts:47-55` | `medium` | `patch` | `parseStoredCartJson` n'écarte pas les `productId > 128` caractères, provoquant un rejet `VALIDATION_ERROR` de tout le panier au rechargement. |
| EH-9 | edge-case-hunter | `src/components/storefront/tiroir-panier.tsx:309-319` | `medium` | `patch` | Cliquer sur `+` (`aria-disabled="true"`) au plafond stock déclenche encore une écriture `localStorage` et un appel serveur inutile. |
| EH-10 | edge-case-hunter | `src/components/storefront/storefront-shell-provider.tsx:283-287` | `medium` | `patch` | `removeItem` (quand d'autres articles subsistent) et `runRecalculate` sans notice laissent un ancien `stockLimitNotice` affiché. |
| EH-11 | edge-case-hunter | `src/modules/pricing-shipping/calculator.ts:222-230` | `low` | `patch` | Un appelant direct de `calculateCartPricing` passant `quantity <= 0` ou non fini produit une ligne invalide au lieu d'être ignoré. |
| EH-12 | edge-case-hunter | `src/modules/pricing-shipping/calculator.ts:406-421` | `medium` | `patch` | Un code promo en pourcentage arrondi à `0` centime est accepté en `appliedPromo` (`discountCents: 0`) au lieu d'être refusé (`CODE_NOT_APPLICABLE`). |
| BH-1 | blind-hunter | `src/components/storefront/storefront-shell-provider.tsx`, `tiroir-panier.tsx` | `high` | `patch` | Même causes racines que EH-2, EH-4 et EH-5 : absence de `requestSeqRef`/verrou de soumission, `notices` ignorées et repli `normalized` dans `applyPromoCode`. |
| BH-2 | blind-hunter | `src/components/storefront/storefront-shell-provider.tsx`, `tiroir-panier.tsx` | `high` | `patch` | Même cause racine que EH-3 : corps du tiroir vide sur `RATE_LIMITED` ou absence de `cart` lorsque `storedCart.items` est non vide. |
| BH-3 | blind-hunter | `src/components/storefront/storefront-shell-provider.tsx` | `medium` | `patch` | Même cause racine que EH-10 : `stockLimitNotice` jamais réinitialisé lors des recalculs propres sans notice. |
| BH-4 | blind-hunter | `src/components/storefront/tiroir-panier.tsx`, `storefront-shell-provider.tsx` | `medium` | `patch` | Même cause racine que EH-9 : le bouton `+` au plafond déclenche écriture `localStorage` et appel serveur. |
| BH-5 | blind-hunter | `src/components/storefront/storefront-shell-provider.tsx` | `medium` | `patch` | Même cause racine que EH-6 et VG-O2 : `totalItemCount` désynchronisé sur erreur réseau et mise à jour optimiste partielle de `removeItem` laissant les totaux obsolètes. |
| BH-6 | blind-hunter | `src/modules/pricing-shipping/calculator.ts` | `medium` | `patch` | Même cause racine que EH-12 : remise promo arrondie à `0` centime acceptée en `appliedPromo`. |
| BH-7 | blind-hunter | `src/modules/pricing-shipping/calculator.ts:265-329` | `low` | `rejeté` | Aucune campagne automatique n'est seedée en Story 1.4 ; l'arbitrage combinatoire entre campagnes concurrentes ajouterait une complexité non triviale relevant de `/admin/promotions` (Story 4.4). |
| BH-8 | blind-hunter | `src/modules/pricing-shipping/index.ts:102-114,210-235` | `low` | `patch` | `applyPromoCode` consomme le quota IP avant de rejeter `EMPTY_CART` (correction directe en 3 lignes ; `Promise.all` conservé pour la latence nominale). |
| BH-9 | blind-hunter | `src/lib/cart-storage.ts`, `storefront-shell-provider.tsx` | `medium` | `patch` | `writeStoredCart` et `addItem` ne bornent pas à `50` articles / `128` car. comme le schéma Zod (synchronisation inter-onglets rejetée hors besoin). |
| BH-10 | blind-hunter | `src/components/storefront/tiroir-panier.tsx`, `pricing-repository.ts` | `low` | `patch` | Absence de repli `onError` vers `PDC` sur les miniatures du tiroir (`primaryImageAlt` conservé pour compatibilité checkout Story 2.1). |
| BH-11 | blind-hunter | `src/db/schema/promotions.ts`, `src/lib/cache-tags.ts` | `false` | `rejeté` | `used_count <= max_uses` empêcherait un admin d'abaisser `max_uses` pour clôturer un code ; PostgreSQL interdit les sous-requêtes en `CHECK` ; `CACHE_TAGS.PROMOTIONS` est préparé pour Story 4.4 (`AD-8`). |
| BH-12 | blind-hunter | `tests/unit/pricing-module.test.ts`, `cart-ui.test.tsx`, `e2e/cart.spec.ts` | `high` | `patch` | Lacunes de couverture regroupées avec VG-1–VG-4 (dépôt PG, `PRODUCT`, `CODE_NOT_APPLICABLE`, `+/-`, plafond stock, `QUOTA`, `Réessayer`). |
| VG-1 | verification-gap | `src/modules/pricing-shipping/calculator.ts:83-162` | `high` | `patch` | Pré-vérifié : les branches `delta > 0` et `delta < 0` de `allocateDiscountAcrossLines` ne sont jamais exercées dans `pricing-module.test.ts`. |
| VG-2 | verification-gap | `src/modules/pricing-shipping/calculator.ts:53-64,265-307,399-404` | `high` | `patch` | Pré-vérifié : portée `PRODUCT`, rejet `CODE_NOT_APPLICABLE` et filtrage/non-cumul des campagnes automatiques non testés. |
| VG-3 | verification-gap | `src/infra/db/pricing-repository.ts:22-187` | `high` | `patch` | Pré-vérifié : aucune couverture unitaire sur les filtres SQL et l'hydratation de `createPgPricingRepository`. |
| VG-4 | verification-gap | `src/components/storefront/storefront-shell-provider.tsx`, `tiroir-panier.tsx` | `high` | `patch` | Pré-vérifié : boutons `+/-` (`qty > 1`), plafond stock + `data-cart-stock-notice`, `QUOTA` (`RATE_LIMITED`), `removePromoCode` et clic `Réessayer` non testés. |
| VG-O1 | verification-gap | `src/components/storefront/storefront-shell-provider.tsx:164-169` | `high` | `patch` | Même cause racine que EH-3/BH-2 : `RATE_LIMITED` dans `runRecalculate` laisse le tiroir vide ou désynchronisé. |
| VG-O2 | verification-gap | `src/components/storefront/storefront-shell-provider.tsx:289-302` | `medium` | `patch` | Même cause racine que BH-5 : la mise à jour optimiste de `removeItem` laisse `subtotalCents`/`totalTtcCents`/remises obsolètes en cas d'échec réseau. |

## Design Notes

- Ré-exporter `TiroirPanierVide` (déléguant à `TiroirPanier`) pour préserver `tests/unit/catalog-ui.test.tsx` et ne jamais émettre de toast derrière le `Sheet`.
- Normaliser `promotions.code` en majuscules trimées (`CHECK (code IS NULL OR code = UPPER(BTRIM(code)))`) ; `applyPromoCodeAction` consomme `buildRateLimitKey('promo', clientIpKey)` (`10` / `15 min`), tout comme `recalculateCartAction` sur code invalide/inconnu (anti-contournement).

## Verification

**Commands:**
- `pnpm db:generate && pnpm db:migrate && pnpm db:seed` -- expected: tables créées et `PARFUM10` seedé idempotentement.
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build` -- expected: 0 erreur TS/ESLint, tests et build `standalone` verts.
- `pnpm exec playwright test` -- expected: `shell.spec.ts`, `editorial.spec.ts`, `catalog.spec.ts` et `cart.spec.ts` verts (`320px`/`375px`/`1280px`).

**Manual checks (if no CLI):**
- Vérifier au clavier le transfert de focus à la suppression/décrément à `0` et l'affichage `tiroir-panier` sur mobile `320px`.