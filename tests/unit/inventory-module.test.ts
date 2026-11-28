import { describe, expect, it, vi } from 'vitest';
import {
  computeProductAvailability,
  createInventoryModule,
  type InventoryRepository,
} from '@/modules/inventory';

describe('inventory module — disponible_vente & 4 exclusive states', () => {
  it('computes IN_STOCK for CLASSIC when stockQuantity - reserved > 0', () => {
    const result = computeProductAvailability({
      saleMode: 'CLASSIC',
      stockQuantity: 10,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
      activeReservedQuantity: 3,
    });

    expect(result.status).toBe('IN_STOCK');
    expect(result.label).toBe('En stock');
    expect(result.ctaLabel).toBe('Ajouter au panier');
    expect(result.grossCapacity).toBe(10);
    expect(result.activeReserved).toBe(3);
    expect(result.availableForSale).toBe(7);
    expect(result.isPurchasable).toBe(true);
  });

  it('computes PREORDER with full ship window (no ellipsis) when quota - sold - reserved > 0', () => {
    const result = computeProductAvailability({
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 80,
      preorderSoldCount: 18,
      preorderShipWindow: 'Expédition estimée mi-décembre 2026',
      activeReservedQuantity: 2,
    });

    expect(result.status).toBe('PREORDER');
    expect(result.label).toBe('Précommande · Expédition estimée mi-décembre 2026');
    expect(result.label).not.toContain('…');
    expect(result.ctaLabel).toBe('Précommander');
    expect(result.grossCapacity).toBe(62);
    expect(result.availableForSale).toBe(60);
    expect(result.isPurchasable).toBe(true);
  });

  it('computes TEMPORARILY_UNAVAILABLE when grossCapacity > 0 and activeReserved >= grossCapacity', () => {
    const classicResult = computeProductAvailability({
      saleMode: 'CLASSIC',
      stockQuantity: 2,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
      activeReservedQuantity: 5,
    });

    expect(classicResult.status).toBe('TEMPORARILY_UNAVAILABLE');
    expect(classicResult.label).toBe('Temporairement indisponible');
    expect(classicResult.ctaLabel).toBe('Indisponible');
    expect(classicResult.availableForSale).toBe(0);
    expect(classicResult.isPurchasable).toBe(false);
    expect(classicResult.statusDescription).toContain('réservées');

    const preorderResult = computeProductAvailability({
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 10,
      preorderSoldCount: 9,
      preorderShipWindow: 'Expédition janvier 2027',
      activeReservedQuantity: 1,
    });

    expect(preorderResult.status).toBe('TEMPORARILY_UNAVAILABLE');
    expect(preorderResult.ctaLabel).toBe('Indisponible');
    expect(preorderResult.availableForSale).toBe(0);
    expect(preorderResult.isPurchasable).toBe(false);
  });

  it('guards NaN and non-finite reservation counts safely to 0', async () => {
    const directNan = computeProductAvailability({
      saleMode: 'CLASSIC',
      stockQuantity: 5,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
      activeReservedQuantity: Number.NaN,
    });
    expect(directNan.status).toBe('IN_STOCK');
    expect(directNan.activeReserved).toBe(0);
    expect(directNan.availableForSale).toBe(5);

    const nanRepo: InventoryRepository = {
      findActiveReservedByProductIds: vi.fn().mockResolvedValue({
        'p-nan': Number.NaN,
        'p-inf': Number.POSITIVE_INFINITY,
      }),
    };
    const mod = createInventoryModule({ repository: nanRepo });
    const map = await mod.getAvailabilityForProducts([
      {
        id: 'p-nan',
        saleMode: 'CLASSIC',
        stockQuantity: 4,
        preorderQuota: 0,
        preorderSoldCount: 0,
        preorderShipWindow: null,
      },
      {
        id: 'p-inf',
        saleMode: 'PREORDER',
        stockQuantity: 0,
        preorderQuota: 10,
        preorderSoldCount: 2,
        preorderShipWindow: 'Décembre',
      },
    ]);

    expect(map['p-nan']?.status).toBe('IN_STOCK');
    expect(map['p-nan']?.activeReserved).toBe(0);
    expect(map['p-nan']?.availableForSale).toBe(4);
    expect(map['p-inf']?.status).toBe('PREORDER');
    expect(map['p-inf']?.activeReserved).toBe(0);
    expect(map['p-inf']?.availableForSale).toBe(8);
  });

  it('computes SOLD_OUT and floors negative/over-sold capacity at 0', () => {
    const classicZero = computeProductAvailability({
      saleMode: 'CLASSIC',
      stockQuantity: 0,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
      activeReservedQuantity: 0,
    });
    expect(classicZero.status).toBe('SOLD_OUT');
    expect(classicZero.label).toBe('Épuisé');
    expect(classicZero.availableForSale).toBe(0);
    expect(classicZero.isPurchasable).toBe(false);

    const preorderOverSold = computeProductAvailability({
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 10,
      preorderSoldCount: 15,
      preorderShipWindow: 'Mi-décembre',
      activeReservedQuantity: 0,
    });
    expect(preorderOverSold.status).toBe('SOLD_OUT');
    expect(preorderOverSold.grossCapacity).toBe(0);
    expect(preorderOverSold.availableForSale).toBe(0);
  });

  it('uses InventoryRepository active reservations and degrades safely if repository throws', async () => {
    const okRepo: InventoryRepository = {
      findActiveReservedByProductIds: vi.fn().mockResolvedValue({ 'p-1': 3 }),
    };
    const mod = createInventoryModule({ repository: okRepo });
    const availability = await mod.getAvailabilityForProduct({
      id: 'p-1',
      saleMode: 'CLASSIC',
      stockQuantity: 3,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    expect(availability.status).toBe('TEMPORARILY_UNAVAILABLE');

    const failingRepo: InventoryRepository = {
      findActiveReservedByProductIds: vi.fn().mockRejectedValue(new Error('db down')),
    };
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fallbackMod = createInventoryModule({ repository: failingRepo });
    const fallbackAvail = await fallbackMod.getAvailabilityForProduct({
      id: 'p-1',
      saleMode: 'CLASSIC',
      stockQuantity: 4,
      preorderQuota: 0,
      preorderSoldCount: 0,
      preorderShipWindow: null,
    });
    expect(fallbackAvail.status).toBe('IN_STOCK');
    expect(fallbackAvail.availableForSale).toBe(4);
    warnSpy.mockRestore();
  });

  it('compiles createPgInventoryRepository query with status = RESERVED, reserved_pool = products.sale_mode, and expires_at > now', async () => {
    const { PgDialect } = await import('drizzle-orm/pg-core');
    const dialect = new PgDialect();
    let capturedWhere: unknown;
    const rows = [{ productId: '11111111-1111-4111-8111-111111111111', reservedTotal: 4 }];
    const chain = {
      from: vi.fn(() => chain),
      innerJoin: vi.fn(() => chain),
      where: vi.fn((cond: unknown) => {
        capturedWhere = cond;
        return chain;
      }),
      groupBy: vi.fn(async () => rows),
    };

    vi.resetModules();
    vi.doMock('@/infra/db/index', async (importOriginal) => {
      const orig = await importOriginal<typeof import('@/infra/db/index')>();
      return {
        ...orig,
        getDb: vi.fn(() => ({
          select: vi.fn(() => chain),
        })),
      };
    });

    const { createPgInventoryRepository } = await import('@/infra/db/inventory-repository');
    const repo = createPgInventoryRepository();
    const now = new Date('2026-11-28T10:00:00.000Z');
    const result = await repo.findActiveReservedByProductIds(
      ['11111111-1111-4111-8111-111111111111', 'not-a-uuid'],
      now,
    );

    expect(result).toEqual({ '11111111-1111-4111-8111-111111111111': 4 });
    const compiled = dialect.sqlToQuery(
      capturedWhere as Parameters<typeof dialect.sqlToQuery>[0],
    );
    expect(compiled.sql).toContain('"stock_reservations"."status" =');
    expect(compiled.sql).toContain('"stock_reservations"."reserved_pool" = "products"."sale_mode"');
    expect(compiled.sql).toContain('"stock_reservations"."expires_at" >');
    expect(compiled.params).toContain('RESERVED');
  });
});
