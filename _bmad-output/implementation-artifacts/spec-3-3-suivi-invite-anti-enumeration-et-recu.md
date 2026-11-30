---
title: 'Story 3.3 : Suivi invité anti-énumération (/suivi, /suivi/[token]) et accès au reçu Stripe'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: '6856be537eea1b9ed48824384dfed8f64abd4f97'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Une acheteuse invitée ne peut ni retrouver l'avancement de sa commande ou précommande, ni son lien de reçu, ni les consignes de retrait Toulouse : les liens `/suivi/[token]` des emails et le bandeau « Suivre ma commande » mènent à des pages inexistantes.

**Approach:** Ajouter les pages `/suivi` (numéro de commande + email ou code postal) et `/suivi/[token]` (lien d'email 256 bits) avec réponse neutre anti-énumération, limitation de débit par IP, vérification secondaire avant les données sensibles et cookie HMAC de 15 min ; le reçu Stripe remplace le téléchargement de facture PDF (reportée).

## Boundaries & Constraints

**Always:**
- Recherche `/suivi` : Server Action Zod ; numéro `CMD-AAAA-[10 Base32]` normalisé (majuscules, espaces/tirets tolérés) + email (`trim`, minuscules) **ou** code postal (sans espaces, majuscules) comparés au snapshot de livraison/email de la commande en temps constant ; toute combinaison invalide, inconnue ou refusée renvoie **le même** message neutre `aria-live="polite"` + lien `/contact`, sans divulguer l'existence du numéro ou de l'email, avec un travail équivalent (hash factice si commande introuvable). `rate_limits` par IP (`x-real-ip` via `getClientIpFromHeaders`, clé dédiée, `10` requêtes / `15 min`) : dépassement -> message calme, sans lecture de commande.
- `/suivi/[token]` : jeton 64 hex, recherche par `sha256(token) = orders.tracking_token_hash` (jamais de jeton en log/`data-*`) ; jeton malformé, inconnu ou commande anonymisée -> même page neutre + lien `/contact`. Avant vérification : numéro, statut et lignes seulement. Une vérification secondaire (email **ou** code postal) est exigée avant l'adresse complète, les consignes de retrait Toulouse exactes et le lien du reçu. En-têtes `Referrer-Policy: no-referrer` et `X-Robots-Tag: noindex` pour `/suivi/:token*` (règle `next.config.ts` après la règle globale), `robots noindex`, rendu `force-dynamic`.
- Après validation réussie (sur `/suivi` ou `/suivi/[token]`) : cookie signé `HMAC-SHA256` (`resolveCheckoutHmacSecret`, `timingSafeEqual`), `HttpOnly; Secure` (production) `; SameSite=Lax; Path=/suivi`, TTL `15 min`, scope `orderId` ; tant qu'il est valide pour la commande, `/suivi/[token]` n'exige plus la vérification. Détail identique sur les deux routes (composant partagé).
- Libellés de statut FR centralisés : `PAID` « Confirmée », `PREORDER_PAID` « En attente d'arrivage » (fenêtre d'expédition), `READY_FOR_PICKUP` « Prête au retrait », `SHIPPED` « Expédiée », `CANCELED` « Annulée », `REFUNDED` « Remboursée ». Lien du reçu : après vérification, `paymentProvider.getReceiptUrl` est rappelé s'il manque en base, avec mise à jour de `orders.receipt_url` (écriture conditionnelle) ; en cas d'échec le détail s'affiche sans lien.
- Accessibilité et mobile : formulaires étiquetés, erreurs `aria-live`, cibles `>= 44×44 px`, aucun débordement à `320`/`375`/`1280 px` ; lien `/contact?objet=rgpd` pour les demandes RGPD invité ; `AD-1` respecté.

