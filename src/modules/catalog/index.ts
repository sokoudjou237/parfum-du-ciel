import type { CategoryRow, ProductImageRow, ProductRow } from '@/db/schema';
import { resolveMediaUrl } from '@/lib/media-url';
import type { InventoryModule, ProductAvailabilityResult } from '@/modules/inventory';
import type {
  CatalogRepository,
  FindActiveProductsParams,
  ProductWithRelationsRecord,
} from './repository';
import {
  CATALOG_SORTS,
  DEFAULT_CATALOG_PAGE_SIZE,
  catalogSortSchema,
  categoryRowSchema,
  normalizeCatalogQueryInput,
  productImageRowSchema,
  productRowSchema,
  slugParamSchema,
  type CatalogCategory,
  type CatalogListingResult,
  type CatalogProductDetail,
  type CatalogProductImage,
  type CatalogProductSummary,
  type CatalogSort,
  type HomeCatalogData,
} from './schema';

export {
  CATALOG_SORTS,
  DEFAULT_CATALOG_PAGE_SIZE,
  catalogSortSchema,
  categoryRowSchema,
  normalizeCatalogQueryInput,
  productImageRowSchema,
  productRowSchema,
  slugParamSchema,
};

export type {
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
}

/**
 * Catalog domain module adhering to AD-1 (zero direct infra imports).
 */
export function createCatalogModule(deps: {
  repository: CatalogRepository;
  inventory: InventoryModule;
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
  };
}
