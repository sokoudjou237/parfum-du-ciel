---
title: 'Story 1.1 : Socle applicatif PARFUM DU CIEL, design system et enveloppe vitrine'
type: 'feature'
created: '2026-11-27'
status: 'done'
route: 'dispatch'
baseline_commit: 'NO_VCS'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le dépôt `chlorophyll` (**PARFUM DU CIEL**) ne dispose encore d'aucun socle applicatif Next.js/PostgreSQL, design system ni enveloppe vitrine.

**Approach:** Initialiser Next.js `16.4.6` (`standalone`, `src/proxy.ts`), TypeScript `6.0.2`, Tailwind `4.3.5` + `shadcn/ui`, PostgreSQL/Drizzle `0.45.4` (`store_settings`), les frontières `AD-1`, le smoke PDF `@react-pdf/renderer`, `/api/health` et l'enveloppe vitrine WCAG 2.2 AA (l'infra Docker/Coolify étant reportée).

## Boundaries & Constraints

**Always:**
- Épingler les versions d'`epic-1-context.md` (`next 16.4.6`, `react`/`react-dom 19.3.1` uniques via `pnpm`, `typescript 6.0.2` `"types": ["node"]` sans `"baseUrl"`, `tailwindcss 4.3.5`, `zod 4.6.7`, `drizzle-orm 0.45.4` + `drizzle-orm/zod`, `drizzle-kit 0.31.11`, `postgres 4.1.1`, `lucide-react 1.81.0`, `@react-pdf/renderer 4.9.0`, `vitest 5.1.2`, `@playwright/test 1.65.1`).
- Cible `.nvmrc` `26.13.1 LTS` + PostgreSQL `18.7` ; validation locale hors sandbox autorisée (`pnpm`, installation paquets et PG local).
- Respecter `AD-1` : routes/UI appellent `src/modules/*/index.ts` via `src/lib/container.ts` ; zéro import `src/infra/**` depuis `src/modules/**`.
- Configurer `next.config.ts` (`standalone`, `serverExternalPackages` PDF, `images.remotePatterns` `R2_PUBLIC_BASE_URL`, `nosniff`, `Referrer-Policy`, `CSP` Stripe/R2) et `runtime = 'nodejs'` sur routes DB/PDF.
- Décisions validées : `/` affiche le repli éditorial `DESIGN.md` (`#FAF9F7`, CTA `#7E5E16` `rounded-full` vers `/collections/toutes`, lien `/suivi`) sans fausses données ; liens futurs (1.2–5.1) pointent vers les URLs cibles avec `not-found.tsx` éditorial et `tiroir-panier` vide interactif ; seed `store_settings` (`id = 1`, `contact@parfumduciel.fr`, retrait Toulouse générique, `art. 293 B du CGI`, `TTL = 10 min`, `siret = null`) sans lien Instagram tant que l'URL manque.

**Never:**
- Utiliser `middleware.ts`, `drizzle-zod`, `JSON.stringify` manuel dans `sql` ou `disabled:opacity-50`.
- Créer les tables/écrans des Stories 1.2–5.3 ou les scripts Docker/Coolify/GHCR/backup différés.
- Fuiter des traces SQL/versions dans `/api/health` (`503`) ou ajouter traceurs tiers, comptes à rebours ou modales `> 1` niveau.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Healthcheck OK | `GET /api/health`, PG actif (`SELECT 1`) | `200` `{ "status": "ok" }`, `Cache-Control: no-store` | N/A |
| Healthcheck HS | `GET /api/health`, PG coupé/timeout | `503` `{ "status": "degraded" }`, zéro trace SQL | Log serveur sans PII |
| Recherche header | Loupe -> `agenda` + `Entrée` ou `Esc` | `aria-expanded` ; `Entrée` -> `/collections/toutes?q=agenda` ; `Esc` ferme et rend focus | Vide : reste ouvert |
| Barre basse mobile | `< 640 px` sur `/` vs `/commande`/`/admin` | Visible (`56 px`, `5` onglets, `pb-[72px]`) sur `/` ; absente sur `/commande`/`/admin/*` | N/A |
| Proxy `/admin`/staging | `/admin/*` sans session ou `APP_ENV=staging` | `/admin` -> `/admin/connexion` ; staging ajoute `X-Robots-Tag: noindex, nofollow` | Fallback sûr |

</frozen-after-approval>

## Code Map