**Never:**
- Endpoint `/api/invoices/*`, PDF, R2, facture maison (reportés) ; formulaire de renvoi du lien (reporté) ; compte client, connexion, avis (Story 3.4/Épic 5) ; diffusion de l'adresse complète ou des consignes avant vérification ; indication « token invalide / 404 » distincte.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Recherche valide | `CMD-…` + email ou code postal exacts | Détail complet + cookie `Path=/suivi` | N/A |
| Combinaison invalide | numéro inconnu / mauvais email ou code postal | Message neutre identique + `/contact` | Aucun détail, aucune différence de réponse |
| Lien valide non vérifié | `/suivi/[token]` sans cookie | Numéro, statut, lignes ; formulaire de vérification ; pas d'adresse ni de reçu | N/A |
| Vérification réussie | email ou code postal exacts | Adresse, consignes Toulouse, reçu ; cookie 15 min | Échec Stripe -> détail sans reçu |
| Jeton invalide | malformé / inconnu / anonymisée | Page neutre identique à une recherche refusée | Aucun log du jeton |
| Cookie valide | 2e visite < 15 min | Détail sans nouvelle vérification | Cookie altéré/expiré -> vérification exigée |
| Rafale | `> 10` essais / 15 min / IP | Message calme, 0 lecture | N/A |
| Précommande | `PREORDER_PAID` | « En attente d'arrivage » + fenêtre d'expédition | N/A |

</frozen-after-approval>

## Code Map

