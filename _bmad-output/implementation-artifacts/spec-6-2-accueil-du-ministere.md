---
title: 'Story 6.2 : Accueil du ministère'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'ce25da47311008ea4a72523923404ae946aa163d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La page d'accueil `/` reprend encore la vitrine de la boutique (hero produits, grille, bandeau de suivi) alors que le site est celui d'un ministère : une visiteuse ne découvre ni sa mission, ni ses activités avant la boutique.

**Approach:** Remplacer `/` par un accueil du ministère à base de bannières existantes avec un hero de repli aux couleurs du ministère, une citation (Psaumes 68:11), un aperçu des activités (conférences, retraites), un accès à la boutique et un lien sortant optionnel vers la chaîne YouTube.

## Boundaries & Constraints

**Always:**
- Server component `/` (`force-dynamic`, `runtime = 'nodejs'`, métadonnées « PARFUM DU CIEL — Ministère de femmes ouvert aux hommes » avec description) qui n'importe plus `BoutiqueAccueil` ; `/boutique` reste inchangé.
- Hero : les `heroSlides` du module éditorial existant (`container.editorial.getHomeShowcase()`) via `BanniereHero` ; sans bannière active, un hero de repli **ministère** (nom, sous-titre `Ministère des Femmes`, phrase de mission « un ministère de femmes ouvert aux hommes, pour soutenir les personnes brisées, en quête de reconstruction, et lever des acteurs de réveil pour enflammer le monde », liens `À propos` (`/a-propos`) et `Visiter la boutique` (`/boutique`)). Le repli de `/boutique` ne change pas (prop de variante ou composant dédié).
- Sections après le hero : (1) citation « Le Seigneur dit une parole, et les messagères de bonnes nouvelles sont une grande armée » avec `Psaumes 68:11` (`<blockquote>`, serif) ; (2) aperçu des activités « Conférences », « Retraites des femmes », « Retraites des chantres » : cartes texte avec visuel de remplacement CSS (doré / rose poudré), **sans lien** tant que les rubriques sont masquées ; (3) appel vers la boutique (`/boutique`) ; (4) lien sortant vers la chaîne YouTube **uniquement si** `NEXT_PUBLIC_YOUTUBE_URL` est défini en `https:` (`target="_blank"`, `rel="noopener noreferrer"`), sinon rien. Aucun `<iframe>`, script, pixel ni cookie tiers.
- Contenus de la page centralisés dans un module sans I/O (`src/lib/ministry-content.ts` : citation, mission, activités) pour être déplacés plus tard en admin (Story 7.5). Textes en français, palette doré `#C5A049` / blanc / rose poudré, liens soulignés, cibles `>= 44×44 px`, `prefers-reduced-motion` respecté, aucun débordement à `320`/`375`/`1280 px`, un seul `<h1>`.
- `NEXT_PUBLIC_YOUTUBE_URL` documenté dans `.env.example`. `AD-1` respecté.

**Never:**
- Embed YouTube, composant de lecteur, images binaires ajoutées au dépôt, pages des rubriques masquées, modification du schéma ou de l'admin, changement des adresses ou du comportement de `/boutique`.
- Liens morts ou « bientôt ».

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Sans bannière | aucune bannière `HERO` active | Hero de repli du ministère, citation, aperçu, appel boutique | N/A |
| Avec bannières | 1 à 3 slides `HERO` actives | Slides affichées par `BanniereHero`, sections suivantes inchangées | N/A |
| Chaîne YouTube | `NEXT_PUBLIC_YOUTUBE_URL` en `https:` | Lien sortant `noopener noreferrer`, aucun embed | N/A |
| Sans YouTube | variable absente ou non `https:` | Aucun lien ni espace vide | URL invalide ignorée |
| Boutique | `/boutique` | Contenu inchangé (hero repli boutique, grille, bandeau) | N/A |
| Échec du showcase | `getHomeShowcase` retombe sur vide | Repli ministère affiché, pas d'erreur | N/A |
| Mobile | `320 px` | Aucun débordement horizontal, un seul `<h1>` | N/A |

</frozen-after-approval>

## Code Map

- `src/app/(storefront)/page.tsx` -- remplacer par l'accueil du ministère (aujourd'hui rend `BoutiqueAccueil`) ; conserver `export const dynamic`/`runtime`.
- `src/components/storefront/accueil-ministere.tsx` (nouveau) et `src/lib/ministry-content.ts` (nouveau) -- sections et contenus ; réutiliser `BanniereHero` (`src/components/storefront/banniere-hero.tsx`, repli `EditorialFallbackHero` à rendre paramétrable sans changer `/boutique`).
- `src/components/storefront/boutique-accueil.tsx`, `src/app/(storefront)/boutique/page.tsx` -- ne pas modifier le contenu.
- `.env.example` -- `NEXT_PUBLIC_YOUTUBE_URL` ; `src/lib/media-url.ts` (`isExternalHttpHref`) pour valider l'URL.
- `tests/unit/{accueil-ministere.test.tsx,editorial-ui.test.tsx,storefront-shell.test.tsx}`, `tests/e2e/{shell,editorial}.spec.ts` -- tests de la matrice ; adapter les assertions qui supposaient la grille de produits sur `/`.

