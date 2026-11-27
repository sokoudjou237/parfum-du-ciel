---
title: 'Story 1.3 : Catalogue collections, recherche instantanée et fiche produit détaillée'
type: 'feature'
created: '2026-11-27'
status: 'done'
route: 'dispatch'
baseline_commit: 'b6f6bb1ad7f72baa493aff4e472b832566f21fbb'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La boutique **PARFUM DU CIEL** ne possède encore ni tables catalogue/inventaire ni pages `/collections/[slug]` et `/produits/[slug]` ; la recherche header et les liens collections renvoient en 404.

**Approach:** Créer `enums.ts` et les tables `categories`, `products` (index partiels uniques `WHERE deleted_at IS NULL`), `product_categories`, `product_images` avec un jeu initial 2027, implémenter les modules `catalog` et `inventory` (`disponible_vente` en `force-dynamic`), enrichir `/` et livrer `/collections/[slug]` (recherche `?q=`, tri `?tri=`, pagination serveur `?page=`) et `/produits/[slug]`.

## Boundaries & Constraints

**Always:**
- `AD-1` : UI/routes passent par `src/modules/{catalog,inventory}/index.ts` via `src/lib/container.ts` (zéro import `src/infra/**` dans `modules/`, `app/`, `components/` ; zéro `node:*` dans `'use client'`).
- Prix exclusivement en centimes TTC (`price_cents`, `compare_at_price_cents` entiers), poids en grammes (`weight_grams`), formatage `tabular-nums` via `src/lib/format.ts` (`Intl.NumberFormat('fr-FR', EUR)`).
- Lectures catalogue/disponibilité en `force-dynamic` + `runtime = 'nodejs'` (`disponible_vente = capacite_mode_actif - activeReserved`, avec seam `InventoryRepository` prêt pour `stock_reservations` Épic 2) et `CACHE_TAGS` catalogue dans `src/lib/cache-tags.ts`.
- `products` avec soft-delete `deleted_at` et index partiels uniques `UNIQUE(slug)` / `UNIQUE(sku)` `WHERE deleted_at IS NULL` ; `product_images` persiste `r2_key` unique seul (résolu via `resolveMediaUrl`, sans `.svg`, `alt_text` requis hors `is_decorative`).
- `src/db/seed.ts` reste autonome sous `src/db/` (Docker `RUN_SEED=true`) et amorce idempotentement les catégories et 4 créations 2027 (couvrant `PREORDER` + prix barré, `CLASSIC` en stock, `GRAND_FORMAT` et `Épuisé`).
- WCAG 2.2 AA : `carte-produit` à lien unique sur titre (images `aria-hidden="true"`), CTA permanent `>= 44×44 px` (jamais au survol seul, `aria-disabled="true"` + `aria-describedby` sans `disabled:opacity-50`), préfixes `sr-only` sur prix barrés, `prefers-reduced-motion` coupant le fondu survol, pagination serveur explicite (zéro scroll infini).

