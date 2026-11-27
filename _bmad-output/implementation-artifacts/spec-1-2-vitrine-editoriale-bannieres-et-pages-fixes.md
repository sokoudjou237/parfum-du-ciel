---
title: "Story 1.2 : Vitrine éditoriale d'accueil, bannières planifiées et pages informatives fixes"
type: 'feature'
created: '2026-11-27'
status: 'done'
route: 'dispatch'
baseline_commit: 'f8bee54eaa5eb45e6d9f3ba31e100e097812e205'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'accueil **PARFUM DU CIEL** n'affiche qu'un repli statique sans bannières planifiables ni cartes Collections, et les 5 pages fixes (`/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`) ainsi que `/contact` protégé par rate-limit manquent.

**Approach:** Créer `editorial_banners`, `editorial_pages`, `contact_requests` et `rate_limits` (`UNLOGGED TABLE`) avec seed idempotent des 5 pages fixes, exposer `src/modules/editorial/` (Markdown strict sans HTML, `EmailSender` Resend), animer `/` en `force-dynamic` et livrer les 5 routes publiques.

## Boundaries & Constraints

**Always:**
- `AD-1` : UI/routes appellent uniquement `src/modules/editorial/index.ts` via `src/lib/container.ts` (zéro import `src/infra/**` dans `modules/`, `app/`, `components/`).
- `force-dynamic` + `runtime = 'nodejs'` sur lectures `NOW()`, `CACHE_TAGS` prêt pour l'admin (Épic 4).
- Persister `r2_key_desktop`/`r2_key_mobile` seuls (`AD-8`) dérivés via `R2_PUBLIC_BASE_URL` (ou `/images/...` sans `..`/`.svg`) ; `alt_text` requis hors `is_decorative`.
- Markdown strict sans `dangerouslySetInnerHTML` ni HTML brut ; liens limités à `http:`, `https:`, `mailto:`, `/` (`AD-8`, `NFR3`).
- `rate_limits` en `CREATE UNLOGGED TABLE`, clé `x-real-ip` IPv6 `/64` (jamais `X-Forwarded-For`), `5` envois / `15 min` sur `/contact` ; `EmailSender` (`resend@6.40.0`, repli no-op sans PII si clé absente) non bloquant.
- Seed `editorial_banners` vide (repli `#FAF9F7` compatible `shell.spec.ts`), WCAG 2.2 AA (`>= 44×44 px`, `underline`, `prefers-reduced-motion`, zéro CAPTCHA/`disabled:opacity-50`).

**Never:**
- `dangerouslySetInnerHTML`, `.svg`, `javascript:`/`data:`, `X-Forwarded-For`, `drizzle-zod`, logs PII, blocage `/contact` si email KO, ou tables/routes des Stories 1.3–5.3.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| `bandeau-annonce` | `ANNOUNCEMENT` actif dans `[starts_at, ends_at]` vs hors fenêtre | `#FBF0F2`/`#6B3541` (`min-h-[44px]` si lien souligné) ; omis sans espace vide | Repli silencieux si DB HS |
| `banniere-hero` | `1–3` `HERO` actifs vs `0` | Carrousel `70vh`/`80–90vh`, voile `0.72`, CTA `rounded-full`, clavier `>= 44 px`, pas d'auto-avance agressive ; repli `#FAF9F7` si `0` | Image absente -> `#FAF9F7` |
| `encarts-promotionnels` | `2–4` `COLLECTION_CARD` vs `0` | `grid-cols-2 md:grid-cols-3` `3:4`, voile `0.65`, `1` seul `<a>`/carte, `scale-105` coupé en `reduced-motion` ; omis si vide | Lien non sûr ignoré |
| Markdown strict | `<script>`, `<img onerror>`, `[x](javascript:...)` | HTML échappé en texte littéral, zéro `<a>` non sûr, liens sûrs soulignés | Zéro exécution HTML |
| `/contact` valide | `?objet=rgpd` + payload Zod OK | Pré-sélection « Demande RGPD (export / effacement) », anti double-envoi, insert DB, email non bloquant, confirmation durable | Log sans PII si email KO |
| `/contact` erreur/quota | Invalide ou `> 5` / `15 min` (`/64`) | `{ ok: false, code, message, fieldErrors? }`, alerte `#B91C1C` `aria-live="assertive"`, saisies conservées | Jamais de reset |

</frozen-after-approval>

## Code Map

