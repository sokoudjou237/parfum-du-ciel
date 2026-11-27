# Epic 1 Context: Vitrine PARFUM DU CIEL, Catalogue 2027, Promotions & Pages Éditoriales

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Poser le socle greenfield et le design system de **PARFUM DU CIEL** (*Ministère des Femmes*), puis livrer la vitrine publique avant paiement : bannières planifiées, 5 pages fixes, navigation mobile-first, catalogue 2027 avec recherche, fiches produits temps réel, panier dynamique et codes promo serveur.

## Stories

- Story 1.1: Initialisation de la boutique PARFUM DU CIEL, design system et enveloppe d'accueil
- Story 1.2: Vitrine éditoriale d'accueil, bannières planifiées et pages informatives fixes
- Story 1.3: Catalogue collections, recherche instantanée et fiche produit détaillée
- Story 1.4: Panier temps réel, promotions et validation serveur des codes promo

## Requirements & Constraints

- **Périmètre V1** : catalogue plat sans variantes ni personnalisation ; éditorial borné aux bannières planifiables (`bandeau-annonce`, `1–3` slides Hero, `2–4` cartes *Collections* `3:4`) et à `5` pages fixes (`/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`), sans *page builder*, Newsletter ni Blog.
- **Autorité serveur prix & TVA** : client transmet uniquement `productId`, `quantity` et `code` promo ; montants en centimes TTC (`_cents`), poids en grammes (`integer`), taux en `_bps` (zéro flottant). Franchise TVA par défaut (`art. 293 B du CGI`), basculable via `store_settings`. Campagnes appliquées avant `1` code promo max (non cumulable par défaut, plancher `0,00 €`, `Math.round`).
- **Stock temps réel** : calcul sans cache statique de `disponible_vente` (`stock_quantity` en `CLASSIC`, `GREATEST(0, preorder_quota - preorder_sold_count)` en `PREORDER`). Le panier ne réserve pas le stock (notice requise). Quatre états exclusifs : `En stock`, `Précommande` (fenêtre complète), `Temporairement indisponible`, `Épuisé`.
- **Sécurité & exploitation UE** : validation Zod aux frontières ; zéro HTML brut Markdown, zéro SVG uploadé, zéro traceur tiers ; rate-limit IP (`x-real-ip`, IPv6 `/64`) en table `UNLOGGED` sur `/contact` et promos ; `/api/health` opaque ; Docker calibré `4 Go` RAM (`staging` Basic Auth + `noindex`).

## Technical Decisions

- **Stack** : `pnpm` (React unique), Node `26.13.1`, Next.js `16.4.6` (`output: 'standalone'`, `src/proxy.ts`), React `19.3.1`, TypeScript `6.0.2` (`strict`, `"types": ["node"]`, sans `"baseUrl"`), Tailwind `4.3.5`, `shadcn/ui`, Zod `4.6.7`, PostgreSQL `18.7` (`/var/lib/postgresql`, migrations pré-boot), Drizzle `0.45.4` + `postgres 4.1.1` (`drizzle-orm/zod`, zéro `JSON.stringify` dans `sql`), `Vitest`, `Playwright`.
- **Monolithe modulaire acyclique** : UI/routes appellent uniquement `src/modules/[domaine]/index.ts` (`catalog`, `pricing-shipping`, `inventory`, `editorial`, `settings`) avec ports (`EmailSender`, `ObjectStorage`) injectés depuis `src/infra/` ; zéro import vers `src/infra/**` ou internals voisins.
- **Next.js, médias & cache** : `next.config.ts` active `serverExternalPackages` (`@react-pdf/renderer`, `@react-pdf/pdfkit` — smoke test Turbopack), `images.remotePatterns`, `nosniff`, `Referrer-Policy`, `CSP` Stripe/R2. Persistance via `r2_key` seul (`S3Client` `WHEN_REQUIRED`), routes DB/PDF en `runtime = 'nodejs'`. `force-dynamic` sur `disponible_vente`/`NOW()`, métadonnées via `CACHE_TAGS`.
- **Contrats** : enums `src/db/schema/enums.ts` (`product_sale_mode`) ; `products` avec `deleted_at` et index partiels uniques (`WHERE deleted_at IS NULL`) ; panier invité `[{ productId, quantity }, promoCode?]` ; Server Actions `{ ok: true, data } | { ok: false, code, message, field? }` ; `timestamptz` affichés `Europe/Paris`.

## UX & Interaction Patterns

- **Charte *Galerie Épure & Or Brossé + Rose poudré* (clair)** : fonds `#FFFFFF`/`#FAF9F7`, encres `#18181B`/`#52525B`, CTA `#7E5E16`/`#FFFFFF`, filets `#C5A049` seuls, rose `#FBF0F2`/`#6B3541`, bordures contrôles `#71717A` (vs `#E4E2DD`), états `#FAF3E1`/`#6E4F0E` (précommande), `#F1F0EE` (indisponible), `#B91C1C` (erreur). `Cormorant Garamond` `600` + `DM Sans` en `rem` (`>= 12px`, `tabular-nums`). Logo `data/logo.jpeg`.
- **Navigation & WCAG 2.2 AA** : cibles `>= 44×44 px`, `underline` liens inline, zéro CAPTCHA, conservation saisies sur erreur, `prefers-reduced-motion` coupant transitions (`180–220 ms`). Header collant `56 px` (recherche `Esc`, `320 px` + `Sheet`), barre basse `< 640 px` (`56 px`, `5` onglets), footer sombre `#18181B` `sm+` (repris dans `Menu` `Sheet`). `scroll-padding-top: 104px`, dégagement bas `72 px` mobile, toasts `bottom-20` mobile.
- **Ergonomie sobre** : vouvoiement sans fausse urgence ; `1` modale max ; pagination serveur (zéro scroll infini) ; `carte-produit` `2`/`4` col `3:4` à lien unique et CTA permanent (sans `disabled:opacity-50`) ; fiche à `2` encarts livraison ; `tiroir-panier` gérant le focus à la suppression.

## Cross-Story Dependencies

- **Interne** : 1.1 pose socle, tokens, navigation, `store_settings` et toasts pour 1.2–1.4 ; 1.3 (`catalog`, `inventory`) alimente 1.4 (`tiroir-panier`, `pricing-shipping`).
- **Vers Épic 2–5** : `CSP` Stripe et packaging PDF prêts en 1.1 ; `disponible_vente` (1.3) et panier (1.4) alimentent `stock_reservations` et `/commande` (Épic 2) ; `EmailSender`, `contact_requests` (`?objet=rgpd`) et liens `/suivi`/`/compte` servent Épic 3 ; bannières, catalogue R2, promos et `CACHE_TAGS` alimentent `/admin` (Épic 4) ; navigation et fiches réservent les ancres favoris/avis (Épic 5).