- `src/app/(storefront)/suivi/page.tsx`, `src/app/(storefront)/suivi/[token]/page.tsx`, `src/app/(storefront)/suivi/actions.ts` -- pages et Server Actions (modèle `src/app/(checkout)/commande/reprise/[token]/page.tsx` et `src/app/(checkout)/commande/actions.ts`) ; lien existant « Suivre ma commande ».
- `src/components/tracking/{suivi-recherche.tsx,suivi-detail.tsx}` -- formulaires, détail partagé, libellés de statut.
- `src/modules/checkout-orders/{crypto.ts,repository.ts,index.ts}`, `src/infra/db/checkout-repository.ts` -- `signTrackingProofCookie`/`verifyTrackingProofCookie` (modèle `signCheckoutSessionCookie`), `findOrderForTracking` (par numéro ou hash de jeton), `lookupTrackingByOrderNumber`/`lookupTrackingByToken`/`verifyTrackingSecondary`, rate limit, mise à jour du reçu ; réutiliser `sha256Hex`, `rateLimitStore`, `paymentProvider.getReceiptUrl`, `setOrderReceiptUrl`.
- `next.config.ts` -- règle d'en-têtes `/suivi/:token*` ; `tests/unit/next-config.test.ts`.
- `tests/unit/{checkout-tracking.test.ts,checkout-tracking-ui.test.tsx}`, `tests/e2e/suivi.spec.ts` -- matrice complète, `320`/`375`/`1280 px` ; ajouter les fichiers Postgres au job CI.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/checkout-orders/*`, `src/infra/db/checkout-repository.ts` -- lookups, comparaison temps constant, rate limit, cookie HMAC, reçu à la demande -- `AD-6`/`AD-11`.
- [x] `src/app/(storefront)/suivi/**`, `src/components/tracking/*`, `next.config.ts` -- pages, détail, en-têtes -- `FR20`/`UX-DR25`.
- [x] `tests/unit/*`, `tests/e2e/suivi.spec.ts`, `.github/workflows/ci-build-ghcr.yml` -- matrice et E2E -- `NFR2`/`NFR3`.

**Acceptance Criteria:**
- Given n'importe quelle combinaison de numéro, email, code postal ou jeton, when elle est invalide, inconnue ou anonymisée, then la réponse est identique et ne révèle jamais l'existence d'une commande.
- Given un lien d'email valide, when la cliente vérifie son email ou son code postal, then elle voit adresse, consignes Toulouse et reçu pendant 15 min sans nouvelle vérification.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 / BH-2 / EC-3 | blind-hunter, edge-case | limite de débit par IP seulement | high | patch | Un attaquant distribué qui détient un numéro de commande ou un jeton peut deviner le code postal (≈ 5 chiffres, souvent connu) depuis de nombreuses IP ; ajouter un second seau clé sur la commande (numéro normalisé ou hash du jeton, indépendant de l'existence de la commande). |
| BH-5 | blind-hunter | pas de `Cache-Control: no-store` sur les pages `/suivi` | medium | patch | Les pages rendent nom, adresse et reçu ; `force-dynamic` n'empêche pas un cache intermédiaire ou le bfcache ; ajouter l'en-tête (règle `next.config.ts`) et son test. |
| EC-claim (summary) | edge-case | résumé avant vérification expose total TTC et date | medium | patch | Le frozen limite l'affichage avant vérification à numéro, statut et lignes ; retirer total/date de ce résumé. |
| VG-1 / VG-2 | verification-gap | email client distinct de `guestEmail`, préfixe d'URL du reçu | medium | patch | Supprimer la branche `customerEmail` ou la garde `startsWith` ne fait échouer aucun test ; ajouter les cas. |
| BH-3 / EC-2 | blind-hunter, edge-case | IP absente ou usurpée, compteur partagé | low | reject | Traefik réécrit `x-real-ip` (architecture AD-11), même helper que `initiate-payment` et la reprise. |
| BH-4 / BH-13 | blind-hunter | tentatives réussies comptées, 10 essais | low | reject | 10 essais / 15 min suffisent à une cliente légitime ; compromis volontaire du spec. |
| EC-1 | edge-case | GET de `/suivi/[token]` sans limite | low | reject | Jeton 256 bits (non devinable) ; la limite protège la vérification secondaire. |
| BH-6 / EC-7 / EC-8 / EC-9 | blind-hunter, edge-case | appel Stripe dans le rendu, sans délai ni cache négatif | low | reject | Un reçu absent est rare et le résultat est stocké dès qu'il existe ; l'échec ne bloque jamais le détail. |
| EC-12 / EC-13 | edge-case | un seul cookie, preuve non liée à une session | low | reject | Spec : cookie unique signé `HttpOnly`, scope `orderId`, 15 min ; le vol de cookie suppose déjà un accès au navigateur. |
| EC-4 / EC-5 / EC-17 / EC-18 | edge-case | `guestEmail`/code postal nuls, commandes non payées | false | reject | Colonnes `NOT NULL` ; une commande n'existe qu'après paiement confirmé. |
| EC-6 / EC-claim-work | edge-case | asymétrie de travail ou de temps entre commande existante et inconnue | low | reject | Écart de quelques ms noyé par la gigue réseau ; hash factice et temps constant déjà en place. |
| EC-14 / EC-15 / EC-16 | edge-case | exceptions de `getContainer`, `cookies().set`, branche finale du composant | low | reject | Une exception renvoie une page d'erreur Next sans donnée ; aucune fuite. |
| BH-7 / BH-8 / BH-12 | blind-hunter | logs minces, tolérance Crockford O/I/L, accessibilité du retour d'erreur | low | reject | Aucun effet sécurité ; mêmes patterns que les modules précédents. |
| BH-9 / BH-10 | blind-hunter | cookie de `/suivi` inutilisé, pas de transporteur ni de numéro de suivi | low | reject | Prévu par le spec (cookie sur les deux routes) ; transporteur = Épic 4. |
| EC-claim (viewport, anonymisation, secret) | edge-case | E2E multi-viewports, `anonymized_at`, `getHmacSecret` | false | reject | Les projets Playwright couvrent 1280/375/320 px ; garde `anonymized_at` reportée avec la 3.4 (spec) ; `getHmacSecret` n'est qu'une injection de test. |

## Design Notes

- Écarts assumés avec `epics.md` : le cookie couvre `Path=/suivi` (pas `/api/invoices`, endpoint inexistant puisque le reçu Stripe remplace la facture PDF) ; le formulaire de renvoi du lien sur `/suivi/[token]` est reporté (`deferred-work.md`) ; `anonymized_at` n'existe pas encore (Story 3.4) : la garde sera ajoutée avec l'anonymisation.
- Le jeton d'email est dérivé par HMAC (3.2) : le hash stocké suffit à la recherche, jamais le jeton brut.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/checkout-tracking.test.ts tests/unit/checkout-tracking-ui.test.tsx tests/unit/next-config.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build && pnpm exec playwright test tests/e2e/suivi.spec.ts --workers=2` -- expected: build OK, E2E verts sur 3 viewports.