- `src/db/schema/{editorial,rate-limits,index}.ts`, `drizzle/`, `src/db/seed.ts` -- 4 tables (`rate_limits` `UNLOGGED`), migration SQL, seed idempotent des 5 pages fixes.
- `src/lib/{action-result,cache-tags,client-ip,media-url}.ts` -- `ActionResult<T>`, `CACHE_TAGS`, `x-real-ip` IPv6 `/64`, résolution `r2_key`.
- `src/modules/editorial/{schema,repository,markdown,index}.ts` -- Domaine `editorial` (`AD-1`), AST Markdown strict, `submitContactRequest`.
- `src/infra/{db/editorial-repository,db/rate-limit,db/index,resend/index}.ts`, `src/lib/container.ts` -- Dépôts PG, upsert `rate_limits`, `ResendEmailSender`, DI.
- `src/components/storefront/{storefront-chrome,bandeau-annonce,banniere-hero,encarts-promotionnels,bandeau-suivi-reassurance,contenu-markdown,formulaire-contact}.tsx` -- UI WCAG 2.2 AA (`BandeauAnnonce` dans `StorefrontChrome`).
- `src/app/(storefront)/page.tsx`, `src/app/(storefront)/(pages-fixes)/{a-propos,faq,contact,cgv,mentions-legales}/page.tsx`, `.../contact/actions.ts` -- Accueil dynamique, 5 routes et Server Action.
- `tests/{unit/editorial-*.test.ts(x),unit/client-ip.test.ts,e2e/editorial.spec.ts}` -- Tests unitaires matrice I/O et E2E.

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `.env.example` -- Installer `resend@6.40.0` et documenter `RESEND_API_KEY`/`EMAIL_FROM` -- Aligner `EmailSender`.
- [x] `src/db/schema/{editorial,rate-limits,index}.ts`, `drizzle/`, `src/db/seed.ts` -- Tables + migration `CREATE UNLOGGED TABLE "rate_limits"` + seed 5 pages -- Persistance `AD-8`/`AD-11`.
- [x] `src/lib/{action-result,cache-tags,client-ip,media-url}.ts` -- Utilitaires contrat, cache, IP `/64`, médias R2 -- Socle sécurité.
- [x] `src/modules/editorial/{schema,repository,markdown,index}.ts` -- Domaine `editorial`, parseur Markdown strict, `submitContactRequest` -- Logique `AD-1`.
- [x] `src/infra/{db/*,resend/index.ts}`, `src/lib/container.ts` -- Dépôts PG, upsert `rate_limits`, `ResendEmailSender`, DI -- Découplage infra.
- [x] `src/components/storefront/**`, `src/app/(storefront)/{page,(pages-fixes)/**}` -- Accueil dynamique et 5 pages (`/a-propos` avec `/images/logo.jpeg`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`) -- Conformité `DESIGN.md`/`EXPERIENCE.md`.
- [x] `tests/unit/**`, `tests/e2e/editorial.spec.ts` -- Couvrir matrice I/O, `UNLOGGED`, XSS, rate-limit, `?objet=rgpd`, clavier et 5 pages (`320px`/`375px`/`1280px`) -- Non-régression.

**Acceptance Criteria:**
- Given migration (`rate_limits` `UNLOGGED`) et 5 pages seedées, when `/` charge en `force-dynamic`, then bannières, Hero et Collections reflètent `NOW()` sans espace vide ni régression `shell.spec.ts`.
- Given les 5 pages fixes servies en dynamique, when une visiteuse ouvre `/a-propos`, `/faq`, `/cgv` et `/mentions-legales`, then `/a-propos` affiche `/images/logo.jpeg` et `/mentions-legales` couvre éditeur/hébergeur UE, cookies techniques seuls, RGPD (`/contact?objet=rgpd`) et médiateur.

## Implementation Notes

- Migration [0001_bouncy_layla_miller.sql](../../drizzle/0001_bouncy_layla_miller.sql) éditée pour créer `rate_limits` en `CREATE UNLOGGED TABLE` (vérifié en base : `relpersistence = 'u'`).
- [src/db/seed.ts](../../src/db/seed.ts) conserve l'alias `seedStoreSettings = seedDatabase` pour rétrocompatibilité avec les tests existants tout en amorçant idempotentement les 5 pages fixes de [src/modules/editorial/defaults.ts](../../src/modules/editorial/defaults.ts) et en laissant `editorial_banners` vide par défaut.
- [src/modules/editorial/markdown.ts](../../src/modules/editorial/markdown.ts) et [src/components/storefront/contenu-markdown.tsx](../../src/components/storefront/contenu-markdown.tsx) utilisent un AST React strict sans `dangerouslySetInnerHTML`, et [src/infra/resend/index.ts](../../src/infra/resend/index.ts) bascule en no-op sûr sans PII si `RESEND_API_KEY` est absent.
- Vérification complète post-edit : `pnpm typecheck && pnpm lint && pnpm test` (`13` fichiers / `51` tests Vitest), `pnpm db:migrate && pnpm db:seed`, `pnpm build` (`standalone` Turbopack) et `pnpm exec playwright test` (`27/27` E2E verts sur `desktop-1280`, `mobile-375`, `mobile-320`).

## Spec Change Log

## Review Triage Log

| ID | Couche | Verdict | Preuve / Décision |
|---|---|---|---|
| BH-1 | blind-hunter | `high` | `Dockerfile:50` copie uniquement `src/db` sans `src/modules/` ni `tsconfig.json`, donc l'import `@/modules/editorial` dans `src/db/seed.ts:5` casserait `RUN_SEED=true` au boot Docker (`patch`). |
| BH-2 | blind-hunter | `medium` | `editorialBannerSchema` (`src/modules/editorial/schema.ts`) rejette `""` et `ctaHref` non sûrs au lieu de les ignorer, rendant inatteignable le garde de `toStorefrontBanner`, et `ctaLabel` blanc produit un CTA vide (`patch`). |
| BH-3 | blind-hunter | `medium` | `EncartsPromotionnels` (`src/components/storefront/encarts-promotionnels.tsx`) ignore `mobileImageUrl`, manque un repli `onError`, utilise un voile plat au lieu de `linear-gradient(to top, rgba(24,24,27,0.65), transparent)` et `font-serif` au lieu de `label-ui` majuscule (`patch`). |
| BH-4 | blind-hunter | `medium` | `BanniereHero` (`src/components/storefront/banniere-hero.tsx`) applique `focus-ring-light` sur fond sombre `#18181B`, manque `aria-live="polite"`/`slide`, utilise un voile plat au lieu du dégradé bas `0.72` et `1.5rem/2.25rem` au lieu de `1.25rem/1.75rem` (`patch`). |
| BH-5 | blind-hunter | `low` | `src/lib/container.ts:66-85` exécute `findActiveBanners` deux fois sur `/` (`getCachedHomeShowcase` et `getCachedAnnouncement` séparés) ; `CACHE_TAGS` est volontairement préparé pour l'admin Épic 4 (`patch` déduplication `container.ts`). |
| BH-6 | blind-hunter | `low` | `RateLimitStore` dans `src/modules/editorial/repository.ts` doit vivre dans `src/ports/` pour `AD-1` ; le repli `'unknown'` sans `x-real-ip` et l'index/purge cron `rate_limits` relèvent de `AD-11`/`AD-3` Épic 2 (`patch` port `RateLimitStore`). |
| BH-7 | blind-hunter | `medium` | `EmailSender` (`src/ports/email-sender.ts`, `src/infra/resend/index.ts`) manque `replyTo` pour répondre aux demandes `/contact`, et `contactFormInputSchema` ne normalise pas `email.toLowerCase()` ni ne bloque `\r\n` dans `name`/`orderReference` (`patch`). |
| BH-8 | blind-hunter | `medium` | `FormulaireContact` (`formulaire-contact.tsx`) utilise `rounded-full` au lieu de `rounded-[8px]` (`DESIGN.md`), manque `* Champs obligatoires` / `required` sur `select` / focus sur résultat, et `/contact` manque les coordonnées `storeSettings` en regard (`patch`). |
| BH-9 | blind-hunter | `medium` | Coquille `"Ligites"` dans `src/modules/editorial/defaults.ts:157`, URL ODR UE obsolète, et `/mentions-legales`/`/cgv`/`/contact` n'exposent pas les champs dynamiques `storeSettings` (`siret`, `contactEmail`, `vatMention`) (`patch`). |
| BH-10 | blind-hunter | `medium` | `contenu-markdown.tsx` émet un second `<h1>` sous `PageEditorialeShell`, manque `[&::-webkit-details-marker]:hidden` et imbriquerait `<a>` dans `<summary>` FAQ ; `markdown.ts` casse `***gras italique***`, URLs avec `(...)`, items multi-lignes et texte riche sur lien filtré (`patch`). |
| BH-11 | blind-hunter | `medium` | Couverture manquante pour `createPgEditorialRepository`, `createResendEmailSender` et rendu bannières actives (`patch` traité avec VG-1..VG-4). |
| ECH-1 | edge-case-hunter | `medium` | `src/infra/resend/index.ts:40-43` duplique `name: 'category'` lorsque `input.tags` contient > 1 tag ou produit une chaîne vide (`patch`). |
| ECH-2 | edge-case-hunter | `medium` | `src/lib/client-ip.ts:82-94` laisse des IPv6 mappées IPv4 non canoniques (`0:0:0:0:0:ffff:192.0.2.15`, `::ffff:c000:020f`) s'écraser dans `0000:0000:0000:0000::/64` (`patch`). |
| ECH-3 | edge-case-hunter | `medium` | `src/components/storefront/banniere-hero.tsx:146-152` ne détecte pas via `useEffect` (`complete && naturalWidth === 0`) une erreur image survenue avant l'hydratation (`patch`). |
| ECH-4 | edge-case-hunter | `medium` | `src/components/storefront/encarts-promotionnels.tsx:13-24` manque `onError` et détection `complete && naturalWidth === 0` (`patch`). |
| ECH-5 | edge-case-hunter | `medium` | `src/modules/editorial/markdown.ts:62-85` tronque les URLs avec `)` et casse un `[` non fermé précédant un lien valide (`patch`). |
| ECH-6 | edge-case-hunter | `medium` | `src/modules/editorial/markdown.ts:88-103` rend `***texte***` en `<strong>*texte</strong>*` (`patch`). |
| ECH-7 | edge-case-hunter | `low` | `src/modules/editorial/schema.ts:135-140` rejette `orderReference: null` au lieu d'accepter `.nullish()` (`patch`). |
| ECH-8 | edge-case-hunter | `low` | `src/components/storefront/contenu-markdown.tsx:39-40` rate `HTTPS://` en majuscules pour `target="_blank"`/`rel` (`patch` via helper partagé `isExternalHttpHref`). |
| ECH-9 | edge-case-hunter | `low` | `src/components/storefront/bandeau-annonce.tsx:21-22` rate `HTTPS://` en majuscules (`patch` via `isExternalHttpHref`). |
| ECH-10 | edge-case-hunter | `low` | `src/components/storefront/banniere-hero.tsx:29` rate `HTTPS://` en majuscules (`patch` via `isExternalHttpHref`). |
| ECH-11 | edge-case-hunter | `low` | `src/components/storefront/encarts-promotionnels.tsx:105-106` rate `HTTPS://` en majuscules (`patch` via `isExternalHttpHref`). |
| VG-1 | verification-gap | `medium` | Pré-vérifié : `createPgEditorialRepository().findActiveBanners` et le rendu de bannières actives sur `/` ne sont pas testés (`patch`). |
| VG-2 | verification-gap | `medium` | Pré-vérifié : `getEditorialPage` sur ligne non par défaut, `findPageBySlug` et `seedDatabase` ne sont pas testés (`patch`). |
| VG-3 | verification-gap | `medium` | Pré-vérifié : le reset après expiration dans `createPgRateLimitStore` (`CASE WHEN expires_at <= now`) n'est pas exercé contre PostgreSQL / SQL (`patch`). |
| VG-4 | verification-gap | `medium` | Pré-vérifié : le chemin d'envoi actif de `createResendEmailSender` et la charge utile d'alerte HTML échappée ne sont pas vérifiés (`patch`). |
| VG-5 | verification-gap | `medium` | Pré-vérifié : `fieldErrors` (`aria-invalid="true"`, `#contact-*-error`) et reprise après rejet réseau dans `FormulaireContact` ne sont pas testés (`patch`). |
| VG-Other | verification-gap | `high` | Même cause racine que BH-1 : `RUN_SEED=true` Docker échoue faute de `@/modules/editorial` dans l'image `runner` (`patch`). |

## Design Notes

- Éditer la migration générée en `CREATE UNLOGGED TABLE "rate_limits"` et vérifier `relpersistence = 'u'` / SQL en test.
- Parseur Markdown AST React typé (`h1`–`h3`, `p`, `ul`/`ol`, `blockquote`, `hr`, `strong`, `em`, liens sûrs) ; `/faq` rend `###` en `<details>/<summary>` (`min-h-[44px]`).

## Verification

**Commands:**
- `pnpm db:migrate && pnpm db:seed` -- expected: migration `UNLOGGED` appliquée et 5 pages seedées.
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build` -- expected: 0 erreur TS/ESLint, tests et build `standalone` verts.
- `pnpm exec playwright test` -- expected: `shell.spec.ts` et `editorial.spec.ts` verts (`320px`/`375px`/`1280px`).

**Manual checks (if no CLI):**
- Vérifier clavier (`ArrowLeft`/`ArrowRight`) sur Hero et focus au-dessus de la barre mobile sur `/contact`.