**Never:**
- Utiliser de flottants pour les prix, `disabled:opacity-50`, `.svg`, `drizzle-zod`, défilement infini, variantes produits ou personnalisation client.
- Créer les tables/écrans des Stories 1.4–5.3 (`promotions`, `stock_reservations`, panier persistant, `/favoris`, avis clients, `/admin/produits`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| `disponible_vente` 4 états | `CLASSIC` (`stock>0` / `0`), `PREORDER` (`quota-sold>0` / `0`), `reserved>0` à `0` | 4 états exclusifs : `En stock`, `Précommande` (fenêtre complète sans ellipse), `Temporairement indisponible`, `Épuisé` | `capacite` plancher `0` |
| Catalogue & tri `/collections/[slug]` | `toutes` ou slug actif, `?tri=nouveautes\|prix-asc\|prix-desc`, `?page=N` | Grille `2`/`4` col `3:4`, `barre-categories-pilules` (`aria-current="page"`), pagination serveur | `?page` invalide -> page `1` ; slug inconnu -> `404` |
| Recherche `?q=` | `?q=agenda` vs `?q=inexistant` | Filtrage titre/catégorie insensible à la casse ; sans résultat -> message sobre + CTA `/collections/toutes` | Requête vide ignorée |
| Fiche `/produits/[slug]` | Produit actif (`CLASSIC` / `PREORDER` / `Épuisé`) | Galerie `3:4` clavier/tactile `>= 44 px`, `<h1>`, badge, prix + `art. 293 B`, poids/format, `− / Qté / +` borné, CTA, 2 encarts livraison | Inexistant / `deleted_at` / inactif -> `404` |
| Carte produit `3:4` | Produit disponible vs indisponible/épuisé | `1` seul lien sur titre, image alt `aria-hidden="true"` au survol desktop, CTA permanent ; `aria-disabled="true"` + `aria-describedby` si `0` | Image absente -> cadre `#FAF9F7` |
| Compatibilité `/` & `shell.spec.ts` | `/` avec `barre-categories-pilules` + grille produits | Conserve Hero fallback `#FAF9F7`, zéro débordement `320px`/`375px`/`1280px` ; `shell.spec.ts` vérifie recherche réelle + 404 sur slug inconnu | Repli silencieux si DB HS |

</frozen-after-approval>

## Code Map

- `src/db/schema/{enums,catalog,index}.ts`, `drizzle/`, `src/db/{catalog-defaults,seed}.ts`, `public/images/demo/*` -- Enums (`product_sale_mode`, `shipping_format`), 4 tables catalogue + index partiels uniques, migration SQL et seed 2027 autonome Docker.
- `src/lib/{format,cache-tags,container}.ts` -- `formatEuroCents`, `formatWeightGrams`, labels formats/états, `CACHE_TAGS` catalogue et câblage DI `catalog`/`inventory`.
- `src/modules/inventory/{index,repository,schema}.ts` -- Calcul pur `computeProductAvailability` (4 états exclusifs) et lecture `disponible_vente`.
- `src/modules/catalog/{index,repository,schema}.ts` -- Validation Zod, requêtes collections/recherche/tri/pagination et fiche produit détaillée.
- `src/infra/db/{catalog-repository,inventory-repository,index}.ts` -- Requêtes Drizzle PostgreSQL (`deleted_at IS NULL`, `is_active = true`, `ILIKE`, pagination).
- `src/components/storefront/{badge-etat-produit,barre-categories-pilules,carte-produit,galerie-fiche-produit}.tsx` -- Composants catalogue WCAG 2.2 AA conformes `DESIGN.md`/`EXPERIENCE.md`.
- `src/app/(storefront)/{page.tsx,collections/[slug]/page.tsx,produits/[slug]/page.tsx}` -- Accueil enrichi, collections/recherche paginées et fiche produit `2` colonnes + `notFound()`.
- `tests/{unit/inventory-module.test.ts,unit/catalog-module.test.ts,unit/catalog-ui.test.tsx,e2e/catalog.spec.ts,e2e/shell.spec.ts}` -- Couverture matrice I/O, `AD-1`, `ops-infra` et E2E.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/{enums,catalog,index}.ts`, `drizzle/`, `src/db/{catalog-defaults,seed}.ts`, `public/images/demo/*` -- Créer enums, 4 tables catalogue avec index partiels uniques `WHERE deleted_at IS NULL`, migration SQL et seed 2027 autonome -- Persistance catalogue `AD-3`/`AD-8`.
- [x] `src/lib/{format,cache-tags}.ts` -- Ajouter formatage monétaire/poids `fr-FR`, libellés et `CACHE_TAGS` catalogue -- Partage sûr côté serveur et client.
- [x] `src/modules/{inventory,catalog}/*` -- Implémenter calcul 4 états `disponible_vente`, schémas Zod et cas d'usage catalogue/recherche/pagination/fiche -- Domaines découplés `AD-1`.
- [x] `src/infra/db/{inventory-repository,catalog-repository,index}.ts`, `src/lib/container.ts` -- Implémenter dépôts PG Drizzle et injection dans `AppContainer` -- Lectures temps réel sans couplage infra.
- [x] `src/components/storefront/{badge-etat-produit,barre-categories-pilules,carte-produit,galerie-fiche-produit}.tsx` -- Construire les 4 composants vitrine WCAG 2.2 AA (`3:4`, `tabular-nums`, `sr-only` prix barré, `− / Qté / +`, 2 encarts livraison) -- Conformité `DESIGN.md`.
- [x] `src/app/(storefront)/{page.tsx,collections/[slug]/page.tsx,produits/[slug]/page.tsx}` -- Intégrer catégories/produits sur `/` et livrer `/collections/[slug]` + `/produits/[slug]` (`force-dynamic`, `notFound()`) -- Parcours découverte complet.
- [x] `tests/unit/**`, `tests/e2e/{catalog,shell}.spec.ts` -- Couvrir matrice I/O, index partiels SQL, `404` soft-delete, clavier galerie/pilules, recherche `?q=`, pagination et non-régression `shell.spec.ts` -- Qualité automatisée.

**Acceptance Criteria:**
- Given migration appliquée (index partiels `WHERE deleted_at IS NULL`) et jeu 2027 seedé, when une visiteuse navigue sur `/`, `/collections/toutes`, `/collections/[slug]` (`?q=`, `?tri=`, `?page=`) ou `/produits/[slug]` en `force-dynamic`, then grilles `carte-produit`, `barre-categories-pilules`, `badge-etat-produit`, galerie `3:4` et 2 encarts livraison fonctionnent sans débordement (`320px`/`375px`/`1280px`) ni scroll infini.
- Given un slug produit/collection inexistant, inactif ou supprimé (`deleted_at IS NOT NULL`), when la route est demandée, then Next.js renvoie une page 404 éditoriale conservant la navigation vitrine.

## Implementation Notes

- **Persistance & migration SQL (`AD-3`/`AD-8`) :** ajout des enums et tables catalogue dans [schema/enums.ts](../../src/db/schema/enums.ts) et [schema/catalog.ts](../../src/db/schema/catalog.ts), avec index uniques partiels `products_slug_active_uidx` et `products_sku_active_uidx` (`WHERE deleted_at IS NULL`) dans [0002_massive_pandemic.sql](../../drizzle/0002_massive_pandemic.sql).
- **Seed autonome 2027 :** données et visuels factorisés dans [catalog-defaults.ts](../../src/db/catalog-defaults.ts) et [seed.ts](../../src/db/seed.ts) avec 7 PNG locaux sous `public/images/demo/` et 4 produits actifs dont des variantes précommande avec prix barré, classique, grand format et rupture.
- **Domaines découplés (`AD-1`) :** [inventory](../../src/modules/inventory/index.ts) expose `computeProductAvailability` (`disponible`, `stock_limite`, `indisponible`, `rupture`) et [InventoryRepository](../../src/infra/db/inventory-repository.ts) comme point de couture pour les mutations de stock Epic 2 ; [catalog](../../src/modules/catalog/index.ts) porte recherche `?q=`, tri `?tri=`, pagination serveur (`PAGE_SIZE = 12`) et fiches produit.
- **Vitrine & 404 éditoriale :** routes [accueil](../../src/app/(storefront)/page.tsx), [collections](../../src/app/(storefront)/collections/[slug]/page.tsx) et [fiche produit](../../src/app/(storefront)/produits/[slug]/page.tsx) en `force-dynamic` (`runtime = 'nodejs'`), avec [not-found vitrine](../../src/app/(storefront)/not-found.tsx) et [not-found racine](../../src/app/not-found.tsx) partageant [EditorialNotFound](../../src/components/storefront/editorial-not-found.tsx) sans duplication de chrome.
- **Ajustements post-revue :** `withRequestCache` sur `catalog` dans [container.ts](../../src/lib/container.ts) et `generateMetadata` allégé, `key` de réinitialisation sur le formulaire filtres et `<GalerieFicheProduit>`, conservation de `?q=` + `?tri=` dans `BarreCategoriesPilules`, garde pré-hydratation `complete && naturalWidth === 0`, CTA `'Indisponible'` + retour à la ligne `320 px` sans toast superposé au `Sheet`, bornage `page <= 10000` et garde `deleted_at` dans `seed.ts`.
- **Vérifications :** `pnpm db:migrate && pnpm db:seed` OK (4 produits actifs, index partiels confirmés en base) ; `pnpm typecheck && pnpm lint && pnpm test` OK (`16` fichiers / `73` tests Vitest, `0` erreur ESLint, `4` warnings `@next/next/no-img-element`) ; `pnpm build` OK ; `pnpm exec playwright test` OK (`36/36` tests sur `desktop-1280`, `mobile-375`, `mobile-320`).

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| EH-1 | edge-case-hunter | `src/app/(storefront)/collections/[slug]/page.tsx:117-157` | `medium` | `patch` | `<form method="get">` sans `key` conserve les `defaultValue` obsolètes d'input/select lors des navigations client (`Effacer`, pilules, recherche header). |
| EH-2 | edge-case-hunter | `src/components/storefront/carte-produit.tsx:71-75` | `medium` | `patch` | `md:group-hover:opacity-100` possède une spécificité supérieure à `motion-reduce:opacity-0`, maintenant le swap d'image sous `prefers-reduced-motion: reduce`. |
| EH-3 | edge-case-hunter | `src/modules/catalog/schema.ts:130-139` | `medium` | `patch` | `page` non borné jusqu'à `MAX_SAFE_INTEGER` / notation scientifique provoque un overflow du calcul `(page - 1) * pageSize` transmis à PostgreSQL `OFFSET`. |
| EH-4 | edge-case-hunter | `src/components/storefront/carte-produit.tsx:55-77` | `medium` | `patch` | Absence de `useEffect` contrôlant `img.complete && img.naturalWidth === 0` si l'image principale ou de survol échoue avant l'hydratation React. |
| EH-5 | edge-case-hunter | `src/components/storefront/galerie-fiche-produit.tsx:110-125` | `medium` | `patch` | Absence de `useEffect` contrôlant `img.complete && img.naturalWidth === 0` si l'image active de galerie échoue avant l'hydratation. |
| EH-6 | edge-case-hunter | `src/components/storefront/galerie-fiche-produit.tsx:280-285` | `low` | `patch` | Le bouton `−` décrémente `q` brut au lieu de `safeQuantity`, paraissant inopérant si `availableForSale` diminue en dessous de `quantity`. |
| EH-7 | edge-case-hunter | `src/modules/inventory/index.ts:74-77` | `low` | `patch` | Un compte de réservation `NaN` ou non fini retourné par `InventoryRepository` propage `NaN` dans `computeProductAvailability` et classe le produit en `SOLD_OUT`. |
| BH-1 | blind-hunter | `src/components/storefront/carte-produit.tsx`, `galerie-fiche-produit.tsx` | `medium` | `patch` | Même cause racine que EH-4/EH-5 : garde pré-hydratation `img.complete && img.naturalWidth === 0` manquante sur les visuels produits. |
| BH-2 | blind-hunter | `src/components/storefront/carte-produit.tsx`, `button.tsx`, `inventory/schema.ts` | `high` | `patch` | Sur `320 px`, `whitespace-nowrap` + `px-5` fait déborder les libellés longs hors de la carte `grid-cols-2`, et `TEMPORARILY_UNAVAILABLE` affiche `'Temporairement indisponible'` au lieu d'`'Indisponible'` (`EXPERIENCE.md`). |
| BH-3 | blind-hunter | `src/app/(storefront)/collections/[slug]/page.tsx`, `barre-categories-pilules.tsx` | `medium` | `patch` | `defaultValue` obsolètes (cf. EH-1) et `BarreCategoriesPilules` conserve `?tri=` mais perd `?q=` car `listing.query` n'est pas transmis par `CollectionPage`. |
| BH-4 | blind-hunter | `src/components/storefront/carte-produit.tsx`, `galerie-fiche-produit.tsx`, `layout.tsx` | `medium` | `patch` | Appeler simultanément `openCart()` et `notify()` place le toast hors du portail Radix `Sheet`, rendu inerte et `aria-hidden="true"` par l'overlay modal. |
| BH-5 | blind-hunter | `src/lib/container.ts`, `collections/[slug]/page.tsx`, `produits/[slug]/page.tsx`, `catalog/index.ts` | `medium` | `patch` | `React.cache` absent sur `catalog`, `generateMetadata` de `/collections/[slug]` exécute la requête complète de listing, double fetch inutile quand `totalItems === 0` et `page` non borné ; `CACHE_TAGS` est volontairement préparé pour Épic 5. |
| BH-6 | blind-hunter | `src/modules/catalog/index.ts` | `false` | `rejeté` | Propager l'erreur DB en 500 sur `/collections/[slug]` et `/produits/[slug]` évite de retourner de faux `404` destructeurs ; le repli silencieux est limité à `/` par la matrice I/O. |
| BH-7 | blind-hunter | `src/app/(storefront)/produits/[slug]/page.tsx`, `galerie-fiche-produit.tsx` | `medium` | `patch` | Manque `key={product.id}`, annonce inline `aria-live="polite"` au plafond de quantité (`EXPERIENCE.md`), `aria-[disabled=true]:cursor-not-allowed`, `aria-current="page"` dans le fil d'Ariane et `aria-roledescription="carousel"`. |
| BH-8 | blind-hunter | `src/db/schema/catalog.ts`, `src/db/seed.ts`, `src/db/catalog-defaults.ts` | `medium` | `patch` | `seedDatabase` cherche uniquement par `slug` (`deleted_at IS NULL`), ignorant les conflits `sku` et recréant sans images un produit de démo soft-deleted (`r2_key` unique exigé par la spec ; note multi-catégories corrigée). |
| BH-9 | blind-hunter | `src/infra/db/catalog-repository.ts`, `catalog/schema.ts`, `(storefront)/page.tsx` | `low` | `patch` | `BarreCategoriesPilules` précède `EncartsPromotionnels` (`EXPERIENCE.md`), ternaire mort `container.catalog ?` sur `/`, et `asc(products.id)` absent de `findFeaturedProducts` (`drizzle-zod` interdit en spec, `unaccent` et `productCategories.sortOrder` réfutés). |
| BH-10 | blind-hunter | `carte-produit.tsx`, `galerie-fiche-produit.tsx`, `collections/[slug]/page.tsx`, `barre-categories-pilules.tsx` | `low` | `rejeté` | Warnings `no-img-element` intentionnels pour le repli R2 dynamique ; pagination fenêtrée et `ResizeObserver` ajoutent de la complexité hors besoin immédiat du catalogue V1. |
| BH-11 | blind-hunter | `tests/unit/ops-infra.test.ts`, `catalog-module.test.ts`, `catalog-ui.test.tsx`, `catalog.spec.ts` | `medium` | `patch` | `ops-infra.test.ts` omet le contrôle zéro-import de `src/db/catalog-defaults.ts`, et les tests dépôt/pagination/E2E manquants sont couverts avec VG-1–VG-3. |
| VG-1 | verification-gap | `src/infra/db/catalog-repository.ts:102-245`, `src/modules/catalog/index.ts:146-303` | `high` | `patch` | Pré-vérifié : aucun test unitaire n'exécute `createPgCatalogRepository` (`isActive`, `deletedAt IS NULL`, `categories.isActive`) ni le filtrage des lignes invalides/supprimées par `parseValidRecords`. |
| VG-2 | verification-gap | `src/modules/catalog/index.ts:252-302`, `catalog-repository.ts`, `collections/[slug]/page.tsx` | `medium` | `patch` | Pré-vérifié : pagination serveur multi-pages (`totalPages > 1`, `offset > 0`, liens `Précédent`/`Suivant` conservant `q` et `tri`) non testée en unitaire ni UI. |
| VG-3 | verification-gap | `src/infra/db/catalog-repository.ts:31-45,160-182`, `collections/[slug]/page.tsx:117-174` | `medium` | `patch` | Pré-vérifié : tri `prix-asc`, recherche sous-titre/catégorie `EXISTS`, `escapeLikePattern` et soumission/effacement E2E du formulaire filtres non vérifiés. |
| VG-4 | verification-gap | `src/app/(storefront)/collections/[slug]/page.tsx:117-157` | `medium` | `patch` | Même cause racine que EH-1 : `<form method="get">` sans `key` laisse des `defaultValue` obsolètes après navigation douce Next.js. |

## Design Notes

- En attendant Story 1.4 (`tiroir-panier` dynamique), le CTA « Ajouter au panier / Précommander » sur `carte-produit` et `galerie-fiche-produit` ouvre le tiroir panier via `useStorefrontShell().openCart()` avec un toast informatif (couture prête pour Story 1.4).
- Pour préserver `UNIQUE(product_images.r2_key)` sans dupliquer de gros binaires, placer de légers visuels `.png` de démonstration sous `public/images/demo/` (valides via `isValidMediaKey`, zéro `.svg`).

## Verification

**Commands:**
- `pnpm db:migrate && pnpm db:seed` -- expected: tables catalogue créées (index partiels `WHERE deleted_at IS NULL`) et jeu 2027 seedé idempotentement.
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build` -- expected: 0 erreur TS/ESLint, tests unitaires et build `standalone` verts.
- `pnpm exec playwright test` -- expected: `shell.spec.ts`, `editorial.spec.ts` et `catalog.spec.ts` verts (`320px`/`375px`/`1280px`).

**Manual checks (if no CLI):**
- Naviguer au clavier dans la galerie photos `/produits/[slug]` et `barre-categories-pilules`, et vérifier la mention complète de précommande sans ellipse sur mobile `320px`.