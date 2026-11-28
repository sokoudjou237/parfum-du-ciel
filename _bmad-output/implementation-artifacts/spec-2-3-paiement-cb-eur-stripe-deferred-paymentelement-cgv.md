---
title: 'Story 2.3 : Paiement CB EUR via Stripe Deferred PaymentElement (SAQ A / 3DS2) et garde CGV'
type: 'feature'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
baseline_commit: '4841121fa1f8c3d3cd57d66d5ef3ec4fae297a17'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'étape 3 du tunnel `/commande` n'affiche qu'un aperçu statique sans `StripePaymentProvider`, sans routes `/api/checkout/initiate-payment` / `release-draft` / `status`, et sans `PaymentElement` SAQ A ni garde CGV ou sonde post-`3DS2`.

**Approach:** Installer `stripe`, `@stripe/stripe-js` et `@stripe/react-stripe-js`, implémenter `StripePaymentProvider`, exposer les 3 routes Node.js sécurisées par cookie `HttpOnly` signé `checkout_session`, et livrer `module-paiement-cb` en étape 3 (`Elements` Deferred Intent, garde CGV, bandeau TTL `HH:MM`, sonde max `25 s`).

## Boundaries & Constraints

**Always:**
- `AD-1` : `src/infra/stripe/index.ts` implémente `src/ports/payment-provider.ts` et est câblé via `src/lib/container.ts` ; routes et UI n'importent jamais `stripe` serveur ni `src/infra/**`.
- `AD-2` / `AD-4` / `AD-11` : Zéro donnée carte sur serveur (SAQ A). Routes `/api/checkout/*` en `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `Cache-Control: no-store`. `initiate-payment` valide Zod, applique `rate_limits` IP (`x-real-ip`) et plafond `<= 50` unités/session, exécute `reserveCheckoutIntent` (`409 PRICE_CHANGED` sur écart total, `409` sur stock/promo/livraison), appelle `paymentProvider.createIntent` (`eur`) **hors transaction DB** (libérant immédiatement la réservation si Stripe échoue -> `502`), attache `payment_intent_id` (`PAYMENT_CREATED`) et pose le cookie `HttpOnly; SameSite=Lax` (`Secure` en prod) signé HMAC `checkout_session` (`crypto.timingSafeEqual`).
- `UX-DR24` / WCAG 2.2 AA : Étape 3 monte `<Elements options={{ mode: 'payment', amount, currency: 'eur', locale: 'fr' }}>` (`elements.update()` si étape 2 change le total) sans réserver ni appeler `createIntent` avant soumission. Chaque `<iframe>` CB/`3DS2` porte un `title`. La `Checkbox` CGV (non pré-cochée, `>= 44×44 px`, `/cgv` `(nouvel onglet)` sans perte de saisie) bloque CB, Apple/Google Pay et verrou TTL : non cochée -> focus CGV + alerte `#B91C1C` `aria-live="assertive"` « Veuillez accepter les CGV pour continuer ». Au-dessus des CGV : récap (`art. 293 B du CGI` ou TVA), notice douane persistée et encart débit immédiat précommande. Bandeau TTL horodaté (« Vos articles sont réservés jusqu'à [HH:MM] », `Europe/Paris`, `tabular-nums`, `aria-live="polite"` à l'init et `<= 2 min`). CTA `Payer [XX,XX €] (commande avec obligation de paiement)`. Retour étape 2 appelle `release-draft`. Post-`3DS2` : focus sur alerte `#B91C1C` en échec ; sonde `/api/checkout/status` max `25 s` avant bouton « Actualiser le statut » + lien `/contact` ; texte statique sous `prefers-reduced-motion`.

