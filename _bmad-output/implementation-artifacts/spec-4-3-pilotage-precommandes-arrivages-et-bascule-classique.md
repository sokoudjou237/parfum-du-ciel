---
title: 'Story 4.3 : Pilotage des précommandes, arrivages avion/bateau et bascule vente classique'
type: 'feature'
created: '2026-12-02'
status: 'done'
route: 'dispatch'
baseline_commit: 'aa0872b19136957ae5f5c20d011c429ebf0299af'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-4-2-gestion-catalogue-categories-visuels.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sur `/admin/produits`, `sale_mode`, `stock_quantity` et `preorder_quota` sont écrasés directement dans `products` sans journal `stock_adjustments`, sans visibilité sur les unités dues aux `PREORDER_PAID`, sans blocage sous réservations actives ni assistant de bascule `PREORDER -> CLASSIC` sur le surplus libre.

**Approach:** Créer la table `stock_adjustments` (migration `0012`), ajouter dans `inventory` des mutations transactionnelles `FOR UPDATE` (arrivages avion/bateau, précommande, bascule `PREORDER <-> CLASSIC`), et exposer sur `/admin/produits` un panneau `Stock & Précommande` protégé par `ModaleAdmin` et invalidation `CACHE_TAGS`.

## Boundaries & Constraints

**Always:**
- Appeler `requireAdmin()` / `requireAdminAction()` en première ligne (`AD-6`) et journaliser `auth.user.id` dans `stock_adjustments.admin_user_id`.
- Respecter `AD-1` : logique/Zod dans `src/modules/inventory/`, SQL dans `src/infra/db/inventory-repository.ts`, DI dans `src/lib/container.ts`, imports UI via `@/modules/inventory`, zéro `node:*` en `'use client'`, zéro `drizzle-zod`, zéro `disabled:opacity-50`.
- Recalculer sous `FOR UPDATE` les unités dues `PREORDER_PAID` (`SUM(order_items.quantity)` sur `orders.status='PREORDER_PAID'` et `order_items.reserved_pool='PREORDER'`) et réservations actives par pool (`status='RESERVED' AND expires_at > NOW()`).
- Refuser toute réduction sous les réservations actives du pool cible et tout `preorder_quota < MAX(preorder_sold_count, pending_preorder_owed) + active_preorder_reserved`.
- En bascule `PREORDER -> CLASSIC`, traiter `stock_quantity` uniquement comme le **surplus libre disponible** ; garder intactes `preorder_sold_count`, `preorder_quota`, `PREORDER_PAID` et réservations `PREORDER` actives (`3DS2`).
- Journaliser toute variation de quantité/quota dans `stock_adjustments` (`product_id`, `admin_user_id`, `sale_mode`, `delta`, `reason`, `batch_label`, `created_at`), y compris sur `catalog.updateProduct`.
- Exiger `ModaleAdmin` (focus initial `Annuler`) + `confirmZeroAvailable: true` serveur avant passage à `0` disponible (`Épuisé`), préserver les saisies sur erreur avec toast destructif persistant, et appeler `invalidateCatalogCache` (`AD-8`).
- Préserver les sélecteurs et tests existants Story 4.2 (`admin-produits.spec.ts`, `admin-catalog.test.ts`).

**Never:**
- Modifier/solder les commandes `PREORDER_PAID` ou remboursements (Story 4.5).
- Réinitialiser `preorder_sold_count` ou libérer les réservations `PREORDER` lors d'une bascule `PREORDER -> CLASSIC`.
- Accepter `saleMode='PREORDER'` sans `preorderShipWindow` non vide.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Config `PREORDER` | `preorderQuota: 300`, `preorderShipWindow: 'Expédition nov. 2026'`, `batchLabel: 'Prévente 2027'` | Met à jour quota/fenêtre, écrit `stock_adjustments` (`PREORDER`), invalide `CACHE_TAGS` | Fenêtre vide → `VALIDATION_ERROR`, saisie conservée |
| Bascule `PREORDER -> CLASSIC` (avion) | 80 dues `PREORDER_PAID`, arrivage `100` → `freeSurplusStock=20`, `batchLabel: 'Vague avion #1'` | `sale_mode='CLASSIC'`, `stock_quantity=20`, `PREORDER_PAID` et réservations `PREORDER` intactes, badge boutique `En stock` | `freeSurplusStock < activeClassicReserved` → `CONFLICT` |
| Arrivage bateau (`CLASSIC`) | `stock=20`, `+200`, `reason='ARRIVAL'`, `batchLabel: 'Vague bateau #2'` | `stock_quantity=220`, `stock_adjustments` (`delta=+200`), rappel `PREORDER_PAID` affiché | `delta=0` ou non entier → `VALIDATION_ERROR` |
| Réduction sous réservations / dues | `CLASSIC` `stock=5` / `activeClassicReserved=3`, tentative `2` (ou `PREORDER` sous plancher) | Refus avant écriture ; DB intacte | `CONFLICT` + plancher + toast destructif + saisie conservée |
| Passage à `Épuisé` (`0`) | `available > 0` → cible `0` (sans réservations actives) | `ModaleAdmin` (focus `Annuler`) ; serveur refuse sans `confirmZeroAvailable: true` ; après confirmation stock=`0`, badge `Épuisé` | Annulation → aucune écriture ; sans drapeau → `CONFLICT` |
| Bascule avec 3DS2 en cours | 2 réservations `PREORDER` actives, bascule `CLASSIC` (`freeSurplusStock=10`) | Disponible `CLASSIC` = `10`, réservations `PREORDER` intactes pour le webhook | N/A |

