import { cache } from 'react';
import { createPgSettingsRepository } from '@/infra/db';
import { createReactPdfRenderer } from '@/infra/pdf/react-pdf-renderer';
import {
  createSettingsModule,
  type SettingsModule,
  type StoreSettings,
} from '@/modules/settings';
import type { PdfRenderer } from '@/ports';

export interface AppContainer {
  settings: SettingsModule;
  pdfRenderer: PdfRenderer;
}

let cachedContainer: AppContainer | null = null;

function withRequestCache<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => TResult,
): (...args: TArgs) => TResult {
  return typeof cache === 'function' ? cache(fn) : fn;
}

/**
 * Composition root wiring infra adapters into domain modules (AD-1).
 */
export function getContainer(): AppContainer {
  if (cachedContainer) {
    return cachedContainer;
  }

  const settingsRepository = createPgSettingsRepository();
  const baseSettings = createSettingsModule({ repository: settingsRepository });
  const getCachedStoreSettings = withRequestCache(
    async (): Promise<StoreSettings> => baseSettings.getStoreSettings(),
  );

  const settings: SettingsModule = {
    getStoreSettings: getCachedStoreSettings,
    checkDatabaseHealth: () => baseSettings.checkDatabaseHealth(),
  };

  const pdfRenderer = createReactPdfRenderer();

  cachedContainer = {
    settings,
    pdfRenderer,
  };

  return cachedContainer;
}
