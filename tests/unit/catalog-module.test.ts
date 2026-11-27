import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CATALOG_CATEGORIES,
  DEFAULT_CATALOG_PRODUCTS,
} from '@/db/catalog-defaults';
import type { CategoryRow, ProductImageRow, ProductRow } from '@/db/schema';
import { formatEuroCents, formatWeightGrams } from '@/lib/format';
import { CACHE_TAGS } from '@/lib/cache-tags';
import {
  createCatalogModule,
  normalizeCatalogQueryInput,
  type CatalogRepository,
  type ProductWithRelationsRecord,
} from '@/modules/catalog';
import { createInventoryModule } from '@/modules/inventory';

const ROOT = path.resolve(__dirname, '../..');

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

function makeCategoryRow(overrides: Partial<CategoryRow> = {}): CategoryRow {
  return {
    id: 'cat-1',
    slug: 'agendas-2027',
    name: 'Agendas 2027',
    description: 'Agendas illustrés 2027',
    sortOrder: 1,
    isActive: true,
    createdAt: new Date('2026-11-20T00:00:00Z'),
    updatedAt: new Date('2026-11-20T00:00:00Z'),
    ...overrides,
  };
}

function makeProductRow(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: 'prod-1',
    slug: 'agenda-2027-essentiel',
    sku: 'PDC-2027-AG-001',
    title: 'Agenda 2027 — L’Essentiel',
    subtitle: 'Semainier illustré',
    description: 'Description complète de l’agenda 2027.',
    priceCents: 3200,
    compareAtPriceCents: 3800,
    weightGrams: 420,
    shippingFormat: 'STANDARD',
    saleMode: 'PREORDER',
    stockQuantity: 0,
    preorderQuota: 80,
    preorderSoldCount: 18,
    preorderShipWindow: 'Expédition estimée mi-décembre 2026',
    lowStockThreshold: 5,
    isFeatured: true,
    isActive: true,
    sortOrder: 1,
    deletedAt: null,
    createdAt: new Date('2026-11-20T00:00:00Z'),
    updatedAt: new Date('2026-11-20T00:00:00Z'),
    ...overrides,
  };
}

function makeImageRow(overrides: Partial<ProductImageRow> = {}): ProductImageRow {
  return {
    id: 'img-1',
    productId: 'prod-1',
    r2Key: '/images/demo/agenda-essentiel-1.png',
    altText: 'Agenda 2027 couverture',
    isDecorative: false,
    isPrimary: true,
    isHoverAlt: false,
    sortOrder: 0,
    createdAt: new Date('2026-11-20T00:00:00Z'),
    ...overrides,
  };
}

function makeTestCatalog(options?: {
  categories?: CategoryRow[];
  records?: ProductWithRelationsRecord[];
  activeReserved?: Record<string, number>;
}) {
  const categories = options?.categories ?? [makeCategoryRow()];
  const records = options?.records ?? [
    {
      product: makeProductRow(),
      images: [
        makeImageRow(),
        makeImageRow({
          id: 'img-2',
          r2Key: '/images/demo/agenda-essentiel-2.png',
          altText: 'Vue intérieure',
          isPrimary: false,
          isHoverAlt: true,
          sortOrder: 1,
        }),
      ],
      categories,
    },
  ];

  const repository: CatalogRepository = {
    findActiveCategories: vi.fn().mockResolvedValue(categories),
    findActiveCategoryBySlug: vi.fn().mockImplementation(async (slug: string) => {
      return categories.find((c) => c.slug === slug && c.isActive) ?? null;
    }),
    findActiveProducts: vi.fn().mockImplementation(async ({ limit, offset }) => ({
      items: records.slice(offset, offset + limit),
      total: records.length,
    })),
    findFeaturedProducts: vi.fn().mockImplementation(async (limit) => records.slice(0, limit)),
    findActiveProductBySlug: vi.fn().mockImplementation(async (slug: string) => {
      const found = records.find(
        (r) => r.product.slug === slug && r.product.isActive && r.product.deletedAt === null,
      );
      return found ?? null;
    }),
  };

  const inventory = createInventoryModule({
    repository: {
      findActiveReservedByProductIds: vi.fn().mockResolvedValue(options?.activeReserved ?? {}),
    },
  });

  return {
    repository,
    mod: createCatalogModule({ repository, inventory }),
  };
}

