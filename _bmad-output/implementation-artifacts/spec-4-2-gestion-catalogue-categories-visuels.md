---
title: 'Story 4.2 : Gestion autonome du catalogue simple, catégories et visuels (/admin/produits)'
type: 'feature'
created: '2026-12-02'
status: 'in-review'
route: 'execute'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

# Story 4.2 : Gestion autonome du catalogue simple, catégories et visuels (`/admin/produits`)

## Intent

Permettre à l'administratrice de créer, modifier, filtrer, trier, paginer et supprimer (physiquement pour un brouillon jamais commandé/réservé avec suppression R2, ou par soft-delete `deleted_at` si déjà référencé) les produits simples, catégories et visuels R2 (avec `alt_text` obligatoire ou `is_decorative`) depuis `/admin/produits`, avec rafraîchissement immédiat du cache boutique (`AD-8`).

## Code Map

- `src/lib/media-url.ts`, `src/lib/admin-uploads.ts`, `src/lib/cache-invalidation.ts` — garde `isAllowedR2KeyPrefix`, invalidation immédiate `revalidateTag(..., { expire: 0 })` / `revalidatePath`.
- `src/modules/catalog/{schema.ts,repository.ts,index.ts}`, `src/infra/db/catalog-repository.ts`, `src/lib/container.ts` — schémas Zod produits/catégories/images, `parseEuroInputToCents`, `CatalogConflictError`, CRUD transactionnel, soft-delete vs hard-delete avec nettoyage R2 post-commit (`ObjectStorage.deleteObject`), listing paginé/trié/filtré côté serveur.
- `src/app/admin/(protected)/produits/{page.tsx,actions.ts}` — route et 6 Server Actions gardées en première ligne par `requireAdmin()` / `requireAdminAction()`.
- `src/components/admin/{modale-admin.tsx,editeur-produit-admin.tsx,gestion-categories-admin.tsx,gestion-produits-admin.tsx}` — `ModaleAdmin` (focus initial sur `Annuler`), éditeur avec upload direct présigné R2 et conservation des saisies sur erreur + toast destructif, tableau responsive (`sm+` focalisable / `< 640 px` cartes empilées), tri `aria-sort` et pagination serveur.
- `tests/unit/admin-catalog.test.ts`, `tests/e2e/admin-produits.spec.ts` — tests unitaires, d'intégration PostgreSQL et E2E multi-viewports (`1280`, `375`, `320`).
