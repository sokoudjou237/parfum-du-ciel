import type { CategoryRow, ProductImageRow, ProductRow } from '@/db/schema';
import { actionError, actionOk, type ActionResult } from '@/lib/action-result';
import { isAllowedR2KeyPrefix, resolveMediaUrl } from '@/lib/media-url';
import {
  InventoryGuardrailError,
  type InventoryModule,
  type ProductAvailabilityResult,
} from '@/modules/inventory';
import type { ObjectStorage } from '@/ports';
import {
  CatalogConflictError,
  type AdminProductWithRelationsRecord,
  type CatalogRepository,
  type FindActiveProductsParams,
  type ProductWithRelationsRecord,
} from './repository';
import {
  ADMIN_PRODUCT_FILTERS,
  ADMIN_PRODUCT_SORTS,
  CATALOG_SORTS,
  DEFAULT_ADMIN_CATALOG_PAGE_SIZE,
  DEFAULT_CATALOG_PAGE_SIZE,
  adminCategoryInputSchema,
  adminProductFilterSchema,
  adminProductImageInputSchema,
  adminProductInputSchema,
  adminProductSortSchema,
  adminProductUpdateInputSchema,
  catalogSortSchema,
  categoryRowSchema,
  normalizeAdminCatalogQueryInput,
  normalizeCatalogQueryInput,
  parseEuroInputToCents,
  productImageRowSchema,
  productRowSchema,
  slugParamSchema,
  type AdminCatalogListingResult,
  type AdminCategoryInput,
  type AdminCategorySummary,
  type AdminProductDeleteResult,
  type AdminProductFilter,
  type AdminProductImageInput,
  type AdminProductImageItem,
  type AdminProductInput,
  type AdminProductListItem,
  type AdminProductSort,
  type AdminProductUpdateInput,
  type CatalogCategory,
  type CatalogListingResult,
  type CatalogProductDetail,
  type CatalogProductImage,
  type CatalogProductSummary,
  type CatalogSort,
  type HomeCatalogData,
} from './schema';

export {
  ADMIN_PRODUCT_FILTERS,
  ADMIN_PRODUCT_SORTS,
  CATALOG_SORTS,
  CatalogConflictError,
  DEFAULT_ADMIN_CATALOG_PAGE_SIZE,
  DEFAULT_CATALOG_PAGE_SIZE,
  adminCategoryInputSchema,
  adminProductFilterSchema,
  adminProductImageInputSchema,
  adminProductInputSchema,
  adminProductSortSchema,
  adminProductUpdateInputSchema,
  catalogSortSchema,
  categoryRowSchema,
  normalizeAdminCatalogQueryInput,
  normalizeCatalogQueryInput,
  parseEuroInputToCents,
  productImageRowSchema,
  productRowSchema,
  slugParamSchema,
};

export type {
  AdminCatalogListingResult,
  AdminCategoryInput,
  AdminCategorySummary,
  AdminProductDeleteResult,
  AdminProductFilter,
  AdminProductImageInput,
  AdminProductImageItem,
  AdminProductInput,
  AdminProductListItem,
  AdminProductSort,
  AdminProductUpdateInput,
  AdminProductWithRelationsRecord,
  CatalogCategory,
  CatalogListingResult,
  CatalogProductDetail,
  CatalogProductImage,
  CatalogProductSummary,
  CatalogRepository,
  CatalogSort,
  FindActiveProductsParams,
  HomeCatalogData,
  ProductWithRelationsRecord,
};

function toCatalogCategory(row: CategoryRow): CatalogCategory | null {
  const parsed = categoryRowSchema.safeParse(row);
  if (!parsed.success || !parsed.data.isActive) {
    return null;
  }
  return {
    id: parsed.data.id,
    slug: parsed.data.slug,
    name: parsed.data.name,
    description: parsed.data.description,
    sortOrder: parsed.data.sortOrder,
  };
}

function toCatalogImages(rows: readonly ProductImageRow[], productTitle: string): CatalogProductImage[] {
  const valid: CatalogProductImage[] = [];
  for (const row of rows) {
    const parsed = productImageRowSchema.safeParse(row);
    if (!parsed.success) {
      continue;
    }
    const url = resolveMediaUrl(parsed.data.r2Key);
    if (!url) {
      continue;
    }
    valid.push({
      id: parsed.data.id,
      url,
      altText: parsed.data.isDecorative ? '' : (parsed.data.altText ?? productTitle),
      isDecorative: parsed.data.isDecorative,
      isPrimary: parsed.data.isPrimary,
      isHoverAlt: parsed.data.isHoverAlt,
      sortOrder: parsed.data.sortOrder,
    });
  }

  return valid.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) {
      return a.isPrimary ? -1 : 1;
    }
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.id.localeCompare(b.id);
  });
}

