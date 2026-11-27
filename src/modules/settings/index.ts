import type { SettingsRepository } from './repository';
import {
  DEFAULT_STORE_SETTINGS,
  storeSettingsSchema,
  type StoreSettings,
} from './schema';

export type { SettingsRepository } from './repository';
export {
  DEFAULT_STORE_SETTINGS,
  isSafeHttpUrl,
  storeSettingsSchema,
  type StoreSettings,
} from './schema';

export interface SettingsModule {
  getStoreSettings(): Promise<StoreSettings>;
  checkDatabaseHealth(): Promise<boolean>;
}

/**
 * Settings domain module adhering to AD-1 (zero direct imports from src/infra/**).
 */
export function createSettingsModule(deps: { repository: SettingsRepository }): SettingsModule {
  return {
    async getStoreSettings(): Promise<StoreSettings> {
      try {
        const record = await deps.repository.findSingleton();
        if (!record) {
          return DEFAULT_STORE_SETTINGS;
        }
        const parsed = storeSettingsSchema.safeParse(record);
        if (!parsed.success) {
          console.warn('[settings] invalid persisted store_settings, falling back to defaults');
          return DEFAULT_STORE_SETTINGS;
        }
        return parsed.data;
      } catch {
        // Storefront shell degrades gracefully to default constants if DB is unreachable
        console.warn('[settings] fallback to default store settings');
        return DEFAULT_STORE_SETTINGS;
      }
    },

    async checkDatabaseHealth(): Promise<boolean> {
      try {
        return await deps.repository.ping();
      } catch {
        return false;
      }
    },
  };
}