- `data/logo.jpeg` -- Emblème `1254×1254` à exposer sous `public/images/logo.jpeg`.
- `package.json`, `.nvmrc`, `tsconfig.json`, `components.json`, `.env.example` -- Config `pnpm`/TS `6.0.2`/`shadcn`.
- `next.config.ts`, `src/lib/empty-module.ts`, `src/proxy.ts` -- `standalone`, PDF externals + `canvas` alias, `CSP`, proxy.
- `src/db/schema/{store-settings,index}.ts`, `src/infra/db/index.ts`, `drizzle.config.ts`, `drizzle/` -- `store_settings` (`id = 1`), `postgres 4.1.1`, migration.
- `src/ports/*.ts`, `src/infra/pdf/react-pdf-renderer.ts`, `src/modules/{settings,*/*}`, `src/lib/container.ts` -- Frontières `AD-1` et smoke PDF.
- `src/app/{globals.css,layout.tsx,not-found.tsx,(storefront)/{layout,page}.tsx,api/health/route.ts}` -- Design system, coque `/` et `/api/health`.
- `src/components/{ui/*,storefront/{barre-navigation-vitrine,barre-navigation-mobile-basse,pied-de-page,notification-toast,tiroir-panier-vide}.tsx}` -- Primitives et vitrine WCAG 2.2 AA.
- `vitest.config.ts`, `playwright.config.ts`, `tests/{unit/*,e2e/shell.spec.ts}` -- Tests unitaires et E2E.

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `tsconfig.json`, `.nvmrc`, `components.json`, `.env.example` -- Initialiser Next.js `16.4.6` / React `19.3.1` / TS `6.0.2` / Tailwind `4.3.5` / `shadcn 4.23.0` / `pnpm` -- Socle épinglé, React unique.
- [x] `next.config.ts`, `src/lib/empty-module.ts`, `src/proxy.ts` -- Configurer `standalone`, `serverExternalPackages` PDF, `remotePatterns` R2, `CSP` Stripe/R2 et proxy `/admin` + staging -- Sécurité et Turbopack.
- [x] `src/db/schema/*`, `src/infra/db/index.ts`, `drizzle.config.ts`, `drizzle/` -- Créer `store_settings` (`id = 1`), pool `postgres 4.1.1`, migration et seed idempotent -- Persistance PG initiale.
- [x] `src/ports/*`, `src/modules/*`, `src/infra/pdf/react-pdf-renderer.ts`, `src/lib/container.ts` -- Poser les 4 ports, le module `settings` et l'adaptateur PDF Node.js -- Découplage `AD-1` et bundle PDF.
- [x] `src/app/api/health/route.ts` -- Exposer `GET /api/health` (`runtime = 'nodejs'`) testant PG sans fuite SQL -- Sonde `200`/`503`.
- [x] `public/images/logo.jpeg`, `src/app/**`, `src/components/**` -- Implémenter `@theme`, `next/font/google`, `barre-navigation-vitrine`, `barre-navigation-mobile-basse`, `pied-de-page`, `notification-toast`, `tiroir-panier` vide et `/` -- Conformité `DESIGN.md` & WCAG 2.2 AA.
- [x] `vitest.config.ts`, `playwright.config.ts`, `tests/**` -- Couvrir matrice I/O, `AD-1`, build PDF et navigation `320px`/`375px`/`1280px` -- Non-régression automatisée.

**Acceptance Criteria:**
- Given `store_settings` migré, when l'app démarre en `standalone` et sert `/` et `/api/health`, then `/` respecte *Galerie Épure & Or Brossé + Rose poudré* (`Cormorant Garamond` + `DM Sans`, cibles `>= 44×44 px`, `prefers-reduced-motion`) et `/api/health` renvoie `200 { status: 'ok' }`.
- Given `@react-pdf/renderer` importé dans `src/infra/pdf/`, when `next build` s'exécute sous Turbopack, then le build aboutit sans erreur `canvas` ni duplication `React`.

## Implementation Notes

