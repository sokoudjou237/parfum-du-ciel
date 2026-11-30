---
title: 'Story 6.1 : Navigation à 9 rubriques configurable et page /boutique'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: 'ae860e04a32300f7fc1baff1d6c043e34fd96292'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le site ne connaît que des liens de boutique : l'en-tête, la barre mobile et le pied de page n'exposent pas les rubriques du ministère et l'accueil `/` est la grille de produits, alors que le site doit devenir celui du ministère avec la boutique comme une rubrique.

**Approach:** Piloter la navigation par une configuration de rubriques (libellé, adresse, visibilité), masquer les rubriques non prêtes, créer `/boutique` avec l'ancien contenu d'accueil de la boutique et rediriger le panier vide vers `/boutique`, sans changer les adresses transactionnelles.

## Boundaries & Constraints

**Always:**
- Configuration de rubriques dans un module pur sans I/O (`src/lib/site-navigation.ts`) : 9 entrées `{ key, label, href, visible }` — Accueil `/` (visible), À propos `/a-propos` (visible), Enseignements `/enseignements`, Devant le trône `/devant-le-trone`, Formations `/formations`, Actualités `/actualites` (masquées), Boutique `/boutique` (visible), Nous soutenir `/nous-soutenir` (masquée), Nous contacter `/contact` (visible). Une rubrique `visible: false` n'apparaît **nulle part** (en-tête, `Sheet` mobile, barre basse, pied de page) et n'a aucune page à créer ; l'exposé futur par l'admin (Story 7.5) remplacera la source sans changer les composants.
- `/boutique` (`force-dynamic`, `runtime = 'nodejs'`, métadonnées « Boutique — PARFUM DU CIEL ») reprend exactement le contenu actuel de `src/app/(storefront)/page.tsx` (hero, encarts, catégories, grille, bandeau de suivi) via un composant partagé ; `/` conserve **temporairement** ce même contenu jusqu'à la Story 6.2.
- `barre-navigation-vitrine` : liens horizontaux = rubriques visibles + loupe, favoris, compte, panier existants ; `Sheet` mobile = rubriques visibles, puis liens boutique (toutes les créations, collections), favoris, compte, suivi et liens légaux existants. `barre-navigation-mobile-basse` : 5 cibles inchangées, `Accueil` -> `/`, `Boutique` -> `/boutique` ; `aria-current="page"` sur `Boutique` pour `/boutique`, `/collections/*` et `/produits/*`. `pied-de-page` : colonne « Boutique » pointant vers `/boutique` et les collections, rubriques visibles du ministère, liens légaux inchangés.
- Redirection du panier vide du tunnel (`tunnel-checkout.tsx`) vers `/boutique` ; liens « retour à la boutique » du layout de commande vers `/boutique`. Cibles `>= 44×44 px`, aucun débordement à `320`/`375`/`1280 px`, `prefers-reduced-motion` respecté.

**Never:**
- Changer les adresses `/collections/*`, `/produits/*`, `/commande`, `/suivi`, `/compte`, `/connexion`, créer les pages des rubriques masquées, construire l'accueil du ministère (Story 6.2), stocker la configuration en base ou l'éditer en admin, supprimer les adresses existantes.
- Lien mort ou libellé « bientôt » dans la navigation.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Rubriques visibles | configuration par défaut | Accueil, À propos, Boutique, Nous contacter dans l'en-tête et le pied de page | N/A |
| Rubrique masquée | `visible: false` | Absente partout (en-tête, `Sheet`, pied de page) | N/A |
| Boutique | `/boutique` | Même contenu que l'ancien accueil, `Boutique` actif en barre mobile | N/A |
| Navigation boutique | `/collections/*`, `/produits/*` | `aria-current="page"` sur `Boutique` mobile | N/A |
| Panier vide | `/commande` sans panier | Redirection vers `/boutique` avec toast calme existant | N/A |
| Adresses transactionnelles | `/commande`, `/suivi`, `/compte`, `/produits/x` | Inchangées et accessibles | N/A |

</frozen-after-approval>

## Code Map

- `src/lib/site-navigation.ts` (nouveau) -- configuration et sélecteur `getVisibleSections()` ; aucune dépendance serveur.
- `src/components/storefront/{barre-navigation-vitrine,barre-navigation-mobile-basse,pied-de-page}.tsx` -- consommer la configuration ; constantes de liens à remplacer (`NAV_LINKS`, `MENU_*`, `FOOTER_*`).
- `src/app/(storefront)/{page.tsx,boutique/page.tsx}` + composant partagé `src/components/storefront/boutique-accueil.tsx` -- déplacer le contenu de `page.tsx` ; `/` l'importe temporairement.
- `src/components/checkout/tunnel-checkout.tsx` (l.~299), `src/app/(checkout)/layout.tsx` (l.~30) -- cibles `/boutique`.
- `tests/unit/{site-navigation.test.ts,storefront-shell.test.tsx,cart-ui.test.tsx}`, `tests/e2e/{shell,cart,catalog,editorial,checkout}.spec.ts` -- nouvelles assertions et E2E qui supposaient la boutique sur `/` (utiliser `/boutique`) ; l'attente `/collections/toutes` du panier vide devient `/boutique`.

## Tasks & Acceptance

