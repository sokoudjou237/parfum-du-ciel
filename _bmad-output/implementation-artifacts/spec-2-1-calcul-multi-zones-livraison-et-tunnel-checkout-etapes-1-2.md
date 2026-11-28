---
title: 'Story 2.1 : Calcul multi-zones de livraison et tunnel checkout (Étapes 1 & 2)'
type: 'feature'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
baseline_commit: '00f7c2ef94de5f2b7507088916e99307be7463c2'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le CTA « Passer la commande » du `tiroir-panier` mène vers `/commande` (404) sans grille multi-zones ni tunnel checkout.

**Approach:** Créer `shipping_zones` et `shipping_rates` (migration + 5 zones seedées), étendre `pricing-shipping` (routage DROM, poids × format × franco/douane, TVA inverse) et livrer `/commande` (`960 px`, sans barre basse mobile) pour les étapes 1–2 avec aperçu étape 3 conservant la notice douane.

## Boundaries & Constraints

**Always:**
- `AD-1` : UI/actions appellent uniquement `src/modules/pricing-shipping/index.ts` via `src/lib/container.ts` (zéro import `src/infra/**` ou internals voisins ; zéro `node:*` dans `'use client'`).
- `AD-2` : Client envoie uniquement `items`, `promoCode?`, destination (`countryCode`, `postalCode`) et option ; serveur calcule en `_cents`, `_grams`, `_bps` (zéro flottant) : `totalWeightGrams = SUM(weight_grams * quantity)`, `maxFormat = MAX(shipping_format)` (`STANDARD < GRAND_FORMAT`), DROM (`RE`, `GP`, `MQ`, `GF`, `YT` et préfixes `971`–`976` sous `DROM_971_976`), `LOCAL_TOULOUSE` à `0,00 €`, franco sur sous-total remisé hors `customs_surcharge_cents`, et extraction inverse `HT + TVA = TTC` si `vat_enabled = true` (`art. 293 B du CGI` sinon).
- `AD-8` / `AD-11` : `/commande` et Server Action en `force-dynamic` + `runtime = 'nodejs'`, validation Zod (`ActionResult`), réutilisation `rate_limits` promo, `CACHE_TAGS.SHIPPING`.
- `UX-DR22` / `UX-DR23` / WCAG 2.2 AA : groupe `src/app/(checkout)/` (`max-w-[960px]`, `scroll-padding-top: 64px`, sans `barre-navigation-mobile-basse`, toast `bottom-4`), redirection `/collections/toutes` + message calme si panier vide, étapes `1 → 2 → 3` (`aria-current="step"`, focus sur `<h2>` cible), facturation saisie une seule fois (`autocomplete`, saisies conservées sur erreur `#B91C1C`), `selecteur-livraison` `RadioGroup` (`>= 44×44 px`, `#71717A` / `#7E5E16` `1.5 px`), quartier seul + adresse transporteur masquée pour `LOCAL_TOULOUSE`, champ `Point Relais` pour `RELAY_POINT`, zones inactives masquées (`aria-live="polite"`), notice douane persistée en étape 3, zéro `disabled:opacity-50`, zéro débordement `320px`/`375px`/`1280px`.
- `src/db/seed.ts` autonome Docker (`shipping-defaults.ts` zéro import) seedant idempotentement les 5 zones (`LOCAL_TOULOUSE`, `FR_METRO` franco `60,00 €`, `DROM_971_976`, `INTL_MAURICE_MADAGASCAR`, `INTL_WORLD`).

