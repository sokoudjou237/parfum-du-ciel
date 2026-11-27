import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSettingsModule,
  DEFAULT_STORE_SETTINGS,
  isSafeHttpUrl,
  storeSettingsSchema,
  type SettingsRepository,
  type StoreSettings,
} from '@/modules/settings';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  vi.doUnmock('postgres');
  vi.doUnmock('drizzle-orm/postgres-js');
});

describe('settings module & schema validation', () => {
  it('returns persisted non-default store_settings row from repository', async () => {
    const dbRow: StoreSettings = {
      id: 1,
      storeName: 'PARFUM DU CIEL Atelier',
      brandSubtitle: 'Ministère des Femmes',
      contactEmail: 'atelier@parfumduciel.fr',
      adminAlertEmail: 'claire@parfumduciel.fr',
      siret: '12345678900012',
      instagramUrl: 'https://instagram.com/parfumduciel',
      pickupSummary: 'Retrait atelier Toulouse — Sur rendez-vous',
      pickupAddress: '12 rue des Lilas, 31000 Toulouse',
      pickupInstructions: 'Sonnez à l’atelier.',
      reservationTtlMinutes: 15,
      vatEnabled: true,
      vatRateBps: 2000,
      vatMention: 'TVA 20,00 % incluse',
      updatedAt: new Date('2026-11-27T09:00:00Z'),
    };
    const repository: SettingsRepository = {
      findSingleton: vi.fn().mockResolvedValue(dbRow),
      ping: vi.fn().mockResolvedValue(true),
    };

    const mod = createSettingsModule({ repository });
    const result = await mod.getStoreSettings();

    expect(result).toEqual(dbRow);
  });

  it('rejects unsafe instagramUrl, inconsistent VAT settings, and out-of-range numeric bounds', () => {
    expect(isSafeHttpUrl('https://instagram.com/parfumduciel')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:3000')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,xss')).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...DEFAULT_STORE_SETTINGS,
        instagramUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...DEFAULT_STORE_SETTINGS,
        vatEnabled: false,
        vatRateBps: 2000,
      }).success,
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...DEFAULT_STORE_SETTINGS,
        vatEnabled: true,
        vatRateBps: 0,
      }).success,
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...DEFAULT_STORE_SETTINGS,
        reservationTtlMinutes: 2000,
      }).success,
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...DEFAULT_STORE_SETTINGS,
        vatEnabled: true,
        vatRateBps: 10001,
      }).success,
    ).toBe(false);
  });

  it('falls back to DEFAULT_STORE_SETTINGS when unseeded (null), invalid row, or DB fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const nullRepo: SettingsRepository = {
      findSingleton: vi.fn().mockResolvedValue(null),
      ping: vi.fn().mockResolvedValue(true),
    };
    expect(await createSettingsModule({ repository: nullRepo }).getStoreSettings()).toEqual(
      DEFAULT_STORE_SETTINGS,
    );

    const invalidRowRepo: SettingsRepository = {
      findSingleton: vi.fn().mockResolvedValue({
        ...DEFAULT_STORE_SETTINGS,
        instagramUrl: 'javascript:alert(1)',
      }),
      ping: vi.fn().mockResolvedValue(true),
    };
    expect(await createSettingsModule({ repository: invalidRowRepo }).getStoreSettings()).toEqual(
      DEFAULT_STORE_SETTINGS,
    );
    expect(warnSpy).toHaveBeenCalledWith(
      '[settings] invalid persisted store_settings, falling back to defaults',
    );

    const failingRepo: SettingsRepository = {
      findSingleton: vi.fn().mockRejectedValue(new Error('connection error')),
      ping: vi.fn().mockRejectedValue(new Error('connection error')),
    };
    const mod = createSettingsModule({ repository: failingRepo });
    expect(await mod.getStoreSettings()).toEqual(DEFAULT_STORE_SETTINGS);
    expect(await mod.checkDatabaseHealth()).toBe(false);
  });

  it('createPgSettingsRepository().findSingleton() queries store_settings singleton and handles empty rows', async () => {
    const sampleRow = { ...DEFAULT_STORE_SETTINGS };
    const limitMock = vi.fn().mockResolvedValueOnce([sampleRow]).mockResolvedValueOnce([]);
    const whereMock = vi.fn(() => ({ limit: limitMock }));
    const fromMock = vi.fn(() => ({ where: whereMock }));
    const selectMock = vi.fn(() => ({ from: fromMock }));

    vi.doMock('postgres', () => ({
      default: vi.fn(() => ({ end: vi.fn().mockResolvedValue(undefined) })),
    }));
    vi.doMock('drizzle-orm/postgres-js', () => ({
      drizzle: vi.fn(() => ({
        select: selectMock,
        execute: vi.fn(),
      })),
    }));

    const originalDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/test_db';

    try {
      const { createPgSettingsRepository } = await import('@/infra/db');
      const repo = createPgSettingsRepository();

      await expect(repo.findSingleton()).resolves.toEqual(sampleRow);
      await expect(repo.findSingleton()).resolves.toBeNull();
      expect(limitMock).toHaveBeenCalledWith(1);
    } finally {
      if (originalDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDbUrl;
      }
    }
  });
});