describe('catalog module, schema constraints & formatting', () => {
  it('formats euro cents (tabular-ready fr-FR) and weights cleanly without float math in prices', () => {
    expect(formatEuroCents(3200).replace(/\s/g, ' ')).toBe('32,00 €');
    expect(formatEuroCents(0).replace(/\s/g, ' ')).toBe('0,00 €');
    expect(formatWeightGrams(420)).toBe('420 g');
    expect(formatWeightGrams(1250)).toBe('1,25 kg');
    expect(CACHE_TAGS.CATALOG_PRODUCTS).toBe('catalog-products');
    expect(CACHE_TAGS.catalogProduct('agenda-2027-essentiel')).toBe(
      'catalog-product:agenda-2027-essentiel',
    );
  });

  it('normalizes query parameters: invalid/huge page -> 1, invalid tri -> nouveautes, empty q -> null', () => {
    expect(
      normalizeCatalogQueryInput({
        slug: 'Toutes',
        q: '   ',
        tri: 'invalid-sort',
        page: '-3',
      }),
    ).toEqual({
      slug: 'toutes',
      query: null,
      sort: 'nouveautes',
      page: 1,
      pageSize: 12,
    });

    expect(
      normalizeCatalogQueryInput({
        slug: 'toutes',
        page: '9007199254740991',
      }),
    ).toEqual({
      slug: 'toutes',
      query: null,
      sort: 'nouveautes',
      page: 1,
      pageSize: 12,
    });

    expect(
      normalizeCatalogQueryInput({
        slug: 'toutes',
        page: 10001,
      }),
    ).toEqual({
      slug: 'toutes',
      query: null,
      sort: 'nouveautes',
      page: 1,
      pageSize: 12,
    });

    expect(
      normalizeCatalogQueryInput({
        slug: 'agendas-2027',
        q: 'agenda',
        tri: 'prix-asc',
        page: '2',
      }),
    ).toEqual({
      slug: 'agendas-2027',
      query: 'agenda',
      sort: 'prix-asc',
      page: 2,
      pageSize: 12,
    });
  });

  it('returns null (404 signal) for unknown category slug or soft-deleted / inactive product', async () => {
    const softDeleted = makeProductRow({
      id: 'prod-del',
      slug: 'ancien-agenda',
      deletedAt: new Date('2026-11-25T00:00:00Z'),
    });
    const inactive = makeProductRow({
      id: 'prod-off',
      slug: 'agenda-inactif',
      isActive: false,
    });

    const { mod } = makeTestCatalog({
      records: [
        { product: softDeleted, images: [], categories: [] },
        { product: inactive, images: [], categories: [] },
      ],
    });

    expect(await mod.getCollectionCatalog({ slug: 'inconnue' })).toBeNull();
    expect(await mod.getCollectionCatalog({ slug: '../etc/passwd' })).toBeNull();
    expect(await mod.getProductBySlug('ancien-agenda')).toBeNull();
    expect(await mod.getProductBySlug('agenda-inactif')).toBeNull();
    expect(await mod.getProductBySlug('inexistant')).toBeNull();
  });

  it('drops inactive or soft-deleted rows in parseValidRecords across getCollectionCatalog and getHomeCatalog', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const active = makeProductRow({ id: 'p-active', slug: 'actif' });
    const inactive = makeProductRow({ id: 'p-inactive', slug: 'inactif', isActive: false });
    const deleted = makeProductRow({
      id: 'p-deleted',
      slug: 'supprime',
      deletedAt: new Date('2026-11-25T00:00:00Z'),
    });

    const { mod } = makeTestCatalog({
      records: [
        { product: active, images: [makeImageRow({ productId: 'p-active' })], categories: [] },
        { product: inactive, images: [], categories: [] },
        { product: deleted, images: [], categories: [] },
      ],
    });

    const collection = await mod.getCollectionCatalog({ slug: 'toutes' });
    expect(collection?.items.map((item) => item.id)).toEqual(['p-active']);

    const home = await mod.getHomeCatalog();
    expect(home.products.map((item) => item.id)).toEqual(['p-active']);
    warnSpy.mockRestore();
  });

  it('handles multi-page pagination cleanly and skips second query when totalItems === 0', async () => {
    const multiRecords: ProductWithRelationsRecord[] = [
      { product: makeProductRow({ id: 'p-1', slug: 'p-1', title: 'Produit 1' }), images: [], categories: [] },
      { product: makeProductRow({ id: 'p-2', slug: 'p-2', title: 'Produit 2' }), images: [], categories: [] },
      { product: makeProductRow({ id: 'p-3', slug: 'p-3', title: 'Produit 3' }), images: [], categories: [] },
    ];
    const { mod: multiMod, repository: multiRepo } = makeTestCatalog({ records: multiRecords });

    const page2 = await multiMod.getCollectionCatalog({
      slug: 'toutes',
      page: '2',
      pageSize: 2,
    });
    expect(page2?.page).toBe(2);
    expect(page2?.totalPages).toBe(2);
    expect(page2?.totalItems).toBe(3);
    expect(page2?.items.map((i) => i.id)).toEqual(['p-3']);
    expect(multiRepo.findActiveProducts).toHaveBeenCalledTimes(1);
    expect(multiRepo.findActiveProducts).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 2, offset: 2 }),
    );

    const { mod: emptyMod, repository: emptyRepo } = makeTestCatalog({ records: [] });
    const emptyPage2 = await emptyMod.getCollectionCatalog({
      slug: 'toutes',
      page: '2',
      pageSize: 2,
    });
    expect(emptyPage2?.page).toBe(1);
    expect(emptyPage2?.totalItems).toBe(0);
    expect(emptyPage2?.totalPages).toBe(1);
    expect(emptyRepo.findActiveProducts).toHaveBeenCalledTimes(1);
  });

  it('resolves primary/hover images, availability and clamps out-of-range page back to page 1 when totalItems > 0', async () => {
    const { mod, repository } = makeTestCatalog();
    const listing = await mod.getCollectionCatalog({
      slug: 'toutes',
      page: '99',
      tri: 'prix-desc',
    });

    expect(listing).not.toBeNull();
    expect(listing?.page).toBe(1);
    expect(listing?.totalPages).toBe(1);
    expect(listing?.items).toHaveLength(1);
    expect(listing?.items[0]?.primaryImage?.url).toBe('/images/demo/agenda-essentiel-1.png');
    expect(listing?.items[0]?.hoverImage?.url).toBe('/images/demo/agenda-essentiel-2.png');
    expect(listing?.items[0]?.availability.status).toBe('PREORDER');
    expect(repository.findActiveProducts).toHaveBeenCalledTimes(2);
  });

  it('degrades silently on getHomeCatalog when repository fails', async () => {
    const repository: CatalogRepository = {
      findActiveCategories: vi.fn().mockRejectedValue(new Error('DB down')),
      findActiveCategoryBySlug: vi.fn().mockResolvedValue(null),
      findActiveProducts: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      findFeaturedProducts: vi.fn().mockRejectedValue(new Error('DB down')),
      findActiveProductBySlug: vi.fn().mockResolvedValue(null),
    };
    const inventory = createInventoryModule({
      repository: { findActiveReservedByProductIds: vi.fn().mockResolvedValue({}) },
    });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mod = createCatalogModule({ repository, inventory });

    const home = await mod.getHomeCatalog();
    expect(home).toEqual({ categories: [], products: [] });
    warnSpy.mockRestore();
  });

  it('verifies createPgCatalogRepository SQL filters/sorting/LIKE escaping and createPgInventoryRepository', async () => {
    const { PgDialect } = await import('drizzle-orm/pg-core');
    const dialect = new PgDialect();
    const { products } = await import('@/db/schema');

    const capturedWhereArgs: unknown[] = [];
    const capturedOrderArgs: unknown[][] = [];

    const makeChain = (rows: unknown[]) => {
      const chain = {
        from: vi.fn(() => chain),
        innerJoin: vi.fn(() => chain),
        where: vi.fn((arg: unknown) => {
          capturedWhereArgs.push(arg);
          return chain;
        }),
        orderBy: vi.fn((...args: unknown[]) => {
          capturedOrderArgs.push(args);
          return chain;
        }),
        limit: vi.fn(() => chain),
        offset: vi.fn(async () => rows),
        then: (resolve: (val: unknown) => void) => Promise.resolve(rows).then(resolve),
      };
      return chain;
    };

    const sampleProduct = makeProductRow();
    const hydrateQueue = [[], []]; // productImages, productCategories

    const fakeDb = {
      select: vi.fn((fields?: Record<string, unknown>) => {
        if (fields && 'one' in fields) {
          return makeChain([]);
        }
        if (fields && 'total' in fields) {
          return makeChain([{ total: 1 }]);
        }
        if (!fields) {
          return makeChain([sampleProduct]);
        }
        return makeChain(hydrateQueue.shift() ?? []);
      }),
    };

    vi.doMock('@/infra/db/index', async (importOriginal) => {
      const orig = await importOriginal<typeof import('@/infra/db/index')>();
      return {
        ...orig,
        getDb: vi.fn(() => fakeDb),
      };
    });

    const { createPgCatalogRepository } = await import('@/infra/db/catalog-repository');
    const { createPgInventoryRepository } = await import('@/infra/db/inventory-repository');

    const invRepo = createPgInventoryRepository();
    await expect(invRepo.findActiveReservedByProductIds(['prod-1'])).resolves.toEqual({});

    const catRepo = createPgCatalogRepository();
    const result = await catRepo.findActiveProducts({
      searchQuery: '100%_test\\q',
      sort: 'prix-asc',
      limit: 12,
      offset: 0,
    });

    expect(result.total).toBe(1);
    expect(result.items).toHaveLength(1);

    const compiledExistsWhere = dialect.sqlToQuery(
      capturedWhereArgs[0] as Parameters<typeof dialect.sqlToQuery>[0],
    );
    expect(compiledExistsWhere.sql).toContain('"categories"."is_active" =');
    expect(compiledExistsWhere.sql).toContain('"categories"."name" ilike');
    expect(compiledExistsWhere.sql).toContain('"categories"."slug" ilike');

    const compiledCountWhere = dialect.sqlToQuery(
      capturedWhereArgs[1] as Parameters<typeof dialect.sqlToQuery>[0],
    );
    expect(compiledCountWhere.sql).toContain('"products"."is_active" = $1');
    expect(compiledCountWhere.sql).toContain('"products"."deleted_at" is null');
    expect(compiledCountWhere.sql).toContain('"products"."title" ilike');
    expect(compiledCountWhere.sql).toContain('"products"."subtitle" ilike');
    expect(compiledCountWhere.sql).toContain('exists');
    expect(compiledCountWhere.params).toContain('%100\\%\\_test\\\\q%');

    // prix-asc orders first by priceCents asc
    expect(capturedOrderArgs[0]).toBeDefined();
    const firstOrderSql = dialect.sqlToQuery(
      capturedOrderArgs[0]![0] as Parameters<typeof dialect.sqlToQuery>[0],
    ).sql;
    expect(firstOrderSql).toContain(`"${products.priceCents.name}" asc`);
  });

  it('migration defines partial unique indexes WHERE deleted_at IS NULL and seed covers all 4 2027 cases with real PNGs', () => {
    const drizzleDir = path.join(ROOT, 'drizzle');
    const sqlFiles = fs.readdirSync(drizzleDir).filter((f) => f.endsWith('.sql'));
    const allSql = sqlFiles
      .map((f) => fs.readFileSync(path.join(drizzleDir, f), 'utf8'))
      .join('\n');

    expect(allSql).toContain('products_slug_active_uidx');
    expect(allSql).toContain('products_sku_active_uidx');
    expect(allSql).toContain('WHERE "products"."deleted_at" IS NULL');
    expect(allSql).toContain('product_images_r2_key_unique');

    expect(DEFAULT_CATALOG_CATEGORIES.length).toBeGreaterThanOrEqual(3);
    expect(DEFAULT_CATALOG_PRODUCTS).toHaveLength(4);
    expect(
      DEFAULT_CATALOG_PRODUCTS.some(
        (p) => p.saleMode === 'PREORDER' && p.compareAtPriceCents !== null,
      ),
    ).toBe(true);
    expect(
      DEFAULT_CATALOG_PRODUCTS.some(
        (p) => p.saleMode === 'CLASSIC' && p.stockQuantity > 0,
      ),
    ).toBe(true);
    expect(
      DEFAULT_CATALOG_PRODUCTS.some((p) => p.shippingFormat === 'GRAND_FORMAT'),
    ).toBe(true);
    expect(
      DEFAULT_CATALOG_PRODUCTS.some(
        (p) => p.saleMode === 'CLASSIC' && p.stockQuantity === 0,
      ),
    ).toBe(true);

    const seenKeys = new Set<string>();
    for (const product of DEFAULT_CATALOG_PRODUCTS) {
      for (const img of product.images) {
        expect(img.r2Key).not.toMatch(/\.svg$/i);
        expect(seenKeys.has(img.r2Key)).toBe(false);
        seenKeys.add(img.r2Key);
        const diskPath = path.join(ROOT, 'public', img.r2Key);
        expect(fs.existsSync(diskPath), `Missing demo image: ${diskPath}`).toBe(true);
      }
    }
  });
});
