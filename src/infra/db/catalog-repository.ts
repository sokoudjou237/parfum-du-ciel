import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  or,
  type SQL,
} from 'drizzle-orm';
import {
  categories,
  productCategories,
  productImages,
  products,
  type CategoryRow,
  type ProductImageRow,
  type ProductRow,
} from '@/db/schema';
import type {
  CatalogRepository,
  CatalogSort,
  FindActiveProductsParams,
  ProductWithRelationsRecord,
} from '@/modules/catalog';
import { getDb } from './index';

function escapeLikePattern(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function buildOrderBy(sort: CatalogSort) {
  switch (sort) {
    case 'prix-asc':
      return [asc(products.priceCents), asc(products.sortOrder), asc(products.id)];
    case 'prix-desc':
      return [desc(products.priceCents), asc(products.sortOrder), asc(products.id)];
    case 'nouveautes':
    default:
      return [asc(products.sortOrder), desc(products.createdAt), asc(products.id)];
  }
}

export function createPgCatalogRepository(): CatalogRepository {
  async function hydrateProducts(
    productRows: readonly ProductRow[],
  ): Promise<ProductWithRelationsRecord[]> {
    const db = getDb();
    if (!db || productRows.length === 0) {
      return [];
    }

    const productIds = productRows.map((p) => p.id);

    const [imageRows, categoryLinks] = await Promise.all([
      db
        .select()
        .from(productImages)
        .where(inArray(productImages.productId, productIds))
        .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder)),
      db
        .select({
          productId: productCategories.productId,
          category: categories,
        })
        .from(productCategories)
        .innerJoin(categories, eq(productCategories.categoryId, categories.id))
        .where(
          and(
            inArray(productCategories.productId, productIds),
            eq(categories.isActive, true),
          ),
        )
        .orderBy(asc(categories.sortOrder), asc(categories.name)),
    ]);

    const imagesByProduct = new Map<string, ProductImageRow[]>();
    for (const img of imageRows) {
      const list = imagesByProduct.get(img.productId) ?? [];
      list.push(img);
      imagesByProduct.set(img.productId, list);
    }

    const categoriesByProduct = new Map<string, CategoryRow[]>();
    for (const link of categoryLinks) {
      const list = categoriesByProduct.get(link.productId) ?? [];
      list.push(link.category);
      categoriesByProduct.set(link.productId, list);
    }

    return productRows.map((product) => ({
      product,
      images: imagesByProduct.get(product.id) ?? [],
      categories: categoriesByProduct.get(product.id) ?? [],
    }));
  }

  return {
    async findActiveCategories(): Promise<CategoryRow[]> {
      const db = getDb();
      if (!db) {
        return [];
      }

      return db
        .select()
        .from(categories)
        .where(eq(categories.isActive, true))
        .orderBy(asc(categories.sortOrder), asc(categories.name));
    },

    async findActiveCategoryBySlug(slug: string): Promise<CategoryRow | null> {
      const db = getDb();
      if (!db) {
        return null;
      }

      const rows = await db
        .select()
        .from(categories)
        .where(and(eq(categories.slug, slug), eq(categories.isActive, true)))
        .limit(1);

      return rows[0] ?? null;
    },

    async findActiveProducts(
      params: FindActiveProductsParams,
    ): Promise<{ items: ProductWithRelationsRecord[]; total: number }> {
      const db = getDb();
      if (!db) {
        return { items: [], total: 0 };
      }

      const conditions: SQL[] = [
        eq(products.isActive, true),
        isNull(products.deletedAt),
      ];

      if (params.categoryId) {
        const categoryId = params.categoryId;
        conditions.push(
          exists(
            db
              .select({ one: productCategories.productId })
              .from(productCategories)
              .where(
                and(
                  eq(productCategories.productId, products.id),
                  eq(productCategories.categoryId, categoryId),
                ),
              ),
          ),
        );
      }

      if (params.searchQuery && params.searchQuery.trim().length > 0) {
        const pattern = `%${escapeLikePattern(params.searchQuery.trim())}%`;
        const searchCondition = or(
          ilike(products.title, pattern),
          ilike(products.subtitle, pattern),
          exists(
            db
              .select({ one: productCategories.productId })
              .from(productCategories)
              .innerJoin(categories, eq(productCategories.categoryId, categories.id))
              .where(
                and(
                  eq(productCategories.productId, products.id),
                  eq(categories.isActive, true),
                  or(ilike(categories.name, pattern), ilike(categories.slug, pattern)),
                ),
              ),
          ),
        );
        if (searchCondition) {
          conditions.push(searchCondition);
        }
      }

      const whereClause = and(...conditions);

      const [totalRows, productRows] = await Promise.all([
        db.select({ total: count() }).from(products).where(whereClause),
        db
          .select()
          .from(products)
          .where(whereClause)
          .orderBy(...buildOrderBy(params.sort))
          .limit(params.limit)
          .offset(params.offset),
      ]);

      const total = Number(totalRows[0]?.total ?? 0);
      const items = await hydrateProducts(productRows);

      return { items, total };
    },

    async findFeaturedProducts(limit: number): Promise<ProductWithRelationsRecord[]> {
      const db = getDb();
      if (!db) {
        return [];
      }

      const productRows = await db
        .select()
        .from(products)
        .where(and(eq(products.isActive, true), isNull(products.deletedAt)))
        .orderBy(
          desc(products.isFeatured),
          asc(products.sortOrder),
          desc(products.createdAt),
          asc(products.id),
        )
        .limit(limit);

      return hydrateProducts(productRows);
    },

    async findActiveProductBySlug(slug: string): Promise<ProductWithRelationsRecord | null> {
      const db = getDb();
      if (!db) {
        return null;
      }

      const rows = await db
        .select()
        .from(products)
        .where(
          and(
            eq(products.slug, slug),
            eq(products.isActive, true),
            isNull(products.deletedAt),
          ),
        )
        .limit(1);

      const product = rows[0];
      if (!product) {
        return null;
      }

      const hydrated = await hydrateProducts([product]);
      return hydrated[0] ?? null;
    },
  };
}
