import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  categories,
  orderItems,
  orders,
  productCategories,
  productImages,
  products,
  stockAdjustments,
  stockReservations,
  type CategoryRow,
  type ProductImageRow,
  type ProductRow,
} from '@/db/schema';
import {
  CatalogConflictError,
  type AdminCategoryInput,
  type AdminProductInput,
  type AdminProductUpdateInput,
  type AdminProductWithRelationsRecord,
  type CatalogRepository,
  type CatalogSort,
  type FindActiveProductsParams,
  type ProductWithRelationsRecord,
} from '@/modules/catalog';
import { computeProductAvailability, InventoryGuardrailError } from '@/modules/inventory';
import { getDb } from './index';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractPgUniqueViolation(error: unknown): { constraint: string } | null {
  let cursor: unknown = error;
  for (let depth = 0; depth < 5 && cursor && typeof cursor === 'object'; depth += 1) {
    const record = cursor as {
      code?: unknown;
      constraint_name?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (record.code === '23505') {
      const name =
        typeof record.constraint_name === 'string'
          ? record.constraint_name
          : typeof record.constraint === 'string'
            ? record.constraint
            : '';
      return { constraint: name };
    }
    cursor = record.cause;
  }
  return null;
}

function mapCatalogUniqueError(error: unknown): never {
  const unique = extractPgUniqueViolation(error);
  if (unique) {
    if (unique.constraint.includes('sku')) {
      throw new CatalogConflictError('sku', 'Ce code SKU est déjà utilisé par un autre produit.');
    }
    if (unique.constraint.includes('r2_key')) {
      throw new CatalogConflictError(
        'r2Key',
        'Cette clé média R2 est déjà associée à une autre image.',
      );
    }
    throw new CatalogConflictError('slug', 'Ce slug est déjà utilisé.');
  }
  throw error;
}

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

    async findAllCategoriesWithProductCounts(): Promise<
      Array<{ category: CategoryRow; productCount: number }>
    > {
      const db = getDb();
      if (!db) {
        return [];
      }

      const [categoryRows, countRows] = await Promise.all([
        db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)),
        db
          .select({
            categoryId: productCategories.categoryId,
            productCount: sql<number>`COUNT(DISTINCT ${products.id})::int`,
          })
          .from(productCategories)
          .innerJoin(products, eq(productCategories.productId, products.id))
          .where(isNull(products.deletedAt))
          .groupBy(productCategories.categoryId),
      ]);

      const countById = new Map<string, number>();
      for (const row of countRows) {
        countById.set(row.categoryId, Number(row.productCount) || 0);
      }

      return categoryRows.map((category) => ({
        category,
        productCount: countById.get(category.id) ?? 0,
      }));
    },

    async findAdminProducts(params: {
      filter?: 'tous' | 'actifs' | 'inactifs';
      searchQuery?: string | null;
    }): Promise<AdminProductWithRelationsRecord[]> {
      const db = getDb();
      if (!db) {
        return [];
      }

      const conditions: SQL[] = [isNull(products.deletedAt)];
      if (params.filter === 'actifs') {
        conditions.push(eq(products.isActive, true));
      } else if (params.filter === 'inactifs') {
        conditions.push(eq(products.isActive, false));
      }

      if (params.searchQuery && params.searchQuery.trim().length > 0) {
        const pattern = `%${escapeLikePattern(params.searchQuery.trim())}%`;
        const searchCond = or(
          ilike(products.title, pattern),
          ilike(products.sku, pattern),
          ilike(products.slug, pattern),
        );
        if (searchCond) {
          conditions.push(searchCond);
        }
      }

      const productRows = await db
        .select()
        .from(products)
        .where(and(...conditions))
        .orderBy(asc(products.sortOrder), asc(products.title));

      if (productRows.length === 0) {
        return [];
      }

      const productIds = productRows.map((p) => p.id);
      const [imageRows, categoryLinks, orderRefRows, reservationRefRows] = await Promise.all([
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
          .where(inArray(productCategories.productId, productIds))
          .orderBy(asc(categories.sortOrder), asc(categories.name)),
        db
          .selectDistinct({ productId: orderItems.productId })
          .from(orderItems)
          .where(inArray(orderItems.productId, productIds)),
        db
          .selectDistinct({ productId: stockReservations.productId })
          .from(stockReservations)
          .where(inArray(stockReservations.productId, productIds)),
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

      const refProductIds = new Set<string>();
      for (const row of orderRefRows) {
        if (row.productId) {
          refProductIds.add(row.productId);
        }
      }
      for (const row of reservationRefRows) {
        refProductIds.add(row.productId);
      }

      return productRows.map((product) => ({
        product,
        images: imagesByProduct.get(product.id) ?? [],
        categories: categoriesByProduct.get(product.id) ?? [],
        hasOrderOrReservationRefs: refProductIds.has(product.id),
      }));
    },

    async findAdminProductById(id: string): Promise<AdminProductWithRelationsRecord | null> {
      const db = getDb();
      if (!db || !UUID_REGEX.test(id)) {
        return null;
      }

      const [product] = await db
        .select()
        .from(products)
        .where(and(eq(products.id, id), isNull(products.deletedAt)))
        .limit(1);

      if (!product) {
        return null;
      }

      const [imageRows, categoryLinks, orderRefRows, reservationRefRows] = await Promise.all([
        db
          .select()
          .from(productImages)
          .where(eq(productImages.productId, product.id))
          .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder)),
        db
          .select({ category: categories })
          .from(productCategories)
          .innerJoin(categories, eq(productCategories.categoryId, categories.id))
          .where(eq(productCategories.productId, product.id))
          .orderBy(asc(categories.sortOrder), asc(categories.name)),
        db
          .select({ id: orderItems.id })
          .from(orderItems)
          .where(eq(orderItems.productId, product.id))
          .limit(1),
        db
          .select({ id: stockReservations.id })
          .from(stockReservations)
          .where(eq(stockReservations.productId, product.id))
          .limit(1),
      ]);

      return {
        product,
        images: imageRows,
        categories: categoryLinks.map((link) => link.category),
        hasOrderOrReservationRefs: orderRefRows.length > 0 || reservationRefRows.length > 0,
      };
    },

    async createCategory(input: AdminCategoryInput): Promise<CategoryRow> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      try {
        const [inserted] = await db
          .insert(categories)
          .values({
            slug: input.slug,
            name: input.name,
            description: input.description,
            sortOrder: input.sortOrder,
            isActive: input.isActive,
          })
          .returning();

        if (!inserted) {
          throw new Error('Failed to create category');
        }
        return inserted;
      } catch (error) {
        mapCatalogUniqueError(error);
      }
    },

    async updateCategory(
      id: string,
      input: AdminCategoryInput,
    ): Promise<{ category: CategoryRow; previousSlug: string } | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(id)) {
        return null;
      }

      try {
        return await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({ id: categories.id, slug: categories.slug })
            .from(categories)
            .where(eq(categories.id, id))
            .limit(1)
            .for('update');

          if (!existing) {
            return null;
          }

          const [updated] = await tx
            .update(categories)
            .set({
              slug: input.slug,
              name: input.name,
              description: input.description,
              sortOrder: input.sortOrder,
              isActive: input.isActive,
              updatedAt: new Date(),
            })
            .where(eq(categories.id, id))
            .returning();

          if (!updated) {
            return null;
          }
          return { category: updated, previousSlug: existing.slug };
        });
      } catch (error) {
        mapCatalogUniqueError(error);
      }
    },

    async deleteCategory(id: string): Promise<{ slug: string } | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(id)) {
        return null;
      }

      const [deleted] = await db
        .delete(categories)
        .where(eq(categories.id, id))
        .returning({ slug: categories.slug });

      return deleted ?? null;
    },

    async createProduct(input: AdminProductInput): Promise<ProductRow> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }

      try {
        return await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(products)
            .values({
              slug: input.slug,
              sku: input.sku,
              title: input.title,
              subtitle: input.subtitle,
              description: input.description,
              priceCents: input.priceCents,
              compareAtPriceCents: input.compareAtPriceCents,
              weightGrams: input.weightGrams,
              shippingFormat: input.shippingFormat,
              saleMode: input.saleMode,
              stockQuantity: input.stockQuantity,
              preorderQuota: input.preorderQuota,
              preorderSoldCount: 0,
              preorderShipWindow: input.preorderShipWindow,
              lowStockThreshold: input.lowStockThreshold,
              isFeatured: input.isFeatured,
              isActive: input.isActive,
              sortOrder: input.sortOrder,
            })
            .returning();

          if (!created) {
            throw new Error('Failed to create product');
          }

          if (input.categoryIds.length > 0) {
            const uniqueCategoryIds = Array.from(new Set(input.categoryIds));
            await tx.insert(productCategories).values(
              uniqueCategoryIds.map((categoryId, index) => ({
                productId: created.id,
                categoryId,
                sortOrder: index,
              })),
            );
          }

          if (input.images.length > 0) {
            await tx.insert(productImages).values(
              input.images.map((image, index) => ({
                productId: created.id,
                r2Key: image.r2Key,
                altText: image.isDecorative ? null : image.altText,
                isDecorative: image.isDecorative,
                isPrimary: image.isPrimary,
                isHoverAlt: image.isHoverAlt,
                sortOrder: image.sortOrder ?? index,
              })),
            );
          }

          return created;
        });
      } catch (error) {
        mapCatalogUniqueError(error);
      }
    },

    async updateProduct(
      id: string,
      input: AdminProductUpdateInput,
      options?: { adminUserId?: string | null },
    ): Promise<{
      product: ProductRow;
      previousSlug: string;
      removedR2Keys: string[];
    } | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(id)) {
        return null;
      }

      const now = new Date();
      const safeAdminUserId =
        options?.adminUserId && UUID_REGEX.test(options.adminUserId)
          ? options.adminUserId
          : null;

      try {
        return await db.transaction(async (tx) => {
          const [existing] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, id), isNull(products.deletedAt)))
            .limit(1)
            .for('update');

          if (!existing) {
            return null;
          }

          const nextSaleMode = input.saleMode ?? existing.saleMode;
          const nextStockQuantity = input.stockQuantity ?? existing.stockQuantity;
          const nextPreorderQuota = input.preorderQuota ?? existing.preorderQuota;
          const nextPreorderShipWindow =
            input.preorderShipWindow !== undefined
              ? input.preorderShipWindow
              : existing.preorderShipWindow;

          const stockChanged =
            input.stockQuantity !== undefined && input.stockQuantity !== existing.stockQuantity;
          const quotaChanged =
            input.preorderQuota !== undefined && input.preorderQuota !== existing.preorderQuota;
          const modeChanged =
            input.saleMode !== undefined && input.saleMode !== existing.saleMode;
          const classicPoolAffected =
            stockChanged || (modeChanged && nextSaleMode === 'CLASSIC');
          const preorderPoolAffected =
            quotaChanged || (modeChanged && nextSaleMode === 'PREORDER');

          if (stockChanged || quotaChanged || modeChanged) {
            const [owedRows, reservedRows] = await Promise.all([
              tx
                .select({
                  owedTotal: sql<number>`COALESCE(SUM(${orderItems.quantity}), 0)::int`,
                })
                .from(orderItems)
                .innerJoin(orders, eq(orderItems.orderId, orders.id))
                .where(
                  and(
                    eq(orderItems.productId, id),
                    eq(orderItems.reservedPool, 'PREORDER'),
                    eq(orders.status, 'PREORDER_PAID'),
                  ),
                ),
              tx
                .select({
                  reservedPool: stockReservations.reservedPool,
                  reservedTotal: sql<number>`COALESCE(SUM(${stockReservations.quantity}), 0)::int`,
                })
                .from(stockReservations)
                .where(
                  and(
                    eq(stockReservations.productId, id),
                    eq(stockReservations.status, 'RESERVED'),
                    gt(stockReservations.expiresAt, now),
                  ),
                )
                .groupBy(stockReservations.reservedPool),
            ]);

            const pendingPreorderOwed = Number(owedRows[0]?.owedTotal ?? 0) || 0;
            let activeClassicReserved = 0;
            let activePreorderReserved = 0;
            for (const row of reservedRows) {
              const qty = Number(row.reservedTotal) || 0;
              if (row.reservedPool === 'CLASSIC') {
                activeClassicReserved = qty;
              } else if (row.reservedPool === 'PREORDER') {
                activePreorderReserved = qty;
              }
            }

            if (classicPoolAffected && nextStockQuantity < activeClassicReserved) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'BELOW_ACTIVE_RESERVATIONS',
                `Stock insuffisant : plancher minimum de ${activeClassicReserved} unité(s) pour couvrir les réservations classiques actives.`,
                { floor: activeClassicReserved, field: 'stockQuantity' },
              );
            }

            if (preorderPoolAffected) {
              const committedPreorder = Math.max(existing.preorderSoldCount, pendingPreorderOwed);
              const minPreorderQuota = committedPreorder + activePreorderReserved;
              if (nextPreorderQuota < minPreorderQuota) {
                throw new InventoryGuardrailError(
                  'CONFLICT',
                  'BELOW_PREORDER_FLOOR',
                  `Le quota précommande ne peut pas être inférieur au plancher de ${minPreorderQuota} unité(s).`,
                  { floor: minPreorderQuota, field: 'preorderQuota' },
                );
              }
            }

            const prevAvailability = computeProductAvailability({
              saleMode: existing.saleMode,
              stockQuantity: existing.stockQuantity,
              preorderQuota: existing.preorderQuota,
              preorderSoldCount: existing.preorderSoldCount,
              preorderShipWindow: existing.preorderShipWindow,
              activeReservedQuantity:
                existing.saleMode === 'CLASSIC'
                  ? activeClassicReserved
                  : activePreorderReserved,
            });
            const nextAvailability = computeProductAvailability({
              saleMode: nextSaleMode,
              stockQuantity: nextStockQuantity,
              preorderQuota: nextPreorderQuota,
              preorderSoldCount: existing.preorderSoldCount,
              preorderShipWindow: nextPreorderShipWindow,
              activeReservedQuantity:
                nextSaleMode === 'CLASSIC' ? activeClassicReserved : activePreorderReserved,
            });

            if (
              prevAvailability.availableForSale > 0 &&
              nextAvailability.availableForSale === 0 &&
              !input.confirmZeroAvailable
            ) {
              throw new InventoryGuardrailError(
                'CONFLICT',
                'CONFIRM_ZERO_REQUIRED',
                `Ce changement fait passer le disponible à 0 (${nextAvailability.label}). Utilisez le panneau Stock & Précommande pour confirmer.`,
                { field: 'confirmZeroAvailable' },
              );
            }
          }

          const existingImages = await tx
            .select({ r2Key: productImages.r2Key })
            .from(productImages)
            .where(eq(productImages.productId, id));

          const [updated] = await tx
            .update(products)
            .set({
              slug: input.slug,
              sku: input.sku,
              title: input.title,
              subtitle: input.subtitle,
              description: input.description,
              priceCents: input.priceCents,
              compareAtPriceCents: input.compareAtPriceCents,
              weightGrams: input.weightGrams,
              shippingFormat: input.shippingFormat,
              saleMode: nextSaleMode,
              stockQuantity: nextStockQuantity,
              preorderQuota: nextPreorderQuota,
              preorderShipWindow: nextPreorderShipWindow,
              lowStockThreshold: input.lowStockThreshold,
              isFeatured: input.isFeatured,
              isActive: input.isActive,
              sortOrder: input.sortOrder,
              updatedAt: now,
            })
            .where(eq(products.id, id))
            .returning();

          if (!updated) {
            return null;
          }

          if (classicPoolAffected) {
            await tx.insert(stockAdjustments).values({
              productId: id,
              adminUserId: safeAdminUserId,
              saleMode: 'CLASSIC',
              delta: nextStockQuantity - existing.stockQuantity,
              reason: 'CATALOG_EDIT',
              batchLabel: null,
              createdAt: now,
            });
          }

          if (preorderPoolAffected) {
            await tx.insert(stockAdjustments).values({
              productId: id,
              adminUserId: safeAdminUserId,
              saleMode: 'PREORDER',
              delta: nextPreorderQuota - existing.preorderQuota,
              reason: 'CATALOG_EDIT',
              batchLabel: null,
              createdAt: now,
            });
          }

          await tx.delete(productCategories).where(eq(productCategories.productId, id));
          if (input.categoryIds.length > 0) {
            const uniqueCategoryIds = Array.from(new Set(input.categoryIds));
            await tx.insert(productCategories).values(
              uniqueCategoryIds.map((categoryId, index) => ({
                productId: id,
                categoryId,
                sortOrder: index,
              })),
            );
          }

          await tx.delete(productImages).where(eq(productImages.productId, id));
          if (input.images.length > 0) {
            await tx.insert(productImages).values(
              input.images.map((image, index) => ({
                productId: id,
                r2Key: image.r2Key,
                altText: image.isDecorative ? null : image.altText,
                isDecorative: image.isDecorative,
                isPrimary: image.isPrimary,
                isHoverAlt: image.isHoverAlt,
                sortOrder: image.sortOrder ?? index,
              })),
            );
          }

          const nextKeySet = new Set(input.images.map((img) => img.r2Key));
          const removedR2Keys = existingImages
            .map((img) => img.r2Key)
            .filter((key) => !nextKeySet.has(key));

          return {
            product: updated,
            previousSlug: existing.slug,
            removedR2Keys,
          };
        });
      } catch (error) {
        mapCatalogUniqueError(error);
      }
    },

    async deleteProduct(id: string): Promise<{
      mode: 'soft_deleted' | 'hard_deleted';
      slug: string;
      deletedR2Keys: string[];
    } | null> {
      const db = getDb();
      if (!db) {
        throw new Error('DATABASE_URL is not configured');
      }
      if (!UUID_REGEX.test(id)) {
        return null;
      }

      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: products.id, slug: products.slug })
          .from(products)
          .where(and(eq(products.id, id), isNull(products.deletedAt)))
          .limit(1)
          .for('update');

        if (!existing) {
          return null;
        }

        const [orderRefs, reservationRefs] = await Promise.all([
          tx
            .select({ id: orderItems.id })
            .from(orderItems)
            .where(eq(orderItems.productId, id))
            .limit(1),
          tx
            .select({ id: stockReservations.id })
            .from(stockReservations)
            .where(eq(stockReservations.productId, id))
            .limit(1),
        ]);

        if (orderRefs.length > 0 || reservationRefs.length > 0) {
          const now = new Date();
          await tx
            .update(products)
            .set({
              deletedAt: now,
              isActive: false,
              updatedAt: now,
            })
            .where(eq(products.id, id));

          return {
            mode: 'soft_deleted',
            slug: existing.slug,
            deletedR2Keys: [],
          };
        }

        const imageRows = await tx
          .select({ r2Key: productImages.r2Key })
          .from(productImages)
          .where(eq(productImages.productId, id));

        await tx.delete(products).where(eq(products.id, id));

        return {
          mode: 'hard_deleted',
          slug: existing.slug,
          deletedR2Keys: imageRows.map((row) => row.r2Key),
        };
      });
    },
  };
}
