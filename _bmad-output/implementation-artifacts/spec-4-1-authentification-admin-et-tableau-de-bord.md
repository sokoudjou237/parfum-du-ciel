---
title: 'Story 4.1 : Authentification privée ADMIN (seed-admin.ts), tableau de bord KPI et téléversements présignés R2'
type: 'feature'
created: '2026-12-02'
status: 'in-review'
route: 'execute'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

# Story 4.1 : Authentification privée `ADMIN` (`seed-admin.ts`), tableau de bord KPI et téléversements présignés R2

## Intent

Isoler et sécuriser l'espace d'administration privé (`/admin`, `/api/admin/**`) derrière le rôle unique `ADMIN` initialisé exclusivement en CLI (`src/db/seed-admin.ts`), avec connexion neutre sans inscription publique (`/admin/connexion`), barre latérale responsive (`barre-laterale-admin`), tableau de bord KPI temps réel (`carte-kpi-admin`) et téléversement présigné Cloudflare R2 (`POST /api/admin/uploads/presign`).

## Code Map

- `src/lib/action-result.ts`, `src/lib/admin-auth.ts` — codes `UNAUTHORIZED`/`FORBIDDEN`, gardes `verifyAdminSession()`, `requireAdmin()`, `requireAdminApi()`, `requireAdminAction()`, connexion `signInAdmin()` (révocation immédiate de session et `401` neutre si `CUSTOMER`), garde `assertNotAdminForAnonymization()`.
- `src/db/seed-admin.ts`, `package.json`, `.env.example` — script CLI idempotent `pnpm db:seed-admin` créant l'unique compte `ADMIN` sous verrou consultatif PostgreSQL (`hashPassword` de `better-auth/crypto`, refus de promotion d'un `CUSTOMER`).
- `src/modules/checkout-orders/{repository.ts,index.ts}`, `src/infra/db/checkout-repository.ts` — `findAdminDashboardSummary()` et `buildAdminDashboardKpis()` calculant commandes du jour (`Europe/Paris`), précommandes `PREORDER_PAID`, réservations actives et alertes seuil bas via `computeProductAvailability`.
- `src/ports/{object-storage.ts,index.ts}`, `src/lib/admin-uploads.ts`, `src/infra/r2/index.ts`, `src/lib/container.ts` — port `ObjectStorage`, erreurs `StorageConfigurationError`/`StorageValidationError`, génération de clés immuables `products/` ou `editorial/`, adaptateur Cloudflare R2 (`S3Client` `WHEN_REQUIRED`, `forcePathStyle: true`, `deleteObject`, stockage privé).
- `src/app/api/admin/auth/sign-in/route.ts`, `src/app/api/admin/dashboard/route.ts`, `src/app/api/admin/uploads/presign/route.ts`, `src/app/admin/(protected)/actions.ts`, `next.config.ts` — API admin protégées par rate limiting et `requireAdminApi`/`requireAdminAction`, CSP `connect-src` intégrant `R2_ENDPOINT_URL`.
- `src/components/admin/*`, `src/app/admin/connexion/page.tsx`, `src/app/admin/(protected)/**` — interface d'administration (`AdminShell`, `BarreLateraleAdmin`, `CarteKpiAdmin`, `FormulaireConnexionAdmin`, tableau de bord `/admin` et routes protégées cibles).
- `tests/unit/{seed-admin.test.ts,admin-auth.test.ts,r2-storage.test.ts,admin-uploads.test.ts,next-config.test.ts}`, `tests/e2e/{admin-auth.spec.ts,shell.spec.ts}` — tests unitaires, d'intégration PostgreSQL et E2E multi-viewports (`1280`, `375`, `320`).