**Never:**
- Flottants monétaires, `drizzle-zod`, `disabled:opacity-50`, adresse exacte atelier Toulouse pré-paiement, ou `barre-navigation-mobile-basse` sur `/commande`.
- Périmètres Stories 2.2–2.5 (`checkout_intents`, `stock_reservations`, `promotion_redemptions`, `FOR UPDATE`, Stripe `PaymentElement`/CGV paiement, webhooks, cron `60 s`, `/commande/reprise/[token]`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Panier vide | `/commande` avec `pdc_cart_v1` vide ou 0 dispo | Redirection `/collections/toutes` + toast « Votre panier est vide » | Zéro tunnel vide rendu |
| Détection DROM | `FR` + `971`–`976` ou `RE`/`GP`/`MQ`/`GF`/`YT` | Routage `DROM_971_976`, tarifs DROM + notice octroi de mer | Code postal invalide -> `#B91C1C`, saisie conservée |
| Retrait Toulouse | Sélection `LOCAL_TOULOUSE` | `0,00 €`, adresse transporteur masquée, quartier seul affiché | Zone inactive -> option absente |
| Poids × Format × Franco | `SUM(weight * qty)`, `STANDARD`/`GRAND_FORMAT`, franco vs douane | Palier exact ; franco met port à `0,00 €` hors `customs_surcharge_cents` | Aucun palier -> masqué + `aria-live="polite"` |
| Zone inactive & douane | Zone désactivée ; ou `AT_ARRIVAL`/`SURCHARGE_INCLUDED` | Option absente + `aria-live="polite"` ; notice douane conservée en étape 3 | Erreur réseau -> alerte + `Réessayer` |
| Étapes, focus & TVA | Transitions `1 ↔ 2 ↔ 3`, `vat_enabled` | `aria-current="step"`, focus sur `<h2>` ; `art. 293 B` ou `HT + TVA = TTC` | Étape 1 invalide -> focus + erreurs inline |

</frozen-after-approval>

## Code Map

- `src/db/schema/{enums,shipping,index}.ts`, `drizzle/`, `src/db/{shipping-defaults,seed}.ts` -- Enums (`shipping_zone_code`, `shipping_customs_mode`, `shipping_carrier_method`), `shipping_zones`/`shipping_rates`, migration SQL et seed 5 zones.
- `src/modules/pricing-shipping/{schema,shipping-calculator,repository,index}.ts` -- Routage DROM, calcul poids × format × franco/douane + TVA inverse et `quoteCheckoutShipping`.
- `src/infra/db/pricing-repository.ts`, `src/lib/cache-tags.ts` -- `findActiveShippingZonesWithRates()` Drizzle et `CACHE_TAGS.SHIPPING`.
- `src/app/(checkout)/{layout.tsx,commande/page.tsx,commande/actions.ts}`, `src/app/globals.css` -- Enveloppe `/commande` (`960 px`, sans barre basse, `scroll-padding-top: 64px`) et `quoteCheckoutShippingAction`.
- `src/components/checkout/{tunnel-checkout,selecteur-livraison,checkout-summary}.tsx` -- Étapes 1–2 + aperçu étape 3, focus `<h2>`, `RadioGroup` livraison, récapitulatif sticky/accordéon.
- `tests/{unit/shipping-module.test.ts,unit/checkout-ui.test.tsx,unit/ops-infra.test.ts,e2e/checkout.spec.ts}` -- Matrice I/O, dépôt SQL, `shipping-defaults.ts`, focus/redirect et E2E `320px`/`375px`/`1280px`.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/{enums,shipping,index}.ts`, `drizzle/`, `src/db/{shipping-defaults,seed}.ts` -- Créer enums, tables `shipping_zones`/`shipping_rates`, migration et seed 5 zones -- Persistance `AD-2`/`AD-10`.
- [x] `src/modules/pricing-shipping/{schema,shipping-calculator,repository,index}.ts` -- Implémenter routage DROM, calcul poids × format × franco/douane, TVA inverse et `quoteCheckoutShipping` -- Autorité serveur `AD-1`/`AD-2`.
- [x] `src/infra/db/pricing-repository.ts`, `src/lib/cache-tags.ts` -- Ajouter `findActiveShippingZonesWithRates()` et `CACHE_TAGS.SHIPPING` -- Dépôt PG découplé `AD-1`/`AD-8`.
- [x] `src/app/(checkout)/{layout.tsx,commande/page.tsx,commande/actions.ts}`, `src/app/globals.css` -- Créer enveloppe `/commande` (`960 px`, `scroll-padding-top: 64px`, sans barre basse) et `quoteCheckoutShippingAction` -- Isolation `UX-DR22`.
- [x] `src/components/checkout/{tunnel-checkout,selecteur-livraison,checkout-summary}.tsx` -- Construire étapes 1–2 (`autocomplete`, `RadioGroup`, Toulouse, Point Relais, douane) et aperçu étape 3 + récapitulatif -- Conformité `UX-DR22`/`UX-DR23`.
- [x] `tests/{unit/shipping-module.test.ts,unit/checkout-ui.test.tsx,unit/ops-infra.test.ts,e2e/checkout.spec.ts}` -- Couvrir zones/poids/formats/franco/douane/TVA, dépôt SQL, redirect, focus `<h2>` et E2E `320px`/`375px`/`1280px` -- Vérification complète.

**Acceptance Criteria:**
- Given migration appliquée et 5 zones seedées, when une acheteuse accède à `/commande`, saisit une adresse DROM (`974`), bascule entre `Retrait Toulouse` et livraison puis passe en étape 3, then le serveur recalcule frais/franco/douane/TVA sans flottant, omet la barre basse mobile, déplace le focus sur chaque `<h2>` et maintient la notice douane jusqu'à l'étape 3 sans débordement (`320px`/`375px`/`1280px`).
- Given un accès à `/commande` avec panier vide, when la page se charge, then elle redirige vers `/collections/toutes` avec message calme sans afficher de tunnel vide.

## Implementation Notes

- **Schéma, migration & seed (`AD-2`/`AD-10`) :** enums `shipping_zone_code`/`shipping_customs_mode`/`shipping_carrier_method` dans [enums.ts](../../src/db/schema/enums.ts), tables `shipping_zones` et `shipping_rates` dans [shipping.ts](../../src/db/schema/shipping.ts), migration [0004_red_changeling.sql](../../drizzle/0004_red_changeling.sql) et seed autonome des 5 zones (`LOCAL_TOULOUSE`, `FR_METRO` franco `60,00 €`, `DROM_971_976`, `INTL_MAURICE_MADAGASCAR`, `INTL_WORLD`) via [shipping-defaults.ts](../../src/db/shipping-defaults.ts) et [seed.ts](../../src/db/seed.ts).
- **Moteur livraison `pricing-shipping` (`AD-1`/`AD-2`/`AD-11`) :** routage DROM (`RE`/`GP`/`MQ`/`GF`/`YT` et préfixes `971`–`976`), calcul `totalWeightGrams` × `maxFormat` (`STANDARD < GRAND_FORMAT`), franco hors `customs_surcharge_cents`, retrait Toulouse `0,00 €` (quartier seul), extraction TVA inverse dans [shipping-calculator.ts](../../src/modules/pricing-shipping/shipping-calculator.ts) et [index.ts](../../src/modules/pricing-shipping/index.ts), dépôt [pricing-repository.ts](../../src/infra/db/pricing-repository.ts) et `CACHE_TAGS.SHIPPING` dans [cache-tags.ts](../../src/lib/cache-tags.ts).
- **Tunnel `/commande` (`UX-DR22`/`UX-DR23`) :** enveloppe dédiée `960 px` (`scroll-padding-top: 64px`, sans barre basse mobile) dans [layout.tsx](../../src/app/(checkout)/layout.tsx), [commande/page.tsx](../../src/app/(checkout)/commande/page.tsx) et [commande/actions.ts](../../src/app/(checkout)/commande/actions.ts), étapes 1–2 + aperçu étape 3 (plancher typo `>= 12px` vérifié) dans [tunnel-checkout.tsx](../../src/components/checkout/tunnel-checkout.tsx), [selecteur-livraison.tsx](../../src/components/checkout/selecteur-livraison.tsx) et [checkout-summary.tsx](../../src/components/checkout/checkout-summary.tsx).
- **Vérifications (post-patch) :** `pnpm db:migrate && pnpm db:seed` OK (`5` zones et grilles seedées) ; `pnpm typecheck && pnpm lint && pnpm test` OK (`20` fichiers / `104` tests Vitest, `0` erreur ESLint, `6` warnings `@next/next/no-img-element`) ; `shipping-module.test.ts` avec `.env` OK (`8/8` sur PG réel) ; `pnpm build` OK (`standalone`, `/commande` dynamique) ; `pnpm exec playwright test --workers=2` OK (`48/48` tests sur `desktop-1280`, `mobile-375`, `mobile-320`).

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:372-382,454-458` | high | patch | `overrides?.selectedRateId ?? quote?.selectedOption?.rateId` avale les `null` explicites lors d'une resoumission d'étape 1, conservant l'ancienne sélection ou générant un faux avis d'indisponibilité. |
| BH-2 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:626-642` | high | patch | Le bouton `Réessayer` du bandeau `networkError` appelle `requestShippingQuote()` directement sans valider l'étape 1 ni appeler `setStep(2)`. |
| BH-3 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:385-400,791-814` | medium | patch | `#checkout-country` n'affiche pas `fieldErrors.countryCode` et les erreurs `VALIDATION_ERROR` sur clés hors formulaire (`items`, `promoCode`, `selectedRateId`) sont ignorées sans `networkError`. |
| BH-4 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:225-244,407-426` | medium | patch | `cart.notices` n'est jamais affiché lorsque `cart.items.length > 0`, masquant les retraits ou plafonnements de stock partiels. |
| BH-5 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:972-1086` | medium | patch | Les 4 champs requis d'adresse de facturation distincte omettent `aria-required="true"`, les `id` sur les `<p role="alert">` et `aria-describedby`. |
| BH-6 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:351-435,581-593,1156-1163` | medium | patch | Aucun compteur de séquence dans `requestShippingQuote` : une réponse tardive peut écraser un devis plus récent ou un retour à l'étape 1. |
| BH-7 | blind-hunter | `src/db/seed.ts:220-272` | low | reject | `pnpm db:seed` est une commande CLI exécutée séquentiellement (identique au seed produits/promos), la sélection runtime reste déterministe et une transaction/contrainte unique ajouterait une complexité disproportionnée. |
| BH-8 | blind-hunter | `src/components/checkout/checkout-summary.tsx:209-224`, `src/components/checkout/tunnel-checkout.tsx:454-462` | low | patch | `CheckoutSummary` affiche « À calculer à l'étape 2 » même quand `quote !== null && !selectedOption`, et `relayPointName` reste conservé après modification du pays/code postal. |
| BH-9 | blind-hunter | `src/modules/pricing-shipping/shipping-calculator.ts:37-40`, `src/modules/pricing-shipping/index.ts:211-219`, `src/modules/pricing-shipping/schema.ts:194-213` | low | patch | `dromPrefixes` ne filtre pas `""` et `computeEvaluationWithSettings` appelle `getStoreSettings()` deux fois (corrigés directement) ; les refactorings cosmétiques transversaux sont écartés pour préserver `AD-1` et limiter le bruit. |
| EC-1 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:372-382` | high | patch | Confirmé (même cause racine que BH-1) : `??` ignore les surcharges `null`. |
| EC-2 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:444-458` | medium | patch | `handleStep1Submit` ne réinitialise pas `fieldErrors` quand `validateStep1()` passe et `updateFormField('countryCode')` laisse une ancienne erreur `postalCode`. |
| EC-3 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:633-640` | high | patch | Confirmé (même cause racine que BH-2) : `Réessayer` perd la sélection demandée et la transition étape 1 -> 2. |
| EC-4 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:241-244` | medium | patch | Confirmé (même cause racine que BH-4) : `cart.notices` non rendu quand des articles restent disponibles. |
| EC-5 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:219-223` | high | patch | Un `promoCode` présent dans `pdc_cart_v1` qui déclenche `RATE_LIMITED` bloque le chargement initial de `/commande` sans tentative de repli sans code promo. |
| EC-6 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:366-435` | medium | patch | Confirmé (même cause racine que BH-6) : absence de séquence anti-course sur les devis livraison. |
| EC-7 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:972-1086` | medium | patch | Confirmé (même cause racine que BH-5) : `aria-required` et `aria-describedby` manquants sur la facturation distincte. |
| EC-8 | edge-case-hunter | `src/modules/pricing-shipping/shipping-calculator.ts:37-45` | low | patch | Confirmé (même cause racine que BH-9) : un préfixe vide dans `postalPrefixes` matcherait tout code postal `FR`. |
| EC-9 | edge-case-hunter | `src/modules/pricing-shipping/schema.ts:208-210` | low | patch | La regex internationale `/^[A-Za-z0-9\s-]{2,16}$/` accepte `"--"` sans caractère alphanumérique. |
| EC-10 | edge-case-hunter | `src/modules/pricing-shipping/index.ts:211-219` | low | patch | Confirmé (même cause racine que BH-9) : double appel `deps.getStoreSettings()` par devis. |
| VG-1 | verification-gap | `src/infra/db/pricing-repository.ts:192-231`, `src/db/seed.ts:220-272` | high | patch | Pré-vérifié (broken-verification gap) : `findActiveShippingZonesWithRates` et le seed `shippingRates` ne sont pas vérifiés sous `pnpm test` sans `DATABASE_URL`, et `checkout.spec.ts` ne couvre ni `FR_METRO` ni `INTL_MAURICE_MADAGASCAR`. |
| VG-2 | verification-gap | `src/components/checkout/tunnel-checkout.tsx:328-346,956-1116,549-558,1235-1237` | medium | patch | Pré-vérifié (regression gap) : validation, focus et affichage étape 3 de l'adresse de facturation distincte non testés. |
| VG-3 | verification-gap | `src/components/checkout/selecteur-livraison.tsx:39-41,154-188`, `src/components/checkout/checkout-summary.tsx:210-234` | medium | patch | Pré-vérifié (regression gap) : rendu UI du franco (`0,00 € (Franco)`) et de la décomposition `SURCHARGE_INCLUDED` non testé. |
| VG-4 | verification-gap | `src/modules/pricing-shipping/shipping-calculator.ts:276-338`, `src/components/checkout/selecteur-livraison.tsx:74-103` | medium | patch | Pré-vérifié (regression gap) : sélection par `selectedRateId`, avis de repli sur sélection obsolète et cas `availableOptions` vide / `LOCAL_TOULOUSE` inactif non testés. |
| VG-Other-1 | verification-gap | `src/components/checkout/tunnel-checkout.tsx:372-381,454-458` | high | patch | Confirmé (même cause racine que BH-1/EC-1) : `null` écrasé par `??`. |
| VG-Other-2 | verification-gap | `src/components/checkout/tunnel-checkout.tsx:219-223,384-404` | high | patch | Confirmé (mêmes causes racines que EC-5 et BH-3) : blocage `RATE_LIMITED` initial et `VALIDATION_ERROR` non mappé silencieux. |
| VG-Other-3 | verification-gap | `src/components/checkout/tunnel-checkout.tsx:633-640` | high | patch | Confirmé (même cause racine que BH-2/EC-3) : `Réessayer` n'avance pas à l'étape 2. |

## Design Notes

- Isoler `/commande` dans `src/app/(checkout)/` (`data-checkout-shell="true"` -> `scroll-padding-top: 64px`) pour omettre `BarreNavigationMobileBasse`, `BandeauAnnonce` et `PiedDePage` tout en gardant `NotificationToastProvider` (`bottom-4`).
- L'étape 3 sert d'aperçu récapitulatif serveur (notice douane persistée + retour étape 2) prêt pour les Stories 2.2–2.3.

## Verification

**Commands:**
- `pnpm db:generate && pnpm db:migrate && pnpm db:seed` -- expected: tables créées et 5 zones seedées idempotentement.
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build` -- expected: 0 erreur TS/ESLint, tests et build `standalone` verts.
- `pnpm exec playwright test --workers=2` -- expected: suites `shell`, `editorial`, `catalog`, `cart` et `checkout` vertes (`320px`/`375px`/`1280px`).

**Manual checks (if no CLI):**
- Vérifier au clavier le focus `<h2>` sur `1 → 2 → 3`, `RadioGroup` livraison et l'absence de barre basse mobile sur `320px`.