- `drizzle-orm@0.45.4` n'exporte pas le sous-chemin `./zod` (introduit en Drizzle 1.0 beta/rc) tout en interdisant `drizzle-zod` : [src/modules/settings/schema.ts](../../src/modules/settings/schema.ts) utilise donc `zod` `4.6.7` directement avec vérification statique `satisfies z.ZodType<StoreSettingsRow>`.
- `engines.node` autorise `>=24.0.0` dans [package.json](../../package.json) pour compatibilité avec le poste local (`Node v24.20.0`), tout en conservant `.nvmrc` à `26.13.1`.
- Seul le module actif `settings` a été créé sous `src/modules/` (les autres domaines seront créés dans leurs stories respectives sans dossiers vides prématurés).
- Durcissement post-diff : gestion directe des rejets tardifs dans `pingDatabase` ([src/infra/db/index.ts](../../src/infra/db/index.ts)) et réutilisation de `resolveProxyDecision` dans le bloc `catch` de [src/proxy.ts](../../src/proxy.ts), couverts par [tests/unit/db-health.test.ts](../../tests/unit/db-health.test.ts) et [tests/unit/proxy.test.ts](../../tests/unit/proxy.test.ts).
- Complément d'exploitation `AD-10` soldé en clôture de Story 1.1 : [Dockerfile](../../Dockerfile), [.dockerignore](../../.dockerignore), [scripts/docker-entrypoint.sh](../../scripts/docker-entrypoint.sh), [compose.yaml](../../compose.yaml), [.github/workflows/ci-build-ghcr.yml](../../.github/workflows/ci-build-ghcr.yml), [scripts/ops/setup-vps-swap.sh](../../scripts/ops/setup-vps-swap.sh) et [scripts/ops/backup-postgres-r2.sh](../../scripts/ops/backup-postgres-r2.sh) livrés et vérifiés ([tests/unit/ops-infra.test.ts](../../tests/unit/ops-infra.test.ts)).

## Spec Change Log

## Review Triage Log

