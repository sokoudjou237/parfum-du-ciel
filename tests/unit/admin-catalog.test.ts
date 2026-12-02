import { createHash, randomUUID } from 'node:crypto';
import { eq, inArray, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  categories,
  checkoutIntents,
  orderItems,
  orders,
  productImages,
  products,
  stockReservations,
} from '@/db/schema';
import { createPgCatalogRepository, createPgInventoryRepository } from '@/infra/db';
import {
  adminCategoryInputSchema,
  adminProductInputSchema,
  createCatalogModule,
  parseEuroInputToCents,
} from '@/modules/catalog';
import { createInventoryModule } from '@/modules/inventory';
import type { ObjectStorage } from '@/ports';

describe('admin catalog Zod schemas & euro parsing', () => {
  it('parses French and dot decimal euro inputs into integer cents', () => {
    expect(parseEuroInputToCents('29,90')).toBe(2990);
    expect(parseEuroInputToCents('29.9')).toBe(2990);
    expect(parseEuroInputToCents('42')).toBe(4200);
    expect(parseEuroInputToCents('0,05')).toBe(5);
    expect(parseEuroInputToCents('')).toBeNull();
    expect(parseEuroInputToCents('abc')).toBeNull();
    expect(parseEuroInputToCents('12,345')).toBeNull();
  });

  it('requires altText for non-decorative images, rejects SVG and arbitrary CDN URLs', () => {
    const baseProduct = {
      title: 'Agenda 2027 Test',
      slug: 'agenda-2027-test',
      sku: 'AG-2027-TEST',
      subtitle: 'Sous-titre',
      description: 'Description complète',
      priceCents: 3200,
      compareAtPriceCents: 3600,
      weightGrams: 420,
      shippingFormat: 'STANDARD' as const,
      saleMode: 'CLASSIC' as const,
      stockQuantity: 10,
      preorderQuota: 0,
      preorderShipWindow: null,
      lowStockThreshold: 3,
      isFeatured: true,
      isActive: true,
      sortOrder: 0,
      categoryIds: [],
    };

    expect(
      adminProductInputSchema.safeParse({
        ...baseProduct,
        images: [
          {
            r2Key: 'products/2026/12/agenda.webp',
            altText: '',
            isDecorative: false,
            isPrimary: true,
            isHoverAlt: false,
            sortOrder: 0,
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      adminProductInputSchema.safeParse({
        ...baseProduct,
        images: [
          {
            r2Key: 'products/2026/12/agenda.webp',
            altText: null,
            isDecorative: true,
            isPrimary: true,
            isHoverAlt: false,
            sortOrder: 0,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      adminProductInputSchema.safeParse({
        ...baseProduct,
        images: [
          {
            r2Key: 'products/2026/12/vector.svg',
            altText: 'SVG interdit',
            isDecorative: false,
            isPrimary: true,
            isHoverAlt: false,
            sortOrder: 0,
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      adminProductInputSchema.safeParse({
        ...baseProduct,
        images: [
          {
            r2Key: 'https://cdn.example.com/arbitrary.jpg',
            altText: 'URL arbitraire interdite',
            isDecorative: false,
            isPrimary: true,
            isHoverAlt: false,
            sortOrder: 0,
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      adminProductInputSchema.safeParse({
        ...baseProduct,
        compareAtPriceCents: 2000,
        images: [],
      }).success,
    ).toBe(false);

    expect(
      adminCategoryInputSchema.safeParse({
        name: 'Agendas',
        slug: 'Slug Invalide',
        description: null,
        sortOrder: 0,
        isActive: true,
      }).success,
    ).toBe(false);
  });
});

async function canConnectPg(): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    return false;
  }
  const client = postgres(url, { max: 1, connect_timeout: 2 });
  try {
    await client`SELECT 1`;
    return true;
  } catch (error) {
    if (process.env.CI === 'true') {
      throw new Error(
        `CI requires PostgreSQL connectivity: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const pgReachable = await canConnectPg();

describe.skipIf(!pgReachable)('admin catalog CRUD, R2 cleanup & soft-delete (PostgreSQL)', () => {
  const runTag = `admcat42-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 4 });
  const db = drizzle(pgClient, { schema });
  const createdCategoryIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdIntentIds: string[] = [];

  const deleteObjectMock = vi.fn(async () => {});
  const objectStorageMock: ObjectStorage = {
    createPresignedUploadUrl: vi.fn(),
    deleteObject: deleteObjectMock,
    putPrivateObject: vi.fn(),
    getPrivateObjectStream: vi.fn(),
  };

  const inventory = createInventoryModule({
    repository: createPgInventoryRepository(),
  });
  const catalog = createCatalogModule({
    repository: createPgCatalogRepository(),
    inventory,
    objectStorage: objectStorageMock,
  });

  afterAll(async () => {
    try {
      if (createdOrderIds.length > 0) {
        await db.delete(orders).where(inArray(orders.id, createdOrderIds));
      }
      if (createdIntentIds.length > 0) {
        await db.delete(checkoutIntents).where(inArray(checkoutIntents.id, createdIntentIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      if (createdCategoryIds.length > 0) {
        await db.delete(categories).where(inArray(categories.id, createdCategoryIds));
      }
      await db.delete(products).where(like(products.slug, `${runTag}-%`));
      await db.delete(categories).where(like(categories.slug, `${runTag}-%`));
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  it('creates, updates, detects duplicate slug, and deletes categories', async () => {
    const catSlug = `${runTag}-cat`;
    const created = await catalog.createAdminCategory({
      name: `Catégorie ${runTag}`,
      slug: catSlug,
      description: 'Description catégorie',
      sortOrder: 1,
      isActive: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdCategoryIds.push(created.data.id);

    const dup = await catalog.createAdminCategory({
      name: 'Autre',
      slug: catSlug,
      description: null,
      sortOrder: 2,
      isActive: true,
    });
    expect(dup).toMatchObject({ ok: false, code: 'CONFLICT', field: 'slug' });

    const updated = await catalog.updateAdminCategory(created.data.id, {
      name: `Catégorie Maj ${runTag}`,
      slug: `${catSlug}-v2`,
      description: null,
      sortOrder: 5,
      isActive: true,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.data.previousSlug).toBe(catSlug);
      expect(updated.data.category.slug).toBe(`${catSlug}-v2`);
    }
  });

  it('creates a product, replaces its R2 image with deleteObject cleanup, and hard-deletes unused drafts with R2 keys', async () => {
    deleteObjectMock.mockClear();
    const prevR2Base = process.env.R2_PUBLIC_BASE_URL;
    process.env.R2_PUBLIC_BASE_URL = 'https://media.parfumduciel.fr';

    try {
      const slug = `${runTag}-draft`;
      const sku = `${runTag.toUpperCase()}-DRAFT`;
      const firstR2Key = `products/2026/12/${runTag}-first.webp`;
      const secondR2Key = `products/2026/12/${runTag}-second.webp`;

      const created = await catalog.createAdminProduct({
        title: `Brouillon ${runTag}`,
        slug,
        sku,
        subtitle: 'Sous-titre',
        description: 'Description détaillée',
        priceCents: 2800,
        compareAtPriceCents: 3200,
        weightGrams: 300,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 5,
        preorderQuota: 0,
        preorderShipWindow: null,
        lowStockThreshold: 2,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
        categoryIds: createdCategoryIds.slice(0, 1),
        images: [
          {
            r2Key: firstR2Key,
            altText: 'Couverture initiale',
            isDecorative: false,
            isPrimary: true,
            isHoverAlt: false,
            sortOrder: 0,
          },
        ],
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      createdProductIds.push(created.data.id);

      const publicDetail = await catalog.getProductBySlug(slug);
      expect(publicDetail?.title).toBe(`Brouillon ${runTag}`);
      expect(publicDetail?.primaryImage?.url).toBe(`https://media.parfumduciel.fr/${firstR2Key}`);

      // Replace image -> must update DB and call deleteObject on firstR2Key
      const updated = await catalog.updateAdminProduct(created.data.id, {
        title: `Brouillon Maj ${runTag}`,
        slug,
        sku,
        subtitle: null,
        description: 'Description mise à jour',
        priceCents: 2900,
        compareAtPriceCents: null,
        weightGrams: 300,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 2,
        preorderQuota: 0,
        preorderShipWindow: null,
        lowStockThreshold: 3,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
        categoryIds: createdCategoryIds.slice(0, 1),
        images: [
          {
            r2Key: secondR2Key,
            altText: 'Nouvelle couverture',
            isDecorative: false,
            isPrimary: true,
            isHoverAlt: false,
            sortOrder: 0,
          },
        ],
      });
      expect(updated.ok).toBe(true);
      expect(deleteObjectMock).toHaveBeenCalledTimes(1);
      expect(deleteObjectMock).toHaveBeenCalledWith(firstR2Key);

      // Verify low-stock filter + search in listAdminCatalog
      const listing = await catalog.listAdminCatalog({
        filtre: 'seuil-bas',
        q: runTag,
        pageSize: 10,
      });
      expect(listing.items.some((item) => item.id === created.data.id)).toBe(true);

      // Hard-delete unused draft -> deletes row & secondR2Key
      deleteObjectMock.mockClear();
      const deleted = await catalog.deleteAdminProduct(created.data.id);
      expect(deleted).toEqual({ ok: true, data: { mode: 'hard_deleted', slug } });
      expect(deleteObjectMock).toHaveBeenCalledTimes(1);
      expect(deleteObjectMock).toHaveBeenCalledWith(secondR2Key);

      const dbRows = await db.select().from(products).where(eq(products.id, created.data.id));
      expect(dbRows).toHaveLength(0);
    } finally {
      if (prevR2Base === undefined) {
        delete process.env.R2_PUBLIC_BASE_URL;
      } else {
        process.env.R2_PUBLIC_BASE_URL = prevR2Base;
      }
    }
  });

  it('soft-deletes products referenced by order_items or stock_reservations without deleting R2 keys and frees slug/sku', async () => {
    deleteObjectMock.mockClear();
    const slug = `${runTag}-ordered`;
    const sku = `${runTag.toUpperCase()}-ORDERED`;
    const r2Key = `products/2026/12/${runTag}-ordered.webp`;

    const created = await catalog.createAdminProduct({
      title: `Commandé ${runTag}`,
      slug,
      sku,
      subtitle: null,
      description: 'Produit vendu',
      priceCents: 3500,
      compareAtPriceCents: null,
      weightGrams: 400,
      shippingFormat: 'STANDARD',
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderShipWindow: null,
      lowStockThreshold: 2,
      isFeatured: false,
      isActive: true,
      sortOrder: 0,
      categoryIds: [],
      images: [
        {
          r2Key,
          altText: 'Couverture vendue',
          isDecorative: false,
          isPrimary: true,
          isHoverAlt: false,
          sortOrder: 0,
        },
      ],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdProductIds.push(created.data.id);

    const orderId = randomUUID();
    createdOrderIds.push(orderId);
    await db.insert(orders).values({
      id: orderId,
      orderNumber: `CMD-2026-${runTag.slice(-10).toUpperCase().padEnd(10, '1')}`,
      guestEmail: 'client@exemple.fr',
      status: 'PAID',
      orderType: 'CLASSIC',
      paymentIntentId: `pi_${runTag}_ord`,
      trackingTokenHash: createHash('sha256').update(`${runTag}-ord`).digest('hex'),
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 3500,
      totalTtcCents: 3500,
      totalHtCents: 3500,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      paidAt: new Date(),
      customerSnapshotJson: {
        email: 'client@exemple.fr',
        firstName: 'A',
        lastName: 'B',
        phone: null,
        addressLine1: '1 rue',
        addressLine2: null,
        postalCode: '31000',
        city: 'Toulouse',
        countryCode: 'FR',
        billingSameAsShipping: true,
        billingFullName: null,
        billingAddressLine1: null,
        billingPostalCode: null,
        billingCity: null,
        billingCountryCode: null,
      },
      shippingSnapshotJson: { label: 'Retrait Toulouse' } as never,
      pricingSnapshotJson: {} as never,
    });

    await db.insert(orderItems).values({
      orderId,
      productId: created.data.id,
      slug,
      sku,
      title: `Commandé ${runTag}`,
      unitPriceCents: 3500,
      quantity: 1,
      reservedPool: 'CLASSIC',
      weightGrams: 400,
      shippingFormat: 'STANDARD',
      lineSubtotalCents: 3500,
      lineTotalCents: 3500,
    });

    const deleted = await catalog.deleteAdminProduct(created.data.id);
    expect(deleted).toEqual({ ok: true, data: { mode: 'soft_deleted', slug } });
    expect(deleteObjectMock).not.toHaveBeenCalled();

    const [row] = await db.select().from(products).where(eq(products.id, created.data.id));
    expect(row?.deletedAt).not.toBeNull();
    expect(row?.isActive).toBe(false);
    expect(await catalog.getProductBySlug(slug)).toBeNull();

    // Also test soft-delete on stock_reservations reference + reusing the same slug/sku
    const reused = await catalog.createAdminProduct({
      title: `Réservé ${runTag}`,
      slug,
      sku,
      subtitle: null,
      description: 'Produit réservé',
      priceCents: 3500,
      compareAtPriceCents: null,
      weightGrams: 400,
      shippingFormat: 'STANDARD',
      saleMode: 'CLASSIC',
      stockQuantity: 5,
      preorderQuota: 0,
      preorderShipWindow: null,
      lowStockThreshold: 2,
      isFeatured: false,
      isActive: true,
      sortOrder: 0,
      categoryIds: [],
      images: [],
    });
    expect(reused.ok).toBe(true);
    if (!reused.ok) return;
    createdProductIds.push(reused.data.id);

    const intentId = randomUUID();
    createdIntentIds.push(intentId);
    const now = new Date();
    await db.insert(checkoutIntents).values({
      id: intentId,
      checkoutSessionTokenHash: createHash('sha256').update(`${runTag}-res`).digest('hex'),
      recoveryTokenHash: createHash('sha256').update(`${runTag}-rec`).digest('hex'),
      guestEmail: 'res@exemple.fr',
      customerKeyHash: 'k',
      status: 'PAYMENT_CREATED',
      orderType: 'CLASSIC',
      cgvAcceptedAt: now,
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 3500,
      totalTtcCents: 3500,
      totalHtCents: 3500,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      itemsSnapshotJson: [],
      customerSnapshotJson: {
        email: 'res@exemple.fr',
        firstName: 'A',
        lastName: 'B',
        phone: null,
        addressLine1: '1 rue',
        addressLine2: null,
        postalCode: '31000',
        city: 'Toulouse',
        countryCode: 'FR',
        billingSameAsShipping: true,
        billingFullName: null,
        billingAddressLine1: null,
        billingPostalCode: null,
        billingCity: null,
        billingCountryCode: null,
      },
      shippingSnapshotJson: { label: 'Retrait Toulouse' } as never,
      pricingSnapshotJson: {} as never,
      expiresAt: new Date(now.getTime() + 600_000),
    });

    await db.insert(stockReservations).values({
      checkoutIntentId: intentId,
      productId: reused.data.id,
      checkoutSessionTokenHash: createHash('sha256').update(`${runTag}-res`).digest('hex'),
      reservedPool: 'CLASSIC',
      quantity: 1,
      status: 'RESERVED',
      expiresAt: new Date(now.getTime() + 600_000),
    });

    const deletedRes = await catalog.deleteAdminProduct(reused.data.id);
    expect(deletedRes).toEqual({ ok: true, data: { mode: 'soft_deleted', slug } });
    const imgs = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, created.data.id));
    expect(imgs).toHaveLength(1);
  });
});