function toAdminImages(rows: readonly ProductImageRow[]): AdminProductImageItem[] {
  return [...rows]
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) {
        return a.isPrimary ? -1 : 1;
      }
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }
      return a.id.localeCompare(b.id);
    })
    .map((row) => ({
      id: row.id,
      r2Key: row.r2Key,
      url: resolveMediaUrl(row.r2Key),
      altText: row.isDecorative ? '' : (row.altText ?? ''),
      isDecorative: row.isDecorative,
      isPrimary: row.isPrimary,
      isHoverAlt: row.isHoverAlt,
      sortOrder: row.sortOrder,
    }));
}

function mapProductSummary(
  product: ProductRow,
  images: CatalogProductImage[],
  categories: CatalogCategory[],
  availability: ProductAvailabilityResult,
): CatalogProductSummary {
  const primaryImage = images.find((img) => img.isPrimary) ?? images[0] ?? null;
  const hoverImage =
    images.find((img) => img.isHoverAlt && img.id !== primaryImage?.id) ?? null;

  return {
    id: product.id,
    slug: product.slug,
    sku: product.sku,
    title: product.title,
    subtitle: product.subtitle,
    priceCents: product.priceCents,
    compareAtPriceCents: product.compareAtPriceCents,
    weightGrams: product.weightGrams,
    shippingFormat: product.shippingFormat,
    saleMode: product.saleMode,
    primaryImage,
    hoverImage,
    categories,
    availability,
  };
}

function normalizeAdminProductImages(
  images: readonly AdminProductImageInput[],
): AdminProductImageInput[] {
  if (images.length === 0) {
    return [];
  }

  let primaryIdx = images.findIndex((img) => img.isPrimary);
  if (primaryIdx === -1) {
    primaryIdx = 0;
  }

  const hoverIdx = images.findIndex((img, idx) => img.isHoverAlt && idx !== primaryIdx);

  return images.map((img, index) => ({
    r2Key: img.r2Key.trim(),
    altText: img.isDecorative ? null : (img.altText?.trim() ?? null),
    isDecorative: img.isDecorative,
    isPrimary: index === primaryIdx,
    isHoverAlt: hoverIdx !== -1 && index === hoverIdx,
    sortOrder: index,
  }));
}

function zodErrorToActionResult<T>(issues: readonly { path: PropertyKey[]; message: string }[]): ActionResult<T> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map((part) => String(part)).join('.');
    if (key && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  const first = issues[0];
  const firstField = first?.path.map((part) => String(part)).join('.');
  return actionError('VALIDATION_ERROR', first?.message ?? 'Données invalides.', {
    ...(firstField ? { field: firstField } : {}),
    ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
  });
}

function sortAdminProducts(
  items: AdminProductListItem[],
  sort: AdminProductSort,
): AdminProductListItem[] {
  return [...items].sort((a, b) => {
    switch (sort) {
      case 'titre-asc':
        return a.title.localeCompare(b.title, 'fr');
      case 'titre-desc':
        return b.title.localeCompare(a.title, 'fr');
      case 'prix-asc':
        return a.priceCents - b.priceCents || a.title.localeCompare(b.title, 'fr');
      case 'prix-desc':
        return b.priceCents - a.priceCents || a.title.localeCompare(b.title, 'fr');
      case 'stock-asc':
        return (
          a.availability.availableForSale - b.availability.availableForSale ||
          a.title.localeCompare(b.title, 'fr')
        );
      case 'stock-desc':
        return (
          b.availability.availableForSale - a.availability.availableForSale ||
          a.title.localeCompare(b.title, 'fr')
        );
      case 'ordre':
      default:
        return a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, 'fr');
    }
  });
}

export interface CatalogModule {
  listActiveCategories(): Promise<CatalogCategory[]>;
  getHomeCatalog(limit?: number): Promise<HomeCatalogData>;
  getCollectionCatalog(input: {
    slug: string;
    q?: string | string[] | undefined;
    tri?: string | string[] | undefined;
    page?: string | string[] | number | undefined;
    pageSize?: number | undefined;
  }): Promise<CatalogListingResult | null>;
  getProductBySlug(slug: string): Promise<CatalogProductDetail | null>;