| ID | Couche | Verdict | Preuve / Décision |
|---|---|---|---|
| BH-1 | blind-hunter | `false` | `.gitignore`, `.nvmrc` et `.env.example` existent bien avec leur point initial (`ls -la` vérifié) ; l'omission venait uniquement de `lstrip('./')` lors de la génération du diff. |
| BH-2 | blind-hunter | `low` | `public/images/logo.jpeg` (`214 924` octets) existe sur disque (exclu car binaire), mais le script `build` de `package.json` copie `public` et `.next/static` sans garde `fs.existsSync` (`patch`). |
| BH-3 | blind-hunter | `medium` | Vérifié dans `.next/static/chunks/*.css` : `@theme inline` émet `--font-serif: var(--font-serif)` et `--font-sans: var(--font-sans)` en doublon avec `layout.tsx`, réduisant le fallback CSS (`patch`). |
| BH-4 | blind-hunter | `high` | `src/modules/settings/schema.ts` accepte tout `z.url()` (dont `javascript:`/`data:`) injecté dans `<a href>` et ne borne pas `vatRateBps`/`reservationTtlMinutes` (`patch`). |
| BH-5 | blind-hunter | `medium` | `src/modules/settings/index.ts` bascule silencieusement sur `DEFAULT_STORE_SETTINGS` sans `console.warn` quand `storeSettingsSchema.safeParse` échoue (`patch`). |
| BH-6 | blind-hunter | `low` | `(storefront)/layout.tsx` et `(storefront)/page.tsx` appellent tous deux `getStoreSettings()` sans déduplication `React.cache` par requête (`patch`). |
| BH-7 | blind-hunter | `low` | Rejeté : `serverExternalPackages` exclut `@react-pdf/renderer` du bundle client et l'import statique dans `getContainer()` valide justement le smoke build Turbopack imposé par le critère d'acceptation. |
| BH-8 | blind-hunter | `medium` | `src/infra/db/index.ts` écrase `state.pgClient` sans appeler `.end()` si `DATABASE_URL` change et utilise `connect_timeout: 3` (> `pingDatabase(2500)`) (`patch`). |
| BH-9 | blind-hunter | `medium` | `src/db/seed.ts` et `drizzle.config.ts` ne chargent pas `.env` quand `DATABASE_URL` n'est pas exporté dans le shell, et `seed.ts` ne `.trim()` pas l'URL (`patch`). |
| BH-10 | blind-hunter | `medium` | `src/proxy.ts` construit la redirection avec `request.url` au lieu de `request.nextUrl.clone()`, risquant de fuiter l'hôte interne derrière Traefik (`patch`). |
| BH-11 | blind-hunter | `false` | Retirer `'unsafe-inline'` de la CSP statique dans `next.config.ts` sans nonce par requête casserait l'hydratation Next.js 16 ; HSTS relève du reverse proxy TLS Traefik/Coolify. |
| BH-12 | blind-hunter | `medium` | `src/app/not-found.tsx` est hors `(storefront)/layout.tsx` et masque en-tête, barre mobile, panier et pied de page sur les liens futurs `/collections/*` ou `/suivi` (`patch`). |
| BH-13 | blind-hunter | `medium` | `pied-de-page` `sm+` est conforme à `DESIGN.md` (repris dans `Menu` `Sheet`), mais `inline-flex min-h-[44px]` dans `<p>` gonfle la ligne et les boutons `Menu`/`Panier` manquent d'`aria-controls` (`patch`). |
| BH-14 | blind-hunter | `medium` | `ToastCard` dans `notification-toast.tsx` réactive le minuteur via `onBlurCapture` sans vérifier `relatedTarget` et mélange survol/focus sur un seul état `paused` (`patch`). |
| BH-15 | blind-hunter | `low` | Rejeté : le titre interne `'PARFUM DU CIEL'` dans l'adaptateur smoke PDF n'impacte aucune surface utilisateur et modifier le port ajouterait un paramètre inutile. |
| BH-16 | blind-hunter | `low` | `tests/unit/ad1-boundaries.test.ts` ne détecte que les imports statiques ; ajout simple de `import()`/`require()` et des imports relatifs internes (`patch`). |
| ECH-1 | edge-case-hunter | `high` | Même cause racine que BH-4 : `instagramUrl` accepte `javascript:`/`data:` via `z.url()` (`patch`). |
| ECH-2 | edge-case-hunter | `medium` | Même cause racine que BH-14 : un unique drapeau `paused` laisse `onMouseLeave` relancer le timer alors que le focus clavier reste dans le toast (`patch`). |
| ECH-3 | edge-case-hunter | `medium` | Le bloc `catch` de `src/proxy.ts` lit `request.nextUrl` et `request.url` sans protection si un getter lève une exception (`patch`). |
| ECH-4 | edge-case-hunter | `medium` | Même cause racine que BH-8 : fuite de pool `state.pgClient` lors d'un changement de `DATABASE_URL` (`patch`). |
| ECH-5 | edge-case-hunter | `medium` | Même cause racine que BH-5 : retour silencieux aux valeurs par défaut si la ligne `store_settings` échoue au schéma Zod (`patch`). |
| ECH-6 | edge-case-hunter | `low` | `playwright.config.ts` convertit `PLAYWRIGHT_PORT=""` en `PORT=0` ou `NaN` (`patch`). |
| ECH-7 | edge-case-hunter | `low` | Même cause racine que BH-2 : `fs.cpSync` sans `fs.existsSync` dans `package.json` (`patch`). |
| ECH-8 | edge-case-hunter | `low` | Même cause racine que BH-9 : `DATABASE_URL` composé d'espaces passe le test truthy dans `src/db/seed.ts` (`patch`). |
| VG-1 | verification-gap | `medium` | Pré-vérifié : `settings-module.test.ts` et `shell.spec.ts` n'utilisent que des valeurs identiques aux défauts ; manque test avec valeurs non par défaut, `findSingleton` et `instagramUrl` non nul (`patch`). |
| VG-2 | verification-gap | `medium` | Pré-vérifié : `storefront-shell.test.tsx` ne monte jamais `NotificationToastProvider`/`ToastCard` avec faux timers, rôles ARIA et pause hover/focus (`patch`). |
| VG-3 | verification-gap | `medium` | Pré-vérifié : `proxy.test.ts` ne teste ni `__Secure-better-auth.session_token` ni les cookies vides/espaces (`patch`). |
| VG-4 | verification-gap | `medium` | Pré-vérifié : `shell.spec.ts` ne clique jamais sur le bouton `Panier` de la barre basse mobile ni sur `Ouvrir le menu` de l'en-tête mobile (`patch`). |

## Design Notes

- `src/app/globals.css` mappe `:root` et `@theme inline` sur `DESIGN.md` (`#FFFFFF`, `#FAF9F7`, `#18181B`, `#52525B`, `#7E5E16`, `#FBF0F2`/`#6B3541`, `#E4E2DD`, `#71717A`, `#B91C1C`), avec `scroll-padding-top: 104px`, `padding-bottom: calc(72px + env(safe-area-inset-bottom))` mobile et coupure `prefers-reduced-motion`.
- `next/font/google` auto-héberge `Cormorant_Garamond` (`600`) et `DM_Sans` (`400/600/700`) pour garder `font-src 'self'`.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: zéro erreur TS/ESLint et tests unitaires verts.
- `pnpm build` -- expected: build Next.js 16 `standalone` vert avec Turbopack + PDF.
- `pnpm exec playwright test` -- expected: E2E mobile (`320px`/`375px`) & desktop (`1280px`) verts.

**Manual checks (if no CLI):**
- Inspecter le focus au-dessus de la barre basse mobile, les contrastes et la réponse `503` sans fuite PG coupée.