**Never:**
- Périmètres Stories 2.4–2.5 : `/api/webhooks/stripe`, tables `orders`/`order_items`/`webhook_events`/`payment_incidents`, décrémentation physique stock/quota, cron `60 s`, `/commande/reprise/[token]`.
- Données carte serveur, `disabled:opacity-50`, appel Stripe dans une transaction SQL, ou statut lu via `?payment_intent=` sans cookie signé.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Garde CGV | CGV décochée, clic `Payer` | 0 appel `initiate-payment` ni verrou TTL ; focus CGV + alerte `#B91C1C` `aria-live="assertive"` | Bloque CB et Apple/Google Pay |
| `409 PRICE_CHANGED` | `expectedTotalTtcCents != serverTotal` | HTTP `409` (`PRICE_CHANGED`), 0 réservation, 0 `PaymentIntent`, rafraîchit montant + `elements.update()` | Message calme en français |
| Initiation nominale | CGV cochée, `elements.submit()` OK | Réservation commitée, `createIntent` `eur` hors tx, `PAYMENT_CREATED`, cookie `HttpOnly` signé, bandeau TTL `HH:MM` | Échec Stripe -> libération immédiate + HTTP `502` |
| Rate-limit IP | `> 15` initiations / `15 min` (`x-real-ip`) | HTTP `429 RATE_LIMITED`, 0 réservation ni appel Stripe | Message calme |
| Retour étape 2 | Clic retour étape 2 après réservation | `POST /api/checkout/release-draft` libère stock/promo, annule intent (tolérant `already succeeded`), efface cookie | Idempotent si aucun brouillon |
| Sonde post-`3DS2` | `GET /api/checkout/status` | Sonde authentifiée par cookie signé jusqu'à `CONFIRMED` ou `25 s` max -> bouton actualiser + `/contact` | Cookie absent/invalide -> HTTP `401` |

</frozen-after-approval>

## Code Map

- `package.json`, `pnpm-lock.yaml`, `.env.example`, `src/infra/stripe/index.ts` -- SDK Stripe (`stripe`, `@stripe/stripe-js`, `@stripe/react-stripe-js`), variables env et `createStripePaymentProvider()` (`createIntent`, `cancelIntent` tolérant `already succeeded`, `refundIntent`, `verifyWebhook`).
- `src/modules/checkout-orders/{crypto.ts,schema.ts,repository.ts,index.ts}`, `src/infra/db/checkout-repository.ts`, `src/lib/container.ts` -- Cookie HMAC `checkout_session`, `initiatePayment` (rate-limit, réservation, Stripe post-commit, compensation), `getPaymentStatus`, `cancelIntent` dans `releaseCheckoutDraft`, câblage container.
- `src/app/api/checkout/{initiate-payment/route.ts,release-draft/route.ts,status/route.ts}` -- 3 routes Node.js `force-dynamic` (`no-store`, Zod, `x-real-ip`, `409 PRICE_CHANGED`, cookie `HttpOnly` signé).
- `src/components/checkout/module-paiement-cb.tsx`, `src/components/checkout/tunnel-checkout.tsx`, `src/app/(checkout)/commande/page.tsx` -- Étape 3 Deferred `PaymentElement` (`elements.update()`, `title` iframes), garde CGV, encart débit immédiat précommande, bandeau TTL, focus `3DS2`, sonde `25 s` + `/contact`.
- `tests/unit/{stripe-provider.test.ts,checkout-payment-api.test.ts,checkout-ui.test.tsx}`, `tests/e2e/checkout.spec.ts` -- Tests adaptateur Stripe, routes API (`409`, `429`, `401`, compensation, `release-draft`), UI CGV/TTL/sonde et E2E étape 3 (`320px`/`375px`/`1280px`).

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `.env.example`, `src/infra/stripe/index.ts` -- Installer SDK Stripe, documenter env et implémenter `createStripePaymentProvider` sur `PaymentProvider` -- Inversion `AD-1`/`AD-4`.
- [x] `src/modules/checkout-orders/{crypto.ts,schema.ts,repository.ts,index.ts}`, `src/infra/db/checkout-repository.ts`, `src/lib/container.ts` -- Implémenter cookie HMAC `checkout_session`, `initiatePayment`, `getPaymentStatus`, compensation échec Stripe et `cancelIntent` dans `releaseCheckoutDraft` -- Atomicité `AD-3`/`AD-4`/`AD-11`.
- [x] `src/app/api/checkout/{initiate-payment/route.ts,release-draft/route.ts,status/route.ts}` -- Exposer les 3 Route Handlers `nodejs`/`force-dynamic` (`400`, `401`, `409`, `429`, `502`, cookie `HttpOnly` signé) -- Frontières HTTP `AD-4`/`AD-11`.
- [x] `src/components/checkout/module-paiement-cb.tsx`, `src/components/checkout/tunnel-checkout.tsx`, `src/app/(checkout)/commande/page.tsx` -- Livrer `module-paiement-cb` (Deferred `PaymentElement`, `elements.update()`, `title`, garde CGV, débit immédiat précommande, TTL `HH:MM`, focus `3DS2`, sonde `25 s`, `release-draft`) -- Conformité `UX-DR24`.
- [x] `tests/unit/{stripe-provider.test.ts,checkout-payment-api.test.ts,checkout-ui.test.tsx}`, `tests/e2e/checkout.spec.ts` -- Couvrir Stripe, API, CGV, TTL, sonde `25 s` et E2E étape 3 (`320px`/`375px`/`1280px`) -- Vérification `FR10`/`FR11`/`NFR1`/`NFR3`.