</frozen-after-approval>

## Code Map

- `src/db/schema/{enums,catalog,checkout,orders,index}.ts` & `drizzle/meta/_journal.json` -- `productSaleModeEnum`, `products`, `stockReservations`, `orders`/`orderItems`, dernière migration `0011`.
- `src/modules/inventory/{schema,repository,index}.ts` & `src/infra/db/inventory-repository.ts` -- `computeProductAvailability` et `findActiveReservedByProductIds` à étendre (sans cycle vers `catalog`).
- `src/modules/catalog/{schema,index}.ts` & `src/infra/db/catalog-repository.ts` -- `adminProductInputSchema`, `AdminProductListItem`, `updateProduct` à sécuriser/journaliser.
- `src/lib/{cache-invalidation,admin-auth,container}.ts` -- `invalidateCatalogCache`, `requireAdminAction` (`auth.user.id`), câblage DI.
- `src/app/admin/(protected)/produits/{page,actions}.ts` -- route `force-dynamic` et Server Actions injectées par props.
- `src/components/admin/{gestion-produits-admin,editeur-produit-admin,modale-admin}.tsx` -- UI `/admin/produits` et `ModaleAdmin` (`Annuler` focalisé).
- `tests/unit/{ad1-boundaries,admin-catalog}.test.ts` & `tests/e2e/admin-produits.spec.ts` -- garde-fous `AD-1` et suites 4.2.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/inventory.ts`, `src/db/schema/index.ts`, `drizzle/0012_stock_adjustments.sql`, `drizzle/meta/_journal.json` -- Créer `stock_adjustments` (`id`, `product_id`, `admin_user_id`, `sale_mode`, `delta`, `reason`, `batch_label`, `created_at`, index `(product_id, created_at DESC)`) et exécuter `pnpm db:migrate` -- Journal d'audit persistant (`AD-3`).
- [x] `src/modules/inventory/{schema,repository,index}.ts` -- Ajouter schémas Zod (`ADJUST_STOCK`, `UPDATE_PREORDER`, `SWITCH_TO_CLASSIC`, `SWITCH_TO_PREORDER`), `computeFreeSurplusFromArrival`, `InventoryGuardrailError` et use-cases `getAdminProductInventoryContext`, `applyAdminStockOperation`, `getPendingPreorderOwedByProductIds` -- Domaine pur `AD-1`.
- [x] `src/infra/db/inventory-repository.ts` -- Implémenter requêtes `PREORDER_PAID`, réservations par pool, historique `stock_adjustments` (jointure `users`), et transaction `FOR UPDATE` des 4 opérations retournant `{ slug, categorySlugs, context }` -- Atomicité `AD-3` et isolation `3DS2`.
- [x] `src/modules/catalog/{schema,index}.ts`, `src/infra/db/catalog-repository.ts` -- Imposer `preorderShipWindow` en `PREORDER`, exposer `pendingPreorderOwedUnits` dans `AdminProductListItem`, journaliser et garder `updateProduct` si stock/quota change -- Zéro contournement d'audit.
- [x] `src/app/admin/(protected)/produits/{actions,page}.ts` -- Exposer `getAdminProductInventoryAction` et `applyAdminStockOperationAction` (`requireAdminAction()`, `auth.user.id`, `invalidateCatalogCache`) et les injecter à `GestionProduitsAdmin` -- `AD-6`, `AD-8`, `AD-1`.
- [x] `src/components/admin/{panneau-stock-precommande-admin,gestion-produits-admin,editeur-produit-admin}.tsx` -- Créer le panneau `Stock & Précommande` (compteurs `tabular-nums` dues/réservations, arrivages avion/bateau, assistant surplus libre `PREORDER -> CLASSIC`, `ModaleAdmin` avant `0` disponible, historique `stock_adjustments`, saisies conservées sur erreur) ; en mode édition dans `EditeurProduitAdmin`, afficher le résumé stock en lecture seule avec raccourci vers ce panneau -- `Flow 4`, `UX-DR30`, `UX-DR31`, WCAG 2.2 AA (`>= 44×44 px`, `320 px` sans débordement).
- [x] `tests/unit/admin-inventory.test.ts` -- Couvrir Zod, `computeFreeSurplusFromArrival` et intégration PostgreSQL de toute la matrice I/O -- Garantir tous les invariants serveur.
- [x] `tests/e2e/admin-stock-precommande.spec.ts` -- Tester sur `1280`/`375`/`320 px` : mode `PREORDER` + vitrine, vague avion + bascule `PREORDER -> CLASSIC` avec garde-fou `PREORDER_PAID`, vague bateau `+200`, historique, blocage réservations actives (saisie conservée), et passage à `0` confirmé via `ModaleAdmin` (focus `Annuler`) + badge `Épuisé` -- Valider `Flow 4` E2E.

**Acceptance Criteria:**
- Given des commandes `PREORDER_PAID` en base, when l'administratrice ouvre `Stock & Précommande` sur `/admin/produits`, then les unités dues et réservations actives par pool s'affichent en `tabular-nums` et la bascule `PREORDER -> CLASSIC` assiste la saisie du seul surplus libre sans altérer les `PREORDER_PAID` ni les réservations `PREORDER`.
- Given un arrivage avion/bateau ou ajustement de stock/quota, when validé, then `stock_adjustments` enregistre la ligne atomiquement, les badges publics se mettent à jour immédiatement sans redéploiement, et toute réduction à `0` disponible passe par `ModaleAdmin` (focus `Annuler`).

## Implementation Notes

- Schéma & migration `0012` : [inventory.ts](../../src/db/schema/inventory.ts), [index.ts](../../src/db/schema/index.ts), [0012_stock_adjustments.sql](../../drizzle/0012_stock_adjustments.sql) appliquée sur PostgreSQL via `pnpm db:migrate`.
- Domaine & SQL (`AD-1` / `AD-3`) : [schema.ts](../../src/modules/inventory/schema.ts), [repository.ts](../../src/modules/inventory/repository.ts), [index.ts](../../src/modules/inventory/index.ts) et [inventory-repository.ts](../../src/infra/db/inventory-repository.ts) exécutent les 4 opérations sous verrou `FOR UPDATE`, protègent les réservations actives par pool et les unités dues `PREORDER_PAID`, et imposent `confirmZeroAvailable: true` pour le passage à `Épuisé`.
- Garde-fous catalogue : [catalog schema.ts](../../src/modules/catalog/schema.ts), [catalog index.ts](../../src/modules/catalog/index.ts) et [catalog-repository.ts](../../src/infra/db/catalog-repository.ts) exigent `preorderShipWindow` en `PREORDER`, exposent `pendingPreorderOwedUnits` et journalisent `CATALOG_EDIT` dans `stock_adjustments` si stock/quota/mode évoluent.
- UI & Server Actions : [actions.ts](../../src/app/admin/(protected)/produits/actions.ts), [page.tsx](../../src/app/admin/(protected)/produits/page.tsx), [panneau-stock-precommande-admin.tsx](../../src/components/admin/panneau-stock-precommande-admin.tsx), [editeur-produit-admin.tsx](../../src/components/admin/editeur-produit-admin.tsx) et [gestion-produits-admin.tsx](../../src/components/admin/gestion-produits-admin.tsx).
- Audit matrice I/O & vérifications : les 6 lignes de la matrice sont couvertes par [admin-inventory.test.ts](../../tests/unit/admin-inventory.test.ts) et [admin-stock-precommande.spec.ts](../../tests/e2e/admin-stock-precommande.spec.ts). Exécutés après les dernières éditions : `pnpm typecheck && pnpm lint` (0 erreur), Vitest (49/49 fichiers, 390/390 tests), `pnpm build` (standalone OK) et Playwright (`admin-produits`, `admin-auth`, `admin-stock-precommande` : 12/12 sur `desktop-1280`, `mobile-375`, `mobile-320`).

## Spec Change Log

## Review Triage Log

- `BH-1` — **high** (`patch`) — vérifié à `src/lib/container.ts:153` : le wrapper `updateAdminProduct` omet le 3e paramètre `adminUserId`, laissant `stock_adjustments.admin_user_id = NULL` sur les `CATALOG_EDIT` issus des Server Actions.
- `BH-2` — **high** (`patch`) — vérifié dans `src/components/admin/editeur-produit-admin.tsx` et `src/infra/db/catalog-repository.ts` : l'édition soumet les valeurs figées de stock/quota/mode malgré l'affichage en lecture seule, risquant d'écraser des ventes concurrentes.
- `BH-3` — **medium** (`patch`) — vérifié dans `src/modules/inventory/schema.ts` et `tests/e2e/admin-stock-precommande.spec.ts` : `adjustStockOperationSchema` accepte un `delta < 0` sous `reason: 'ARRIVAL'` et l'E2E soumet `-218`/`-220` avec `ARRIVAL` sélectionné.
- `BH-4` — **medium** (`patch`) — vérifié dans `src/infra/db/inventory-repository.ts` (`receivedUnits` non contrôlé sous `FOR UPDATE` contre `pendingPreorderOwed`) et `panneau-stock-precommande-admin.tsx` (saisies invalides ramenées à `null`) ; la soustraction de `activePreorderReserved` du surplus est **false** (`freeSurplusStock = max(0, reçu - pendingPreorderOwed)` selon la spec figée).
- `BH-5` — **high** (`patch`) — vérifié dans `panneau-stock-precommande-admin.tsx` : un `CONFIRM_ZERO_REQUIRED` serveur sur contexte périmé n'ouvre pas `ModaleAdmin`, et un échec après confirmation ne réinitialise pas `pendingZeroAction`.
- `BH-6` — **low** (`patch`) — vérifié dans `inventory-repository.ts`, `catalog-repository.ts` et `panneau-stock-precommande-admin.tsx` : le libellé « Épuisé » est utilisé même quand `activeReserved > 0` entraîne `TEMPORARILY_UNAVAILABLE` (« Temporairement indisponible »).
- `BH-7` — **medium** (`patch`) — vérifié dans `panneau-stock-precommande-admin.tsx` (`actions` recréé sur `router.refresh()` relance `getProductInventory` sans garde de séquence) et `gestion-produits-admin.tsx` (`editingProduct` figé au lieu d'être résolu par ID + absence de `key` sur `EditeurProduitAdmin`).
- `BH-8` — **low** (`patch`) — `drizzle/meta/0012_snapshot.json` existe bien sur disque (**false** sur ce point) ; le manque de tie-breaker `desc(stockAdjustments.id)` dans `loadAdjustmentsHistory` est réel (`patch` 1 ligne) ; `reason` est contraint côté Zod (rejet du point `CHECK`).
- `BH-9` — **medium** (`defer`) — vérifié à `src/modules/catalog/index.ts` : `filtre=reservations` (Story 4.2) filtre sur `actifs` et `availability.activeReserved > 0` (pool courant uniquement), masquant les réservations cross-pool.
- `BH-10` — **medium** (`patch`) — vérifié dans `src/infra/db/inventory-repository.ts` : `ADJUST_STOCK` ne plafonne pas `nextStock <= 1_000_000`.
- `BH-11` — **low** (`patch`) — vérifié dans `panneau-stock-precommande-admin.tsx` : mention `(Story 4.5)` et nom de table `stock_adjustments` visibles en UI, et `<Link target="_blank">` sans `rel="noopener noreferrer"`.
- `BH-12` — **medium** (`defer`) — vérifié dans `editeur-produit-admin.tsx`, `catalog/index.ts` et `produits/actions.ts` : défauts préexistants Story 4.2 (`parseInt` tronquant, `categorySlugs` omis dans `deleteAdminProductAction`, `productCount: 0` sur `updateAdminCategory`, contrôle 12 images / `revokeObjectURL`, PG `23503`).
- `BH-13` — **medium** (`patch`) — couverture manquante confirmée (traitée avec VG-1..VG-4) ; l'absence de `client.end()` dans Playwright est **false** (les projets `1280`/`375`/`320` partagent le pool module et `client.end()` provoque `CONNECTION_ENDED`).
- `EC-1` — **high** (`patch`) — doublon `BH-1` (`src/lib/container.ts:153`).
- `EC-2` — **high** (`patch`) — doublon `BH-2` (`editeur-produit-admin.tsx` soumet les champs stock/précommande périmés).
- `EC-3` — **medium** (`patch`) — vérifié dans `src/infra/db/catalog-repository.ts` : `updateProduct` vérifie les planchers des deux pools même si un seul a changé.
- `EC-4` — **medium** (`patch`) — doublon `BH-4` (`SWITCH_TO_CLASSIC` ignore `receivedUnits` sous `FOR UPDATE`).
- `EC-5` — **medium** (`patch`) — doublon `BH-10` (`ADJUST_STOCK` sans plafond `1_000_000`).
- `EC-6` — **high** (`patch`) — doublon `BH-5` (`CONFIRM_ZERO_REQUIRED` serveur n'ouvre pas `ModaleAdmin`).
- `EC-7` — **high** (`patch`) — doublon `BH-5` (`pendingZeroAction` non fermé sur échec).
- `EC-8` — **medium** (`patch`) — doublon `BH-7` (course `getProductInventory` / `applyStockOperation`).
- `EC-9` — **medium** (`defer`) — doublon `BH-9` (`filtre=reservations` cross-pool / inactifs Story 4.2).
- `EC-10` — **medium** (`defer`) — vérifié dans `gestion-produits-admin.tsx` : `handleConfirmDelete` (Story 4.2) sans bloc `catch`.
- `EC-11` — **low** (`patch`) — vérifié dans `tests/unit/admin-inventory.test.ts` : `postgres(process.env.DATABASE_URL!)` évalué au chargement même si `pgReachable` vaut `false`.
- `VG-1` — **high** (`patch`) — vérifié dans `tests/unit/admin-inventory.test.ts` : garde-fous `catalog.updateAdminProduct` et mapping `InventoryGuardrailError` non testés en échec.
- `VG-2` — **high** (`patch`) — vérifié dans `tests/unit/admin-inventory.test.ts` : plancher/audit `SWITCH_TO_PREORDER` et `CONFIRM_ZERO_REQUIRED` sur `UPDATE_PREORDER`/`SWITCH_TO_CLASSIC`/`SWITCH_TO_PREORDER` non testés.
- `VG-3` — **high** (`patch`) — vérifié : aucune couverture sur `requireAdminAction()` des 8 actions de `produits/actions.ts` ni sur la propagation `auth.user.id` via `getContainer()`.
- `VG-4` — **medium** (`patch`) — vérifié dans `tests/unit/admin-inventory.test.ts` : exclusions `SHIPPED`/`PAID`/`REFUNDED`, `CLASSIC` `order_items` et `RESERVED` expirées (`expiresAt < now`) non testées contre `loadPendingPreorderOwedMap` / `loadActiveReservationsByPool`.
- `VG-O1` — **high** (`patch`) — doublon `BH-1` (`src/lib/container.ts:153`).
- `VG-O2` — **high** (`patch`) — doublon `BH-2` (`editeur-produit-admin.tsx`).

## Design Notes

- **Assistant surplus libre :** en bascule `PREORDER -> CLASSIC`, un champ optionnel « Quantité physique reçue » pré-remplit `freeSurplusStock = Math.max(0, reçu - dues)` tout en laissant l'administratrice ajuster le surplus exact.
- **Éditeur produit :** champs stock/quota initiaux éditables en création (compatibilité Story 4.2) ; en édition, résumé lecture seule + bouton direct vers `PanneauStockPrecommandeAdmin`.

## Verification

**Commands:**
- `pnpm db:migrate` -- expected: migration `0012_stock_adjustments.sql` appliquée.
- `pnpm typecheck && pnpm lint` -- expected: 0 erreur TypeScript et ESLint.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run` -- expected: 100 % verts (`ad1-boundaries`, `admin-catalog`, `admin-inventory`).
- `pnpm build` -- expected: build standalone Next.js réussi.
- `pnpm exec playwright test tests/e2e/admin-produits.spec.ts tests/e2e/admin-auth.spec.ts tests/e2e/admin-stock-precommande.spec.ts --workers=2` -- expected: 100 % verts sur `1280`, `375`, `320`.