**Execution:**
- [x] `src/lib/site-navigation.ts`, `tests/unit/site-navigation.test.ts` -- configuration des 9 rubriques et visibilité -- `FR31`.
- [x] `src/components/storefront/{barre-navigation-vitrine,barre-navigation-mobile-basse,pied-de-page}.tsx` -- navigation pilotée par la configuration, états actifs -- `UX-DR9`/`UX-DR10`.
- [x] `src/app/(storefront)/**`, `src/components/storefront/boutique-accueil.tsx`, `src/components/checkout/tunnel-checkout.tsx`, `src/app/(checkout)/layout.tsx` -- page `/boutique` et redirection du panier vide -- `FR32`.
- [x] `tests/unit/*`, `tests/e2e/*` -- adapter les suites existantes et couvrir la matrice sur `320`/`375`/`1280 px` -- `NFR10`.

**Acceptance Criteria:**
- Given la configuration par défaut, when une visiteuse ouvre le site sur mobile ou desktop, then seules Accueil, À propos, Boutique et Nous contacter sont proposées, `Boutique` mène à `/boutique` (ancien accueil) et aucune rubrique masquée n'apparaît.
- Given un panier vide, when la cliente ouvre `/commande`, then elle est redirigée vers `/boutique`, et tous les parcours d'achat, de suivi et de compte restent fonctionnels aux mêmes adresses.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| EC-1 / BH-5 / VG-note | edge-case, blind-hunter, verification-gap | en-tête desktop sans « Suivi commande » | medium | patch | Le suivi était accessible depuis l'en-tête avant ce changement ; sur desktop il ne reste que le pied de page : régression d'accès pour les clientes qui retrouvent leur commande ; rétablir le lien dans les utilitaires de l'en-tête (hors rubriques). |
| BH-1 / EC-7 | blind-hunter, edge-case | `return BoutiqueAccueil()` appelé comme fonction | low | patch | Correction directe : rendre `<BoutiqueAccueil />` (composant serveur asynchrone supporté), sans `async` inutile sur les pages. |
| BH-8 / EC-6 | blind-hunter, edge-case | `startsWith('/collections')` capte `/collections-x` | low | patch | Correction directe : `=== '/collections'` ou préfixe `/collections/`. |
| VG-1 | verification-gap | liste « Rubriques » du `Sheet` mobile non testée | medium | patch | Faire ignorer `visible` ou dupliquer une rubrique ne fait échouer aucun test (menu fermé dans le test unitaire) ; tester avec le menu ouvert. |
| VG-2 | verification-gap | colonne « Le ministère » du pied de page non testée | medium | patch | Supprimer la colonne ou le filtre laisse les tests verts (`/boutique` vient déjà d'une liste statique) ; asserter `/a-propos`, `/contact` et un seul `/boutique`. |
| BH-4 | blind-hunter | rien ne vérifie qu'une rubrique visible a une page | medium | patch | Passer `visible: true` sur une rubrique sans page produirait un lien mort ; ajouter un test qui vérifie, pour chaque rubrique visible, l'existence de la route. |
| BH-2 / EC-8 | blind-hunter, edge-case | `/` et `/boutique` identiques sans canonique | low | reject | Doublon volontairement temporaire jusqu'à la Story 6.2, site non encore indexé (pas de production). |
| BH-3 | blind-hunter | pas d'état actif dans l'en-tête desktop | low | reject | Hors périmètre du spec ; l'état actif mobile (barre basse) est couvert. |
| BH-5b / BH-10 | blind-hunter | libellés dupliqués (« Nous contacter » / « Contact & RGPD ») | low | reject | Le second est le lien légal RGPD conservé tel quel (« liens légaux inchangés »). |
| BH-6 / EC-4 / EC-5 | blind-hunter, edge-case | filtre `key !== 'boutique'`, colonne orpheline à `md` | low | reject | Comportement intentionnel et mise en page sans débordement (E2E de débordement vert) ; pas de conséquence fonctionnelle. |
| BH-7 / EC-10 / VG-note | blind-hunter, edge-case, verification-gap | liens restants vers `/collections/toutes` | low | reject | Intentionnels : ce sont des entrées du catalogue complet, adresse inchangée ; seule la sortie du panier vide devait changer. |
| EC-2 / EC-3 / EC-9 | edge-case | liste vide, débordement 640-768 px, erreur de requête | low | reject | Configuration par défaut jamais vide ; 4 liens courts ; comportement hérité de l'ancien accueil. |
| EC-11 / EC-12 | edge-case | tests : `cart-ui` inchangé, nettoyage de boucle | false | reject | Le lien du tiroir vers `/collections/toutes` est inchangé et toujours valide ; le test de boucle démonte à chaque tour. |
| BH-9 / BH-11 | blind-hunter | couverture E2E de `/`, configuration synchrone côté client | low | reject | `/` est temporaire (Story 6.2) ; passer la configuration par props relève de la Story 7.5. |

## Design Notes

- La visibilité est une simple donnée : en passant la source en base ou en admin (Story 7.5), seules les valeurs `visible` changent ; les composants n'ont pas à être modifiés.
- `/` duplique temporairement `/boutique` pour ne casser aucun test d'achat ; la Story 6.2 remplace `/` par l'accueil du ministère.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/site-navigation.test.ts tests/unit/storefront-shell.test.tsx tests/unit/cart-ui.test.tsx tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build && pnpm exec playwright test tests/e2e/shell.spec.ts tests/e2e/cart.spec.ts tests/e2e/catalog.spec.ts tests/e2e/editorial.spec.ts --workers=2` -- expected: build OK, E2E verts sur 3 viewports (les E2E checkout et reprise passent sauf l'échec connu `enforces CGV guard`).