**Acceptance Criteria:**
- Given une acheteuse en étape 3 sur `/commande`, when elle clique `Payer [XX,XX €] (commande avec obligation de paiement)` sans cocher les CGV, then 0 appel `initiate-payment` ni verrou TTL ne part, focus CGV + alerte `#B91C1C` `aria-live="assertive"` ; une fois cochées, `initiate-payment` vérifie `409 PRICE_CHANGED`, réserve le stock avant Stripe `eur`, pose le cookie `HttpOnly` signé, affiche le bandeau TTL `HH:MM` et sonde `/api/checkout/status` max `25 s` avant actualisation + `/contact`.
- Given un retour étape 3 -> 2 après réservation active, when la cliente revient en étape 2, then `release-draft` libère le stock et efface le cookie, et tout changement de total appelle `elements.update()` sans débordement (`320px`/`375px`/`1280px`).

## Implementation Notes

- **SDK Stripe & adaptateur (`AD-1`/`AD-4`) :** installation de `stripe@23.2.0`, `@stripe/stripe-js@10.4.0` et `@stripe/react-stripe-js@7.1.0` dans [package.json](../../package.json), documentation env dans [.env.example](../../.env.example), implémentation `createStripePaymentProvider()` dans [stripe/index.ts](../../src/infra/stripe/index.ts) câblée via [container.ts](../../src/lib/container.ts).
- **Orchestration & routes `/api/checkout/*` (`AD-3`/`AD-4`/`AD-11`) :** signature/vérification HMAC `checkout_session` dans [crypto.ts](../../src/modules/checkout-orders/crypto.ts), `initiatePayment` (rate-limit `x-real-ip`, plafond `<= 50` unités, commit DB avant Stripe `eur`, compensation `releaseCheckoutIntentById` -> `502`, attachement `PAYMENT_CREATED`), `getPaymentStatus` et `cancelIntent` dans [checkout-orders/index.ts](../../src/modules/checkout-orders/index.ts) + [checkout-repository.ts](../../src/infra/db/checkout-repository.ts), exposés par [initiate-payment/route.ts](../../src/app/api/checkout/initiate-payment/route.ts), [release-draft/route.ts](../../src/app/api/checkout/release-draft/route.ts) et [status/route.ts](../../src/app/api/checkout/status/route.ts).
- **Interface étape 3 `module-paiement-cb` (`UX-DR24`) :** [module-paiement-cb.tsx](../../src/components/checkout/module-paiement-cb.tsx) et [tunnel-checkout.tsx](../../src/components/checkout/tunnel-checkout.tsx) (`Elements` Deferred Intent + `elements.update()`, `title` sur iframes, garde CGV `>= 44×44 px`, encart précommande/TVA/douane pré-CGV, bandeau TTL `HH:MM`, focus `3DS2`, sonde max `25 s` + `/contact`, `release-draft` au retour étape 2).
- **Vérifications :** `pnpm typecheck && pnpm lint && pnpm test` OK (`0` erreur TS/ESLint, `23/23` fichiers Vitest, `131` réussis / `4` tests PG skippés sans `DATABASE_URL`) ; `checkout-orders.test.ts` + `checkout-payment-api.test.ts` + `stripe-provider.test.ts` avec `.env` OK (`23/23`, `0` skippé) ; `pnpm build` OK (`standalone`) ; Playwright OK (`57/57` sur `desktop-1280`, `mobile-375`, `mobile-320`).

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 | blind-hunter | `src/components/checkout/module-paiement-cb.tsx:348-407,485-490,630-637,983-993` | high | patch | `startStatusPolling` rend la main dès le premier poll et `finally` remet `isSubmitting` à `false` pendant `phase === 'polling'`, permettant une double soumission sur le bouton `aria-disabled`. |
| BH-2 | blind-hunter | `src/components/checkout/module-paiement-cb.tsx:606-616,673-680,884-896` | high | patch | `handleExpressConfirm` lit `paymentErrorRef.current` avant le commit React (`event.paymentFailed` jamais appelé) et `PaymentElement` laisse `fields.billingDetails` par défaut tout en passant `confirmParams.payment_method_data.billing_details`. |
| BH-3 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:615-655`, `src/components/checkout/module-paiement-cb.tsx:513-599` | high | patch | Quitter l'étape 3 pendant un `initiate-payment` en vol saute `release-draft` ; en outre, un échec `502`/`409` en ré-essai laisse l'ancien bandeau TTL affiché. |
| BH-4 | blind-hunter | `src/modules/checkout-orders/index.ts:903-916,970-991` | high | patch | `rateLimitStore.consume` et `attachPaymentIntent` ne sont pas protégés par `try/catch` : une exception sur `attachPaymentIntent` abandonne un `PaymentIntent` Stripe actif sans compensation. |
| BH-5 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:368-491,853-919,961-990`, `src/components/checkout/module-paiement-cb.tsx:389-413` | medium | patch | `handleRefreshRedirectReturnStatus` sans garde `isRefreshing`, timers `setTimeout` non nettoyés dépassant le budget `25 s`, et query params `?payment_return`/`payment_intent_client_secret` conservés dans l'URL. |
| BH-6 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:837-851,1736-1810` | medium | patch | Après `409 PRICE_CHANGED`, si le devis rafraîchi retourne `selectedOption === null`, l'étape 3 reste active et rend une colonne vide (`null`). |
| BH-7 | blind-hunter | `src/components/checkout/module-paiement-cb.tsx:152-176`, `src/components/checkout/tunnel-checkout.tsx:1970-1988` | low | patch | Si `quote.totalTtcCents` change avant le chargement complet de `elements`, `StripeElementsAmountSync` n'appelle pas `elements.update()`. |
| BH-8 | blind-hunter | `src/modules/checkout-orders/crypto.ts:152-165`, `src/app/api/checkout/release-draft/route.ts:62-73` | low | patch | `verifyCheckoutSessionCookie` n'applique pas de durée maximale serveur sur `issuedAt` (24 h) et `release-draft` renvoie `401` sans effacer un cookie invalide. |
| BH-9 | blind-hunter | `src/components/checkout/tunnel-checkout.tsx:433,897`, `src/components/checkout/module-paiement-cb.tsx:158,383,1006`, `src/modules/checkout-orders/index.ts:942-952` | medium | patch | Message « pas été facturés » inexact sur `EXPIRED_REFUNDED`/`OVERSOLD_REFUNDED`, et montant `< 50` centimes rejeté par Stripe alors qu'`Elements` borne à `50`. |
| EC-1 | edge-case-hunter | `src/components/checkout/module-paiement-cb.tsx:485-489` | high | patch | Confirmé (même cause racine que BH-1) : double soumission possible en `phase === 'polling'`. |
| EC-2 | edge-case-hunter | `src/components/checkout/module-paiement-cb.tsx:502-630` | high | patch | Soumettre `card_form` quand `hasStripeElements` est `true` mais `stripe`/`elements` encore `null` crée une réservation et sonde 25 s sans confirmer de carte. |
| EC-3 | edge-case-hunter | `src/components/checkout/module-paiement-cb.tsx:673-680` | high | patch | Confirmé (même cause racine que BH-2) : `paymentErrorRef.current` est `null` avant commit React dans `handleExpressConfirm`. |
| EC-4 | edge-case-hunter | `src/modules/checkout-orders/index.ts:970-991` | high | patch | Confirmé (même cause racine que BH-4) : exception `attachPaymentIntent` sans compensation. |
| EC-5 | edge-case-hunter | `src/modules/checkout-orders/index.ts:903-908` | medium | patch | Confirmé (même cause racine que BH-4) : exception `rateLimitStore.consume` non interceptée. |
| EC-6 | edge-case-hunter | `src/modules/checkout-orders/index.ts:942-952` | medium | patch | Confirmé (même cause racine que BH-9) : montant `0..49` centimes non rejeté avant Stripe. |
| EC-7 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:404-418` | medium | patch | `GET /api/checkout/status` retournant `404` prolonge inutilement la sonde `25 s` au lieu d'arrêter immédiatement. |
| EC-8 | edge-case-hunter | `src/components/checkout/tunnel-checkout.tsx:853-855` | medium | patch | Confirmé (même cause racine que BH-5) : clics multiples sur « Actualiser le statut » en vol. |
| VG-1 | verification-gap | `src/components/checkout/tunnel-checkout.tsx:368-491,853-1021` | high | patch | Pré-vérifié (regression gap) : parcours retour redirection `3DS2` (`?payment_return=1`, `?redirect_status=failed`) non testé. |
| VG-2 | verification-gap | `src/components/checkout/module-paiement-cb.tsx:485-680,861-875` | medium | patch | Pré-vérifié (regression gap) : callbacks `onClick`/`onConfirm` de `ExpressCheckoutElement` et `event.paymentFailed` non testés. |
| VG-3 | verification-gap | `src/app/api/checkout/initiate-payment/route.ts:71-73`, `src/modules/checkout-orders/index.ts:809-810,931-938` | medium | patch | Pré-vérifié (regression gap) : réutilisation du cookie `checkout_session` en ré-essai et annulation du `PaymentIntent` remplacé non testées. |
| VG-4 | verification-gap | `src/modules/checkout-orders/index.ts:254-265,1085-1099`, `src/app/api/checkout/status/route.ts:48-65` | medium | patch | Pré-vérifié (regression gap) : mapping serveur `getPaymentStatus` pour `CONFIRMED`/`EXPIRED_RECOVERY_CONFIRMED` et statuts terminaux non testé. |
| VG-Other-1 | verification-gap | `src/components/checkout/module-paiement-cb.tsx:673-680` | high | patch | Confirmé (même cause racine que BH-2/EC-3) : `paymentErrorRef.current` lu avant commit React. |

## Design Notes

- **Dev/CI sans clé Stripe :** `<Elements>` se monte si `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` est défini ; sinon repli accessible conservant garde CGV, `initiate-payment`, bandeau TTL et sonde `25 s`.
- **Compensation & cookie HMAC :** Si `createIntent` échoue après commit DB, `releaseCheckoutIntentById` libère le stock immédiatement ; cookie `base64url(JSON).hmacHex` signé par `resolveCheckoutHmacSecret()` et vérifié via `timingSafeEqual`.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build` -- expected: 0 erreur TS/ESLint, tests et build `standalone` verts (`AD-1` et CSP Stripe intacts).
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/checkout-orders.test.ts tests/unit/checkout-payment-api.test.ts tests/unit/stripe-provider.test.ts` -- expected: tests PG + API + Stripe 100 % verts.
- `pnpm exec playwright test --workers=2` -- expected: toutes suites E2E vertes incluant étape 3 CGV, `409 PRICE_CHANGED`, TTL et `release-draft` (`320px`/`375px`/`1280px`).

**Manual checks (if no CLI):**
- Vérifier `title` sur les iframes Stripe et zéro `disabled:opacity-50` sur le CTA paiement.