  listAdminCatalog(input?: {
    filtre?: string | string[] | undefined;
    tri?: string | string[] | undefined;
    q?: string | string[] | undefined;
    page?: string | string[] | number | undefined;
    pageSize?: number | undefined;
  }): Promise<AdminCatalogListingResult>;
  createAdminCategory(rawInput: unknown): Promise<ActionResult<AdminCategorySummary>>;
  updateAdminCategory(
    id: string,
    rawInput: unknown,
  ): Promise<ActionResult<{ category: AdminCategorySummary; previousSlug: string }>>;
  deleteAdminCategory(id: string): Promise<ActionResult<{ slug: string }>>;
  createAdminProduct(
    rawInput: unknown,
  ): Promise<ActionResult<{ id: string; slug: string; categorySlugs: string[] }>>;
  updateAdminProduct(
    id: string,
    rawInput: unknown,
    adminUserId?: string | null,
  ): Promise<
    ActionResult<{
      id: string;
      slug: string;
      previousSlug: string;
      categorySlugs: string[];
    }>
  >;
  deleteAdminProduct(id: string): Promise<ActionResult<AdminProductDeleteResult>>;
}

/**
 * Catalog domain module adhering to AD-1 (zero direct infra imports).
 */
export function createCatalogModule(deps: {
  repository: CatalogRepository;
  inventory: InventoryModule;
  objectStorage?: ObjectStorage;
}): CatalogModule {
  function parseValidRecords(records: readonly ProductWithRelationsRecord[]): Array<{
    product: ProductRow;
    images: CatalogProductImage[];
    categories: CatalogCategory[];
  }> {
    const valid: Array<{
      product: ProductRow;
      images: CatalogProductImage[];
      categories: CatalogCategory[];
    }> = [];

    for (const record of records) {
      const parsedProduct = productRowSchema.safeParse(record.product);
      if (!parsedProduct.success) {
        console.warn('[catalog] skipped invalid product row');
        continue;
      }
      const p = parsedProduct.data;
      if (!p.isActive || p.deletedAt !== null) {
        continue;
      }

      const images = toCatalogImages(record.images, p.title);
      const cats = record.categories
        .map((c) => toCatalogCategory(c))
        .filter((c): c is CatalogCategory => c !== null)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      valid.push({
        product: p,
        images,
        categories: cats,
      });
    }

    return valid;
  }

  async function cleanupRemovedR2Keys(keys: readonly string[]): Promise<void> {
    if (!deps.objectStorage || keys.length === 0) {
      return;
    }
    const r2Keys = Array.from(new Set(keys)).filter((key) => isAllowedR2KeyPrefix(key));
    for (const key of r2Keys) {
      try {
        await deps.objectStorage.deleteObject(key);
      } catch (error) {
        console.warn(
          `[catalog] failed to delete replaced R2 object (${error instanceof Error ? error.name : 'unknown'})`,
        );
      }
    }
  }

  return {
    async listActiveCategories(): Promise<CatalogCategory[]> {
      try {
        const rows = await deps.repository.findActiveCategories();
        return rows
          .map((row) => toCatalogCategory(row))
          .filter((row): row is CatalogCategory => row !== null)
          .sort((a, b) => a.sortOrder - b.sortOrder);
      } catch {
        console.warn('[catalog] unable to list active categories');
        return [];
      }
    },

    async getHomeCatalog(limit = 8): Promise<HomeCatalogData> {
      try {
        const [categories, featuredRecords] = await Promise.all([
          this.listActiveCategories(),
          deps.repository.findFeaturedProducts(limit),
        ]);

        const parsedRecords = parseValidRecords(featuredRecords);
        const availabilityMap = await deps.inventory.getAvailabilityForProducts(
          parsedRecords.map((item) => item.product),
        );

        const products = parsedRecords
          .map((item) => {
            const availability = availabilityMap[item.product.id];
            if (!availability) {
              return null;
            }
            return mapProductSummary(item.product, item.images, item.categories, availability);
          })
          .filter((item): item is CatalogProductSummary => item !== null);

        return { categories, products };
      } catch {
        console.warn('[catalog] unable to load home catalog, returning empty fallback');
        return { categories: [], products: [] };
      }
    },

    async getCollectionCatalog(input): Promise<CatalogListingResult | null> {
      const slugCheck = slugParamSchema.safeParse(input.slug);
      if (!slugCheck.success) {
        return null;
      }

      const normalized = normalizeCatalogQueryInput({
        ...input,
        slug: slugCheck.data,
      });

      const activeCategories = await this.listActiveCategories();

      let activeCategory: CatalogCategory | null = null;
      if (normalized.slug !== 'toutes') {
        const categoryRow = await deps.repository.findActiveCategoryBySlug(normalized.slug);
        if (!categoryRow) {
          return null;
        }
        activeCategory = toCatalogCategory(categoryRow);
        if (!activeCategory) {
          return null;
        }
      }

      const firstFetchOffset = (normalized.page - 1) * normalized.pageSize;
      const firstResult = await deps.repository.findActiveProducts({
        categoryId: activeCategory?.id,
        searchQuery: normalized.query ?? undefined,
        sort: normalized.sort,
        limit: normalized.pageSize,
        offset: firstFetchOffset,
      });

      const totalItems = Math.max(0, firstResult.total);
      const totalPages = Math.max(1, Math.ceil(totalItems / normalized.pageSize));
      const effectivePage = normalized.page > totalPages ? 1 : normalized.page;

      const effectiveResult =
        effectivePage !== normalized.page && totalItems > 0
          ? await deps.repository.findActiveProducts({
              categoryId: activeCategory?.id,
              searchQuery: normalized.query ?? undefined,
              sort: normalized.sort,
              limit: normalized.pageSize,
              offset: 0,
            })
          : firstResult;

      const parsedRecords = parseValidRecords(effectiveResult.items);
      const availabilityMap = await deps.inventory.getAvailabilityForProducts(
        parsedRecords.map((item) => item.product),
      );

      const items = parsedRecords
        .map((item) => {
          const availability = availabilityMap[item.product.id];
          if (!availability) {
            return null;
          }
          return mapProductSummary(item.product, item.images, item.categories, availability);
        })
        .filter((item): item is CatalogProductSummary => item !== null);

      return {
        categories: activeCategories,
        activeCategory,
        activeCategorySlug: normalized.slug,
        query: normalized.query,
        sort: normalized.sort,
        page: effectivePage,
        pageSize: normalized.pageSize,
        totalItems,
        totalPages,
        items,
      };
    },

    async getProductBySlug(rawSlug: string): Promise<CatalogProductDetail | null> {
      const slugCheck = slugParamSchema.safeParse(rawSlug);
      if (!slugCheck.success) {
        return null;
      }

      const record = await deps.repository.findActiveProductBySlug(
        slugCheck.data.toLowerCase(),
      );
      if (!record) {
        return null;
      }

      const parsed = parseValidRecords([record]);
      const valid = parsed[0];
      if (!valid) {
        return null;
      }

      const availability = await deps.inventory.getAvailabilityForProduct(valid.product);
      const summary = mapProductSummary(
        valid.product,
        valid.images,
        valid.categories,
        availability,
      );

      return {
        ...summary,
        description: valid.product.description,
        images: valid.images,
      };
    },

    async listAdminCatalog(input = {}): Promise<AdminCatalogListingResult> {
      const normalized = normalizeAdminCatalogQueryInput(input);

      const dbStatusFilter: 'tous' | 'actifs' | 'inactifs' =
        normalized.filter === 'actifs' || normalized.filter === 'inactifs'
          ? normalized.filter
          : normalized.filter === 'seuil-bas' || normalized.filter === 'reservations'
            ? 'actifs'
            : 'tous';

      const [categoryEntries, rawProducts] = await Promise.all([
        deps.repository.findAllCategoriesWithProductCounts
          ? deps.repository.findAllCategoriesWithProductCounts()
          : Promise.resolve([]),
        deps.repository.findAdminProducts
          ? deps.repository.findAdminProducts({
              filter: dbStatusFilter,
              searchQuery: normalized.query,
            })
          : Promise.resolve([]),
      ]);

      const categories: AdminCategorySummary[] = categoryEntries.map((entry) => ({
        id: entry.category.id,
        slug: entry.category.slug,
        name: entry.category.name,
        description: entry.category.description,
        sortOrder: entry.category.sortOrder,
        isActive: entry.category.isActive,
        productCount: entry.productCount,
      }));

      const productIds = rawProducts.map((entry) => entry.product.id);
      const [availabilityMap, pendingOwedMap] = await Promise.all([
        deps.inventory.getAvailabilityForProducts(rawProducts.map((entry) => entry.product)),
        deps.inventory.getPendingPreorderOwedByProductIds(productIds),
      ]);

      const allMapped: AdminProductListItem[] = [];
      for (const entry of rawProducts) {
        const p = entry.product;
        const availability = availabilityMap[p.id];
        if (!availability) {
          continue;
        }

        if (
          normalized.filter === 'seuil-bas' &&
          availability.availableForSale > p.lowStockThreshold
        ) {
          continue;
        }
        if (normalized.filter === 'reservations' && availability.activeReserved <= 0) {
          continue;
        }

        allMapped.push({
          id: p.id,
          slug: p.slug,
          sku: p.sku,
          title: p.title,
          subtitle: p.subtitle,
          description: p.description,
          priceCents: p.priceCents,
          compareAtPriceCents: p.compareAtPriceCents,
          weightGrams: p.weightGrams,
          shippingFormat: p.shippingFormat,
          saleMode: p.saleMode,
          stockQuantity: p.stockQuantity,
          preorderQuota: p.preorderQuota,
          preorderSoldCount: p.preorderSoldCount,
          pendingPreorderOwedUnits: pendingOwedMap[p.id] ?? 0,
          preorderShipWindow: p.preorderShipWindow,
          lowStockThreshold: p.lowStockThreshold,
          isFeatured: p.isFeatured,
          isActive: p.isActive,
          sortOrder: p.sortOrder,
          hasOrderOrReservationRefs: entry.hasOrderOrReservationRefs,
          categoryIds: entry.categories.map((c) => c.id),
          categories: entry.categories.map((c) => ({
            id: c.id,
            slug: c.slug,
            name: c.name,
            isActive: c.isActive,
          })),
          images: toAdminImages(entry.images),
          availability,
        });
      }

      const sorted = sortAdminProducts(allMapped, normalized.sort);
      const totalItems = sorted.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / normalized.pageSize));
      const effectivePage = normalized.page > totalPages ? 1 : normalized.page;
      const offset = (effectivePage - 1) * normalized.pageSize;
      const items = sorted.slice(offset, offset + normalized.pageSize);

      return {
        categories,
        items,
        filter: normalized.filter,
        sort: normalized.sort,
        query: normalized.query,
        page: effectivePage,
        pageSize: normalized.pageSize,
        totalItems,
        totalPages,
      };
    },

    async createAdminCategory(rawInput: unknown): Promise<ActionResult<AdminCategorySummary>> {
      const parsed = adminCategoryInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return zodErrorToActionResult(parsed.error.issues);
      }
      if (!deps.repository.createCategory) {
        return actionError('INTERNAL_ERROR', 'Service catalogue indisponible.');
      }

      try {
        const created = await deps.repository.createCategory(parsed.data);
        return actionOk({
          id: created.id,
          slug: created.slug,
          name: created.name,
          description: created.description,
          sortOrder: created.sortOrder,
          isActive: created.isActive,
          productCount: 0,
        });
      } catch (error) {
        if (error instanceof CatalogConflictError) {
          return actionError('CONFLICT', error.message, { field: error.field });
        }
        console.error('[catalog] createAdminCategory failed');
        return actionError('INTERNAL_ERROR', 'Impossible de créer la catégorie.');
      }
    },

    async updateAdminCategory(
      id: string,
      rawInput: unknown,
    ): Promise<ActionResult<{ category: AdminCategorySummary; previousSlug: string }>> {
      const parsed = adminCategoryInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return zodErrorToActionResult(parsed.error.issues);
      }
      if (!deps.repository.updateCategory) {
        return actionError('INTERNAL_ERROR', 'Service catalogue indisponible.');
      }

      try {
        const updated = await deps.repository.updateCategory(id, parsed.data);
        if (!updated) {
          return actionError('NOT_FOUND', 'Catégorie introuvable.');
        }
        return actionOk({
          category: {
            id: updated.category.id,
            slug: updated.category.slug,
            name: updated.category.name,
            description: updated.category.description,
            sortOrder: updated.category.sortOrder,
            isActive: updated.category.isActive,
            productCount: 0,
          },
          previousSlug: updated.previousSlug,
        });
      } catch (error) {
        if (error instanceof CatalogConflictError) {
          return actionError('CONFLICT', error.message, { field: error.field });
        }
        console.error('[catalog] updateAdminCategory failed');
        return actionError('INTERNAL_ERROR', 'Impossible de mettre à jour la catégorie.');
      }
    },

    async deleteAdminCategory(id: string): Promise<ActionResult<{ slug: string }>> {
      if (!deps.repository.deleteCategory) {
        return actionError('INTERNAL_ERROR', 'Service catalogue indisponible.');
      }

      try {
        const deleted = await deps.repository.deleteCategory(id);
        if (!deleted) {
          return actionError('NOT_FOUND', 'Catégorie introuvable.');
        }
        return actionOk({ slug: deleted.slug });
      } catch {
        console.error('[catalog] deleteAdminCategory failed');
        return actionError('INTERNAL_ERROR', 'Impossible de supprimer la catégorie.');
      }
    },

    async createAdminProduct(
      rawInput: unknown,
    ): Promise<ActionResult<{ id: string; slug: string; categorySlugs: string[] }>> {
      const parsed = adminProductInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return zodErrorToActionResult(parsed.error.issues);
      }
      if (!deps.repository.createProduct) {
        return actionError('INTERNAL_ERROR', 'Service catalogue indisponible.');
      }

      const normalizedInput: AdminProductInput = {
        ...parsed.data,
        images: normalizeAdminProductImages(parsed.data.images),
      };

      try {
        const created = await deps.repository.createProduct(normalizedInput);
        const hydrated = deps.repository.findAdminProductById
          ? await deps.repository.findAdminProductById(created.id)
          : null;
        return actionOk({
          id: created.id,
          slug: created.slug,
          categorySlugs: hydrated?.categories.map((c) => c.slug) ?? [],
        });
      } catch (error) {
        if (error instanceof CatalogConflictError) {
          return actionError('CONFLICT', error.message, { field: error.field });
        }
        console.error('[catalog] createAdminProduct failed');
        return actionError('INTERNAL_ERROR', 'Impossible de créer le produit.');
      }
    },

    async updateAdminProduct(
      id: string,
      rawInput: unknown,
      adminUserId?: string | null,
    ): Promise<
      ActionResult<{
        id: string;
        slug: string;
        previousSlug: string;
        categorySlugs: string[];
      }>
    > {
      const parsed = adminProductUpdateInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return zodErrorToActionResult(parsed.error.issues);
      }
      if (!deps.repository.updateProduct) {
        return actionError('INTERNAL_ERROR', 'Service catalogue indisponible.');
      }

      const before = deps.repository.findAdminProductById
        ? await deps.repository.findAdminProductById(id)
        : null;

      const normalizedInput: AdminProductUpdateInput = {
        ...parsed.data,
        images: normalizeAdminProductImages(parsed.data.images),
      };

      try {
        const updated = await deps.repository.updateProduct(id, normalizedInput, { adminUserId });
        if (!updated) {
          return actionError('NOT_FOUND', 'Produit introuvable.');
        }

        // AD-8: Delete replaced R2 keys only AFTER DB commit succeeds.
        await cleanupRemovedR2Keys(updated.removedR2Keys);

        const after = deps.repository.findAdminProductById
          ? await deps.repository.findAdminProductById(id)
          : null;

        const categorySlugs = Array.from(
          new Set([
            ...(before?.categories.map((c) => c.slug) ?? []),
            ...(after?.categories.map((c) => c.slug) ?? []),
          ]),
        );

        return actionOk({
          id: updated.product.id,
          slug: updated.product.slug,
          previousSlug: updated.previousSlug,
          categorySlugs,
        });
      } catch (error) {
        if (error instanceof CatalogConflictError) {
          return actionError('CONFLICT', error.message, { field: error.field });
        }
        if (error instanceof InventoryGuardrailError) {
          return actionError(error.code, error.message, {
            ...(error.field ? { field: error.field } : {}),
          });
        }
        console.error('[catalog] updateAdminProduct failed');
        return actionError('INTERNAL_ERROR', 'Impossible de mettre à jour le produit.');
      }
    },

    async deleteAdminProduct(id: string): Promise<ActionResult<AdminProductDeleteResult>> {
      if (!deps.repository.deleteProduct) {
        return actionError('INTERNAL_ERROR', 'Service catalogue indisponible.');
      }

      try {
        const deleted = await deps.repository.deleteProduct(id);
        if (!deleted) {
          return actionError('NOT_FOUND', 'Produit introuvable.');
        }

        if (deleted.mode === 'hard_deleted' && deleted.deletedR2Keys.length > 0) {
          await cleanupRemovedR2Keys(deleted.deletedR2Keys);
        }

        return actionOk({
          mode: deleted.mode,
          slug: deleted.slug,
        });
      } catch {
        console.error('[catalog] deleteAdminProduct failed');
        return actionError('INTERNAL_ERROR', 'Impossible de supprimer le produit.');
      }
    },
  };
}