## Tasks & Acceptance

**Execution:**
- [x] `src/lib/ministry-content.ts`, `src/components/storefront/accueil-ministere.tsx`, `src/app/(storefront)/page.tsx` -- accueil et contenus -- `FR32`.
- [x] `src/components/storefront/banniere-hero.tsx` -- repli du hero paramétrable (ministère vs boutique) sans régression sur `/boutique` -- `UX-DR2`.
- [x] `.env.example` -- `NEXT_PUBLIC_YOUTUBE_URL` -- configuration.
- [x] `tests/unit/*`, `tests/e2e/*` -- matrice, un seul `<h1>`, aucun tiers, `320`/`375`/`1280 px` -- `NFR6`/`NFR10`.

**Acceptance Criteria:**
- Given aucune bannière, when une visiteuse ouvre `/`, then elle voit le hero du ministère, la citation de Psaumes 68:11, l'aperçu des activités et l'accès à la boutique, sans lien mort ni ressource tierce.
- Given `NEXT_PUBLIC_YOUTUBE_URL` défini, when elle clique le lien YouTube, then il s'ouvre dans un nouvel onglet sans embed ; et `/boutique` reste identique à la Story 6.1.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-3 / EC-1 | blind-hunter, edge-case | `resolveYoutubeUrl` accepte tout hôte `https` et des identifiants dans l'URL | medium | patch | Un lien présenté comme « YouTube » pourrait pointer vers un autre hôte ou contenir `user:pass@` ; limiter à `youtube.com` / `www.youtube.com` / `youtu.be` et rejeter `username`/`password`. |
| BH-2 | blind-hunter | `NEXT_PUBLIC_YOUTUBE_URL` lue dans un composant serveur | medium | patch | Next remplace statiquement `process.env.NEXT_PUBLIC_*` à la compilation, y compris côté serveur : modifier la variable sur un serveur déployé n'aurait aucun effet sans reconstruire ; lire par clé dynamique et le documenter dans `.env.example`. |
| VG-1 | verification-gap | titre et description de `/` non testés | medium | patch | Supprimer `absolute` ou l'export `metadata` ne fait échouer aucun test ; asserter `<title>` et la méta description dans l'E2E de `/`. |
| BH-1 / EC-3 | blind-hunter, edge-case | `/` échoue en 500 si la base échoue | low | reject | `getHomeShowcase` capte déjà ses erreurs ; si `getStoreSettings` lève, la base est indisponible et tout le site l'est. |
| EC-2 | edge-case | `storeName` vide donne un `<h1>` vide | low | reject | Colonne `NOT NULL` avec valeur par défaut `PARFUM DU CIEL`. |
| EC-4 | edge-case | mission non affichée quand des bannières existent | low | reject | Conforme au spec : la mission n'est exigée que dans le hero de repli ; les bannières portent leur propre texte. |
| BH-4 / BH-5 / BH-6 / BH-7 | blind-hunter | cartes d'activités sans lien, libellés, SEO étendu, hauteur du hero | low | reject | Choix du spec (aucun lien tant que les rubriques sont masquées) ou amélioration sans effet défectueux. |
| BH-8 / EC-5 | blind-hunter, edge-case | E2E à un seul viewport, états YouTube et bannière non couverts en E2E | low | reject | Les états sont couverts en unitaire ; le débordement est contrôlé par la boucle des trois projets Playwright. |
| BH-9 / EC-claim | blind-hunter, edge-case | test existant sur `/`, lien `/a-propos`, point d'entrée du suivi | false | reject | Aucun test ne supposait la grille sur `/` ; `/a-propos` existe ; le suivi reste dans l'en-tête, la barre mobile et le pied de page. |
| BH-10 | blind-hunter | ordre des imports, `cite` sur la citation | low | reject | Lint à zéro erreur ; détail éditorial. |

## Design Notes

- Les visuels réels (foules, estrade, conférences, orpheline) seront fournis par le client et publiés via les bannières `HERO` (administration, Épic 4) ; les cartes d'activités utilisent des visuels de remplacement CSS pour ne rien embarquer au dépôt.
- Les contenus statiques vivent dans `ministry-content.ts` pour qu'un éditeur admin (Story 7.5) puisse les remplacer sans toucher aux composants.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/accueil-ministere.test.tsx tests/unit/editorial-ui.test.tsx tests/unit/storefront-shell.test.tsx tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build && pnpm exec playwright test tests/e2e/shell.spec.ts tests/e2e/editorial.spec.ts tests/e2e/catalog.spec.ts tests/e2e/cart.spec.ts --workers=2` -- expected: build OK, E2E verts sur 3 viewports.
