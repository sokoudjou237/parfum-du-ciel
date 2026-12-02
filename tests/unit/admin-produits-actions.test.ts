import { randomUUID } from 'node:crypto';
import { desc, eq, inArray, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import { products, stockAdjustments, users } from '@/db/schema';
import * as authMod from '@/lib/auth';
import {
  applyAdminStockOperationAction,
  createAdminCategoryAction,
  createAdminProductAction,
  deleteAdminCategoryAction,
  deleteAdminProductAction,
  getAdminProductInventoryAction,
  updateAdminCategoryAction,
  updateAdminProductAction,
} from '@/app/admin/(protected)/produits/actions';

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

describe('/admin/produits Server Actions auth guard (requireAdminAction)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated callers on all 8 actions with UNAUTHORIZED', async () => {
    const spy = vi.spyOn(authMod, 'getSessionUser').mockResolvedValue(null);
    const fakeId = randomUUID();

    const results = await Promise.all([
      createAdminProductAction({}),
      updateAdminProductAction(fakeId, {}),
      deleteAdminProductAction(fakeId),
      createAdminCategoryAction({}),
      updateAdminCategoryAction(fakeId, {}),
      deleteAdminCategoryAction(fakeId),
      getAdminProductInventoryAction(fakeId),
      applyAdminStockOperationAction({}),
    ]);

    expect(spy).toHaveBeenCalledTimes(8);
    for (const res of results) {
      expect(res).toMatchObject({ ok: false, code: 'UNAUTHORIZED' });
    }
  });

  it('rejects CUSTOMER callers on all 8 actions with FORBIDDEN', async () => {
    const spy = vi.spyOn(authMod, 'getSessionUser').mockResolvedValue({
      id: randomUUID(),
      name: 'Client',
      email: 'client@exemple.fr',
      role: 'CUSTOMER',
    });
    const fakeId = randomUUID();

    const results = await Promise.all([
      createAdminProductAction({}),
      updateAdminProductAction(fakeId, {}),
      deleteAdminProductAction(fakeId),
      createAdminCategoryAction({}),
      updateAdminCategoryAction(fakeId, {}),
      deleteAdminCategoryAction(fakeId),
      getAdminProductInventoryAction(fakeId),
      applyAdminStockOperationAction({}),
    ]);

    expect(spy).toHaveBeenCalledTimes(8);
    for (const res of results) {
      expect(res).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    }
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

describe.skipIf(!pgReachable)(
  '/admin/produits Server Actions adminUserId propagation through getContainer()',
  () => {
    const runTag = `admact43-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
    const pgClient = pgReachable ? postgres(process.env.DATABASE_URL!, { max: 4 }) : null;
    const db = pgClient ? drizzle(pgClient, { schema }) : null;
    const createdUserIds: string[] = [];
    const createdProductIds: string[] = [];

    beforeEach(() => {
      vi.restoreAllMocks();
    });

    afterAll(async () => {
      if (!db || !pgClient) {
        return;
      }
      try {
        if (createdProductIds.length > 0) {
          await db.delete(products).where(inArray(products.id, createdProductIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
        await db.delete(products).where(like(products.slug, `${runTag}-%`));
      } finally {
        await pgClient.end().catch(() => {});
      }
    });

    it('records auth.user.id in stock_adjustments.admin_user_id on updateAdminProductAction and applyAdminStockOperationAction', async () => {
      const adminId = randomUUID();
      const adminEmail = `${runTag}-admin@exemple.fr`;
      createdUserIds.push(adminId);

      await db!.insert(users).values({
        id: adminId,
        name: 'Claire Admin',
        email: adminEmail,
        emailVerified: true,
        role: 'ADMIN',
      });

      vi.spyOn(authMod, 'getSessionUser').mockResolvedValue({
        id: adminId,
        name: 'Claire Admin',
        email: adminEmail,
        role: 'ADMIN',
      });

      const slug = `${runTag}-prop`;
      const sku = `${runTag.toUpperCase()}-PROP`;
      const created = await createAdminProductAction({
        title: `Produit Propagation ${runTag}`,
        slug,
        sku,
        subtitle: null,
        description: 'Description',
        priceCents: 2800,
        compareAtPriceCents: null,
        weightGrams: 300,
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
        images: [],
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const productId = created.data.id;
      createdProductIds.push(productId);

      // 1. Direct stock operation propagates auth.user.id via getContainer().inventory
      const stockRes = await applyAdminStockOperationAction({
        operation: 'ADJUST_STOCK',
        productId,
        delta: 15,
        reason: 'ARRIVAL',
        batchLabel: 'Arrivage Action',
      });
      expect(stockRes.ok).toBe(true);

      // 2. Catalog product update changing stock propagates auth.user.id via getContainer().catalog
      const updateRes = await updateAdminProductAction(productId, {
        title: `Produit Propagation ${runTag} Maj`,
        slug,
        sku,
        subtitle: null,
        description: 'Description maj',
        priceCents: 2900,
        compareAtPriceCents: null,
        weightGrams: 300,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 30,
        preorderQuota: 0,
        preorderShipWindow: null,
        lowStockThreshold: 2,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
        categoryIds: [],
        images: [],
      });
      expect(updateRes.ok).toBe(true);

      const logs = await db!
        .select()
        .from(stockAdjustments)
        .where(eq(stockAdjustments.productId, productId))
        .orderBy(desc(stockAdjustments.createdAt), desc(stockAdjustments.id));

      expect(logs).toHaveLength(2);
      expect(logs[0]).toMatchObject({
        adminUserId: adminId,
        saleMode: 'CLASSIC',
        delta: 5,
        reason: 'CATALOG_EDIT',
      });
      expect(logs[1]).toMatchObject({
        adminUserId: adminId,
        saleMode: 'CLASSIC',
        delta: 15,
        reason: 'ARRIVAL',
        batchLabel: 'Arrivage Action',
      });
    });
  },
);
