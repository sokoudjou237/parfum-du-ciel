import type { StoreSettingsRow } from '@/db/schema';

/**
 * Persistence contract implemented in infra and injected into the settings module.
 */
export interface SettingsRepository {
  findSingleton(): Promise<StoreSettingsRow | null>;
  ping(): Promise<boolean>;
}
