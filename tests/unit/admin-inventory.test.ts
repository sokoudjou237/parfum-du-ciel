import { createHash, randomUUID } from 'node:crypto';
import { desc, eq, inArray, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import {
  checkoutIntents,
  orderItems,
  orders,
  products,
  stockAdjustments,
  stockReservations,
  users,
} from '@/db/schema';
import { createPgCatalogRepository, createPgInventoryRepository } from '@/infra/db';
import { adminProductInputSchema, createCatalogModule } from '@/modules/catalog';
import {
  adjustStockOperationSchema,
  adminStockOperationSchema,
  computeFreeSurplusFromArrival,
  createInventoryModule,
} from '@/modules/inventory';

describe('admin inventory Zod schemas & surplus helper', () => {
  it('computes free surplus from physical arrival minus PREORDER_PAID owed units', () => {
    expect(computeFreeSurplusFromArrival(100, 80)).toBe(20);
    expect(computeFreeSurplusFromArrival(80, 80)).toBe(0);
    expect(computeFreeSurplusFromArrival(50, 80)).toBe(0);
    expect(computeFreeSurplusFromArrival(-10, 5)).toBe(0);
  });

  it('validates the 4 stock operations and rejects delta=0, floats, negative ARRIVAL, and empty ship window', () => {
    const productId = randomUUID();

    expect(
      adminStockOperationSchema.safeParse({
        operation: 'ADJUST_STOCK',
        productId,
        delta: 0,
        reason: 'ARRIVAL',
        batchLabel: 'Vague bateau #2',
      }).success,
    ).toBe(false);

    expect(
      adminStockOperationSchema.safeParse({
        operation: 'ADJUST_STOCK',
        productId,
        delta: 12.5,
        reason: 'ARRIVAL',
        batchLabel: 'Vague bateau #2',
      }).success,
    ).toBe(false);

    expect(
      adjustStockOperationSchema.safeParse({
        operation: 'ADJUST_STOCK',
        productId,
        delta: -5,
        reason: 'ARRIVAL',
        batchLabel: 'Arrivage invalide',
      }).success,
    ).toBe(false);

    expect(
      adjustStockOperationSchema.safeParse({
        operation: 'ADJUST_STOCK',
        productId,
        delta: -5,
        reason: 'ADJUSTMENT',
        batchLabel: 'Correction inventaire',
      }).success,
    ).toBe(true);

    expect(
      adminStockOperationSchema.safeParse({
        operation: 'ADJUST_STOCK',
        productId,
        delta: 200,
        reason: 'ARRIVAL',
        batchLabel: 'Vague bateau #2',
      }).success,
    ).toBe(true);

    expect(
      adminStockOperationSchema.safeParse({
        operation: 'UPDATE_PREORDER',
        productId,
        preorderQuota: 300,
        preorderShipWindow: '   ',
        batchLabel: 'Prévente 2027',
      }).success,
    ).toBe(false);

    expect(
      adminStockOperationSchema.safeParse({
        operation: 'SWITCH_TO_CLASSIC',
        productId,
        freeSurplusStock: 20,
        batchLabel: 'Vague avion #1',
      }).success,
    ).toBe(true);

    expect(
      adminStockOperationSchema.safeParse({
        operation: 'SWITCH_TO_PREORDER',
        productId,
        preorderQuota: 120,
        preorderShipWindow: 'Expédition nov. 2026',
        batchLabel: 'Prévente 2027',
      }).success,
    ).toBe(true);
  });

  it('requires non-empty preorderShipWindow in adminProductInputSchema when saleMode is PREORDER', () => {
    const base = {
      title: 'Agenda Préco',
      slug: 'agenda-preco',
      sku: 'AG-PRECO-1',
      subtitle: null,
      description: 'Description',
      priceCents: 3200,
      compareAtPriceCents: null,
      weightGrams: 400,
      shippingFormat: 'STANDARD' as const,
      saleMode: 'PREORDER' as const,
      stockQuantity: 0,
      preorderQuota: 100,
      lowStockThreshold: 3,
      isFeatured: false,
      isActive: true,
      sortOrder: 0,
      categoryIds: [],
      images: [],
    };

    expect(adminProductInputSchema.safeParse({ ...base, preorderShipWindow: null }).success).toBe(
      false,
    );
    expect(adminProductInputSchema.safeParse({ ...base, preorderShipWindow: '   ' }).success).toBe(
      false,
    );
    expect(
      adminProductInputSchema.safeParse({
        ...base,
        preorderShipWindow: 'Expédition nov. 2026',
      }).success,
    ).toBe(true);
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

describe.skipIf(!pgReachable)('admin inventory guardrails, arrivals & mode switches (PostgreSQL)', () => {
  const runTag = `adminv43-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const pgClient = pgReachable ? postgres(process.env.DATABASE_URL!, { max: 4 }) : null;
  const db = pgClient ? drizzle(pgClient, { schema }) : null;

  const createdUserIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdIntentIds: string[] = [];

  const invRepo = createPgInventoryRepository();
  const inventory = createInventoryModule({ repository: invRepo });
  const catalog = createCatalogModule({
    repository: createPgCatalogRepository(),
    inventory,
  });

  async function seedAdminUser(): Promise<string> {
    const adminId = randomUUID();
    createdUserIds.push(adminId);
    await db!.insert(users).values({
      id: adminId,
      name: 'Claire Admin',
      email: `${runTag}-${adminId.slice(0, 6)}@exemple.fr`,
      emailVerified: true,
      role: 'ADMIN',
    });
    return adminId;
  }

  async function seedOrderWithItem(params: {
    productId: string;
    slug: string;
    sku: string;
    qty: number;
    status: 'PREORDER_PAID' | 'PAID' | 'SHIPPED' | 'REFUNDED';
    reservedPool: 'PREORDER' | 'CLASSIC';
  }) {
    const orderId = randomUUID();
    createdOrderIds.push(orderId);
    await db!.insert(orders).values({
      id: orderId,
      orderNumber: `CMD-2026-${orderId.slice(0, 8).toUpperCase()}`,
      guestEmail: 'client@exemple.fr',
      status: params.status,
      orderType: params.reservedPool === 'PREORDER' ? 'PREORDER' : 'CLASSIC',
      consolidatedShipWindow: 'Expédition nov. 2026',
      paymentIntentId: `pi_${runTag}_${orderId.slice(0, 8)}`,
      trackingTokenHash: createHash('sha256').update(`${runTag}-${orderId}`).digest('hex'),
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 3200 * params.qty,
      totalTtcCents: 3200 * params.qty,
      totalHtCents: 3200 * params.qty,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      paidAt: new Date(),
      customerSnapshotJson: {
        email: 'client@exemple.fr',
        firstName: 'Marie',
        lastName: 'Test',
        phone: null,
        addressLine1: '1 rue de la Paix',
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
    await db!.insert(orderItems).values({
      orderId,
      productId: params.productId,
      slug: params.slug,
      sku: params.sku,
      title: `Agenda ${runTag}`,
      unitPriceCents: 3200,
      quantity: params.qty,
      reservedPool: params.reservedPool,
      shipWindow: 'Expédition nov. 2026',
      weightGrams: 400,
      shippingFormat: 'STANDARD',
      lineSubtotalCents: 3200 * params.qty,
      lineTotalCents: 3200 * params.qty,
    });
  }

  async function seedReservation(
    productId: string,
    pool: 'CLASSIC' | 'PREORDER',
    qty: number,
    expiresOffsetMs = 600_000,
  ): Promise<string> {
    const intentId = randomUUID();
    createdIntentIds.push(intentId);
    const now = new Date();
    const sessionHash = createHash('sha256').update(`${runTag}-s-${intentId}`).digest('hex');

    await db!.insert(checkoutIntents).values({
      id: intentId,
      checkoutSessionTokenHash: sessionHash,
      recoveryTokenHash: createHash('sha256').update(`${runTag}-r-${intentId}`).digest('hex'),
      guestEmail: 'res3ds@exemple.fr',
      customerKeyHash: 'k',
      status: 'PAYMENT_CREATED',
      orderType: pool === 'PREORDER' ? 'PREORDER' : 'CLASSIC',
      cgvAcceptedAt: now,
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 3200 * qty,
      totalTtcCents: 3200 * qty,
      totalHtCents: 3200 * qty,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      itemsSnapshotJson: [],
      customerSnapshotJson: {
        email: 'res3ds@exemple.fr',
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
      expiresAt: new Date(now.getTime() + expiresOffsetMs),
    });

    const [resRow] = await db!
      .insert(stockReservations)
      .values({
        checkoutIntentId: intentId,
        productId,
        checkoutSessionTokenHash: sessionHash,
        reservedPool: pool,
        quantity: qty,
        status: 'RESERVED',
        expiresAt: new Date(now.getTime() + expiresOffsetMs),
      })
      .returning({ id: stockReservations.id });

    return resRow!.id;
  }

  afterAll(async () => {
    if (!db || !pgClient) {
      return;
    }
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
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await db.delete(products).where(like(products.slug, `${runTag}-%`));
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  it('handles PREORDER config, air arrival PREORDER -> CLASSIC switch keeping PREORDER_PAID & 3DS2 intact, sea arrival +200, and floor guardrails', async () => {
    const adminId = await seedAdminUser();
    const slug = `${runTag}-flow`;
    const sku = `${runTag.toUpperCase()}-FLOW`;

    const [product] = await db!
      .insert(products)
      .values({
        slug,
        sku,
        title: `Agenda 2027 ${runTag}`,
        description: 'Edition 2027',
        priceCents: 3200,
        weightGrams: 420,
        shippingFormat: 'STANDARD',
        saleMode: 'PREORDER',
        stockQuantity: 0,
        preorderQuota: 100,
        preorderSoldCount: 80,
        preorderShipWindow: 'Expédition oct. 2026',
        lowStockThreshold: 5,
        isActive: true,
      })
      .returning();

    const productId = product!.id;
    createdProductIds.push(productId);

    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 80,
      status: 'PREORDER_PAID',
      reservedPool: 'PREORDER',
    });
    const preorderResId = await seedReservation(productId, 'PREORDER', 2);

    // 1. PREORDER floor guardrail: min = max(80, 80) + 2 = 82
    const belowFloor = await inventory.applyAdminStockOperation(adminId, {
      operation: 'UPDATE_PREORDER',
      productId,
      preorderQuota: 81,
      preorderShipWindow: 'Expédition nov. 2026',
      batchLabel: 'Test plancher',
    });
    expect(belowFloor.ok).toBe(false);
    if (!belowFloor.ok) {
      expect(belowFloor.code).toBe('CONFLICT');
      expect(belowFloor.message).toContain('82');
    }

    // 2. Valid PREORDER update: quota 300, window, batchLabel
    const updatedPreorder = await inventory.applyAdminStockOperation(adminId, {
      operation: 'UPDATE_PREORDER',
      productId,
      preorderQuota: 300,
      preorderShipWindow: 'Expédition nov. 2026',
      batchLabel: 'Prévente 2027',
    });
    expect(updatedPreorder.ok).toBe(true);
    if (updatedPreorder.ok) {
      expect(updatedPreorder.data.context.preorderQuota).toBe(300);
      expect(updatedPreorder.data.context.preorderShipWindow).toBe('Expédition nov. 2026');
      expect(updatedPreorder.data.context.pendingPreorderOwed).toBe(80);
      expect(updatedPreorder.data.context.activePreorderReserved).toBe(2);
      expect(updatedPreorder.data.context.availability.availableForSale).toBe(218);
    }

    // 3. Switch PREORDER -> CLASSIC with air arrival 100 -> freeSurplusStock = 20
    const freeSurplus = computeFreeSurplusFromArrival(100, 80);
    expect(freeSurplus).toBe(20);

    const switched = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_CLASSIC',
      productId,
      freeSurplusStock: freeSurplus,
      receivedUnits: 100,
      batchLabel: 'Vague avion #1',
    });
    expect(switched.ok).toBe(true);
    if (switched.ok) {
      const ctx = switched.data.context;
      expect(ctx.saleMode).toBe('CLASSIC');
      expect(ctx.stockQuantity).toBe(20);
      expect(ctx.preorderQuota).toBe(300);
      expect(ctx.preorderSoldCount).toBe(80);
      expect(ctx.pendingPreorderOwed).toBe(80);
      expect(ctx.activePreorderReserved).toBe(2);
      expect(ctx.availability.status).toBe('IN_STOCK');
      expect(ctx.availability.label).toBe('En stock');
      expect(ctx.availability.availableForSale).toBe(20);
    }

    // Verify 3DS2 PREORDER reservation stayed RESERVED
    const [resAfterSwitch] = await db!
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.id, preorderResId));
    expect(resAfterSwitch?.status).toBe('RESERVED');
    expect(resAfterSwitch?.reservedPool).toBe('PREORDER');

    // 4. Sea arrival +200 in CLASSIC
    const seaArrival = await inventory.applyAdminStockOperation(adminId, {
      operation: 'ADJUST_STOCK',
      productId,
      delta: 200,
      reason: 'ARRIVAL',
      batchLabel: 'Vague bateau #2',
    });
    expect(seaArrival.ok).toBe(true);
    if (seaArrival.ok) {
      expect(seaArrival.data.context.stockQuantity).toBe(220);
      expect(seaArrival.data.context.pendingPreorderOwed).toBe(80);
    }

    // Verify stock_adjustments audit trail
    const logs = await db!
      .select()
      .from(stockAdjustments)
      .where(eq(stockAdjustments.productId, productId))
      .orderBy(desc(stockAdjustments.createdAt), desc(stockAdjustments.id));

    expect(logs).toHaveLength(3);
    expect(logs[0]).toMatchObject({
      adminUserId: adminId,
      saleMode: 'CLASSIC',
      delta: 200,
      reason: 'ARRIVAL',
      batchLabel: 'Vague bateau #2',
    });
    expect(logs[1]).toMatchObject({
      adminUserId: adminId,
      saleMode: 'CLASSIC',
      delta: 20,
      reason: 'SWITCH_TO_CLASSIC',
      batchLabel: 'Vague avion #1',
    });
    expect(logs[2]).toMatchObject({
      adminUserId: adminId,
      saleMode: 'PREORDER',
      delta: 200,
      reason: 'PREORDER_CONFIG',
      batchLabel: 'Prévente 2027',
    });
  });

  it('blocks reduction below active CLASSIC reservations, enforces ADJUST_STOCK max 1_000_000, and requires confirmZeroAvailable across operations', async () => {
    const adminId = await seedAdminUser();
    const slug = `${runTag}-guard`;
    const sku = `${runTag.toUpperCase()}-GUARD`;

    const [product] = await db!
      .insert(products)
      .values({
        slug,
        sku,
        title: `Huile Test ${runTag}`,
        description: 'Produit classique',
        priceCents: 2500,
        weightGrams: 250,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 5,
        preorderQuota: 0,
        preorderSoldCount: 0,
        lowStockThreshold: 2,
        isActive: true,
      })
      .returning();

    const productId = product!.id;
    createdProductIds.push(productId);

    const classicResId = await seedReservation(productId, 'CLASSIC', 3);

    // Attempt reducing stock from 5 to 2 (below 3 active classic reservations) -> CONFLICT
    const blocked = await inventory.applyAdminStockOperation(adminId, {
      operation: 'ADJUST_STOCK',
      productId,
      delta: -3,
      reason: 'ADJUSTMENT',
      batchLabel: 'Inventaire',
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe('CONFLICT');
      expect(blocked.message).toContain('3');
    }

    // Attempt exceeding upper stock bound 1_000_000 -> CONFLICT
    const overMax = await inventory.applyAdminStockOperation(adminId, {
      operation: 'ADJUST_STOCK',
      productId,
      delta: 999_999,
      reason: 'ARRIVAL',
      batchLabel: 'Trop grand',
    });
    expect(overMax.ok).toBe(false);
    if (!overMax.ok) {
      expect(overMax.code).toBe('CONFLICT');
    }

    // DB untouched
    const [stillFive] = await db!.select().from(products).where(eq(products.id, productId));
    expect(stillFive?.stockQuantity).toBe(5);

    // Release active reservation, then test setting stock to 0
    await db!
      .update(stockReservations)
      .set({ status: 'RELEASED', releasedAt: new Date() })
      .where(eq(stockReservations.id, classicResId));

    // Without confirmZeroAvailable: true -> CONFLICT
    const unconfirmedZero = await inventory.applyAdminStockOperation(adminId, {
      operation: 'ADJUST_STOCK',
      productId,
      delta: -5,
      reason: 'ADJUSTMENT',
      batchLabel: 'Rupture volontaire',
      confirmZeroAvailable: false,
    });
    expect(unconfirmedZero.ok).toBe(false);
    if (!unconfirmedZero.ok) {
      expect(unconfirmedZero.code).toBe('CONFLICT');
      expect(unconfirmedZero.field).toBe('confirmZeroAvailable');
    }

    // With confirmZeroAvailable: true -> stock = 0 & SOLD_OUT
    const confirmedZero = await inventory.applyAdminStockOperation(adminId, {
      operation: 'ADJUST_STOCK',
      productId,
      delta: -5,
      reason: 'ADJUSTMENT',
      batchLabel: 'Rupture volontaire',
      confirmZeroAvailable: true,
    });
    expect(confirmedZero.ok).toBe(true);
    if (confirmedZero.ok) {
      expect(confirmedZero.data.context.stockQuantity).toBe(0);
      expect(confirmedZero.data.context.availability.status).toBe('SOLD_OUT');
      expect(confirmedZero.data.context.availability.label).toBe('Épuisé');
    }

    // Seed 5 owed units + 1 active PREORDER reservation so SWITCH_TO_PREORDER floor = 6
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 5,
      status: 'PREORDER_PAID',
      reservedPool: 'PREORDER',
    });
    await seedReservation(productId, 'PREORDER', 1);

    const switchPreorderRejected = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_PREORDER',
      productId,
      preorderQuota: 5,
      preorderShipWindow: 'Expédition janv. 2027',
      batchLabel: 'Plancher test',
    });
    expect(switchPreorderRejected.ok).toBe(false);
    if (!switchPreorderRejected.ok) {
      expect(switchPreorderRejected.code).toBe('CONFLICT');
      expect(switchPreorderRejected.message).toContain('6');
    }

    // Valid SWITCH_TO_PREORDER with quota 10 -> available = 10 - 0 - 1 = 9
    const switchedToPreorder = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_PREORDER',
      productId,
      preorderQuota: 10,
      preorderShipWindow: 'Expédition janv. 2027',
      batchLabel: 'Réassort 2027',
    });
    expect(switchedToPreorder.ok).toBe(true);

    // Verify SWITCH_TO_PREORDER audit row
    const switchLogs = await db!
      .select()
      .from(stockAdjustments)
      .where(eq(stockAdjustments.productId, productId))
      .orderBy(desc(stockAdjustments.createdAt), desc(stockAdjustments.id));
    expect(switchLogs[0]).toMatchObject({
      adminUserId: adminId,
      saleMode: 'PREORDER',
      delta: 10,
      reason: 'SWITCH_TO_PREORDER',
      batchLabel: 'Réassort 2027',
    });

    // Test CONFIRM_ZERO_REQUIRED on UPDATE_PREORDER (available 9 -> quota 0? floor is 6, so let's set stock/sold=0 scenario below)
    // With sold=0, owed=5, activePreorder=1, quota=1 -> floor=6 so quota=6 gives grossCapacity=6, activeReserved=1 -> available=5.
    // Let's bump quota to 10 (avail=9), release preorder reservation and test UPDATE_PREORDER & SWITCH_TO_CLASSIC & SWITCH_TO_PREORDER zero confirm on a clean product!
  });

  it('enforces CONFIRM_ZERO_REQUIRED on UPDATE_PREORDER, SWITCH_TO_CLASSIC, SWITCH_TO_PREORDER, and rejects receivedUnits TOCTOU mismatch', async () => {
    const adminId = await seedAdminUser();
    const slug = `${runTag}-zero-all`;
    const sku = `${runTag.toUpperCase()}-ZALL`;

    const [product] = await db!
      .insert(products)
      .values({
        slug,
        sku,
        title: `Coffret Zero ${runTag}`,
        description: 'Test zero transitions',
        priceCents: 4500,
        weightGrams: 500,
        shippingFormat: 'STANDARD',
        saleMode: 'PREORDER',
        stockQuantity: 0,
        preorderQuota: 20,
        preorderSoldCount: 10,
        preorderShipWindow: 'Expédition nov. 2026',
        lowStockThreshold: 2,
        isActive: true,
      })
      .returning();

    const productId = product!.id;
    createdProductIds.push(productId);

    // Add 80 PREORDER_PAID owed units (while preorderSoldCount=10) or match 10 owed:
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 10,
      status: 'PREORDER_PAID',
      reservedPool: 'PREORDER',
    });

    // 1. UPDATE_PREORDER dropping available 10 -> 0 (quota = 10) without confirmZeroAvailable -> CONFLICT
    const updZeroNoFlag = await inventory.applyAdminStockOperation(adminId, {
      operation: 'UPDATE_PREORDER',
      productId,
      preorderQuota: 10,
      preorderShipWindow: 'Expédition nov. 2026',
      confirmZeroAvailable: false,
    });
    expect(updZeroNoFlag.ok).toBe(false);
    if (!updZeroNoFlag.ok) {
      expect(updZeroNoFlag.code).toBe('CONFLICT');
      expect(updZeroNoFlag.field).toBe('confirmZeroAvailable');
    }

    // Re-open quota to 25 (available = 15) then test SWITCH_TO_CLASSIC TOCTOU mismatch:
    // receivedUnits = 15, owed = 10 -> maxFreeSurplus = 5; freeSurplusStock = 8 -> CONFLICT
    const toctouMismatch = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_CLASSIC',
      productId,
      freeSurplusStock: 8,
      receivedUnits: 15,
      batchLabel: 'TOCTOU check',
    });
    expect(toctouMismatch.ok).toBe(false);
    if (!toctouMismatch.ok) {
      expect(toctouMismatch.code).toBe('CONFLICT');
      expect(toctouMismatch.field).toBe('freeSurplusStock');
      expect(toctouMismatch.message).toContain('5');
    }

    // 2. SWITCH_TO_CLASSIC to 0 available without confirmZeroAvailable -> CONFLICT
    const switchClassicZeroNoFlag = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_CLASSIC',
      productId,
      freeSurplusStock: 0,
      receivedUnits: 10,
      batchLabel: 'Arrivage exact 0 surplus',
      confirmZeroAvailable: false,
    });
    expect(switchClassicZeroNoFlag.ok).toBe(false);
    if (!switchClassicZeroNoFlag.ok) {
      expect(switchClassicZeroNoFlag.code).toBe('CONFLICT');
      expect(switchClassicZeroNoFlag.field).toBe('confirmZeroAvailable');
    }

    // With confirmZeroAvailable: true -> succeeds
    const switchClassicZeroOk = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_CLASSIC',
      productId,
      freeSurplusStock: 0,
      receivedUnits: 10,
      batchLabel: 'Arrivage exact 0 surplus',
      confirmZeroAvailable: true,
    });
    expect(switchClassicZeroOk.ok).toBe(true);

    // Add 5 units in CLASSIC so available > 0, then test SWITCH_TO_PREORDER -> 0 available (quota 10 = sold 10)
    const addClassic = await inventory.applyAdminStockOperation(adminId, {
      operation: 'ADJUST_STOCK',
      productId,
      delta: 5,
      reason: 'ARRIVAL',
      batchLabel: 'Surplus',
    });
    expect(addClassic.ok).toBe(true);

    const switchPreorderZeroNoFlag = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_PREORDER',
      productId,
      preorderQuota: 10,
      preorderShipWindow: 'Expédition déc. 2026',
      confirmZeroAvailable: false,
    });
    expect(switchPreorderZeroNoFlag.ok).toBe(false);
    if (!switchPreorderZeroNoFlag.ok) {
      expect(switchPreorderZeroNoFlag.code).toBe('CONFLICT');
      expect(switchPreorderZeroNoFlag.field).toBe('confirmZeroAvailable');
    }

    const switchPreorderZeroOk = await inventory.applyAdminStockOperation(adminId, {
      operation: 'SWITCH_TO_PREORDER',
      productId,
      preorderQuota: 10,
      preorderShipWindow: 'Expédition déc. 2026',
      confirmZeroAvailable: true,
    });
    expect(switchPreorderZeroOk.ok).toBe(true);
    if (switchPreorderZeroOk.ok) {
      expect(switchPreorderZeroOk.data.context.availability.status).toBe('SOLD_OUT');
    }
  });

  it('guards catalog.updateAdminProduct (floors + confirmZero) and preserves inventory when omitted on metadata edits', async () => {
    const adminId = await seedAdminUser();
    const slug = `${runTag}-catguard`;
    const sku = `${runTag.toUpperCase()}-CATG`;

    const [product] = await db!
      .insert(products)
      .values({
        slug,
        sku,
        title: `Produit Catalog Guard ${runTag}`,
        description: 'Desc',
        priceCents: 2900,
        weightGrams: 300,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 10,
        preorderQuota: 20,
        preorderSoldCount: 5,
        preorderShipWindow: 'Expédition nov. 2026',
        lowStockThreshold: 2,
        isActive: true,
      })
      .returning();

    const productId = product!.id;
    createdProductIds.push(productId);

    await seedReservation(productId, 'CLASSIC', 4);
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 6,
      status: 'PREORDER_PAID',
      reservedPool: 'PREORDER',
    });
    await seedReservation(productId, 'PREORDER', 2);

    const baseUpdate = {
      title: `Produit Catalog Guard ${runTag} Maj`,
      slug,
      sku,
      subtitle: null,
      description: 'Desc maj',
      priceCents: 3100,
      compareAtPriceCents: null,
      weightGrams: 300,
      shippingFormat: 'STANDARD' as const,
      lowStockThreshold: 2,
      isFeatured: false,
      isActive: true,
      sortOrder: 0,
      categoryIds: [],
      images: [],
    };

    // 1. Metadata-only edit omitting inventory fields -> preserves live DB inventory and writes 0 stock_adjustments
    const metaOnly = await catalog.updateAdminProduct(productId, baseUpdate, adminId);
    expect(metaOnly.ok).toBe(true);
    const [afterMeta] = await db!.select().from(products).where(eq(products.id, productId));
    expect(afterMeta).toMatchObject({
      title: baseUpdate.title,
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 20,
      preorderShipWindow: 'Expédition nov. 2026',
    });
    const metaLogs = await db!
      .select()
      .from(stockAdjustments)
      .where(eq(stockAdjustments.productId, productId));
    expect(metaLogs).toHaveLength(0);

    // 2. Rejects BELOW_ACTIVE_RESERVATIONS (stockQuantity 3 < 4)
    const belowClassic = await catalog.updateAdminProduct(
      productId,
      {
        ...baseUpdate,
        saleMode: 'CLASSIC',
        stockQuantity: 3,
        preorderQuota: 20,
        preorderShipWindow: 'Expédition nov. 2026',
      },
      adminId,
    );
    expect(belowClassic.ok).toBe(false);
    if (!belowClassic.ok) {
      expect(belowClassic.code).toBe('CONFLICT');
    }

    // 3. Rejects BELOW_PREORDER_FLOOR (preorderQuota 7 < max(5,6) + 2 = 8)
    const belowPreorder = await catalog.updateAdminProduct(
      productId,
      {
        ...baseUpdate,
        saleMode: 'PREORDER',
        stockQuantity: 10,
        preorderQuota: 7,
        preorderShipWindow: 'Expédition nov. 2026',
      },
      adminId,
    );
    expect(belowPreorder.ok).toBe(false);
    if (!belowPreorder.ok) {
      expect(belowPreorder.code).toBe('CONFLICT');
    }

    // 4. Rejects CONFIRM_ZERO_REQUIRED (stockQuantity = 4 when activeClassicReserved = 4 -> available = 0)
    const zeroNoConfirm = await catalog.updateAdminProduct(
      productId,
      {
        ...baseUpdate,
        saleMode: 'CLASSIC',
        stockQuantity: 4,
        preorderQuota: 20,
        preorderShipWindow: 'Expédition nov. 2026',
      },
      adminId,
    );
    expect(zeroNoConfirm.ok).toBe(false);
    if (!zeroNoConfirm.ok) {
      expect(zeroNoConfirm.code).toBe('CONFLICT');
      expect(zeroNoConfirm.field).toBe('confirmZeroAvailable');
    }
  });

  it('excludes SHIPPED/PAID/REFUNDED orders, CLASSIC items, and expired reservations from owed & active reservation counts', async () => {
    const slug = `${runTag}-filters`;
    const sku = `${runTag.toUpperCase()}-FILT`;

    const [product] = await db!
      .insert(products)
      .values({
        slug,
        sku,
        title: `Filtres SQL ${runTag}`,
        description: 'Filtres',
        priceCents: 2000,
        weightGrams: 200,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 50,
        preorderQuota: 50,
        preorderSoldCount: 0,
        preorderShipWindow: 'Expédition nov. 2026',
        lowStockThreshold: 2,
        isActive: true,
      })
      .returning();

    const productId = product!.id;
    createdProductIds.push(productId);

    // Should count: PREORDER_PAID + PREORDER
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 7,
      status: 'PREORDER_PAID',
      reservedPool: 'PREORDER',
    });
    // Should NOT count: SHIPPED, PAID, REFUNDED, or PREORDER_PAID + CLASSIC item
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 11,
      status: 'SHIPPED',
      reservedPool: 'PREORDER',
    });
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 13,
      status: 'PAID',
      reservedPool: 'PREORDER',
    });
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 17,
      status: 'REFUNDED',
      reservedPool: 'PREORDER',
    });
    await seedOrderWithItem({
      productId,
      slug,
      sku,
      qty: 19,
      status: 'PREORDER_PAID',
      reservedPool: 'CLASSIC',
    });

    // Active reservation (future expiresAt): counts
    await seedReservation(productId, 'CLASSIC', 4, 600_000);
    // Expired reservation (past expiresAt): excluded
    await seedReservation(productId, 'CLASSIC', 9, -60_000);
    await seedReservation(productId, 'PREORDER', 5, -60_000);
    // Active preorder reservation: counts in preorder pool
    await seedReservation(productId, 'PREORDER', 3, 600_000);

    const owedMap = await invRepo.findPendingPreorderOwedByProductIds!([productId]);
    expect(owedMap[productId]).toBe(7);

    const ctx = await invRepo.getAdminProductInventoryContext!(productId);
    expect(ctx?.pendingPreorderOwed).toBe(7);
    expect(ctx?.activeClassicReserved).toBe(4);
    expect(ctx?.activePreorderReserved).toBe(3);
  });
});
