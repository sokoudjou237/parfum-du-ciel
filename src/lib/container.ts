import { cache } from 'react';
import {
  createPgEditorialRepository,
  createPgRateLimitStore,
  createPgSettingsRepository,
} from '@/infra/db';
import { createReactPdfRenderer } from '@/infra/pdf/react-pdf-renderer';
import { createResendEmailSender } from '@/infra/resend';
import {
  createEditorialModule,
  type EditorialModule,
  type EditorialPageContent,
  type EditorialPageSlug,
  type HomeShowcaseData,
  type StorefrontBanner,
} from '@/modules/editorial';
import {
  createSettingsModule,
  type SettingsModule,
  type StoreSettings,
} from '@/modules/settings';
import type { EmailSender, PdfRenderer } from '@/ports';

export interface AppContainer {
  settings: SettingsModule;
  editorial: EditorialModule;
  emailSender: EmailSender;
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

  const emailSender = createResendEmailSender();
  const baseEditorial = createEditorialModule({
    repository: createPgEditorialRepository(),
    rateLimitStore: createPgRateLimitStore(),
    emailSender,
    getAlertEmail: async () => (await settings.getStoreSettings()).adminAlertEmail,
  });

  const getCachedHomeShowcase = withRequestCache(
    async (): Promise<HomeShowcaseData> => baseEditorial.getHomeShowcase(),
  );
  const getCachedAnnouncement = async (): Promise<StorefrontBanner | null> =>
    (await getCachedHomeShowcase()).announcement;
  const getCachedEditorialPage = withRequestCache(
    async (slug: EditorialPageSlug): Promise<EditorialPageContent> =>
      baseEditorial.getEditorialPage(slug),
  );

  const editorial: EditorialModule = {
    getHomeShowcase: (now?: Date) =>
      now ? baseEditorial.getHomeShowcase(now) : getCachedHomeShowcase(),
    getActiveAnnouncement: (now?: Date) =>
      now ? baseEditorial.getActiveAnnouncement(now) : getCachedAnnouncement(),
    getEditorialPage: getCachedEditorialPage,
    submitContactRequest: (rawInput, clientIpKey) =>
      baseEditorial.submitContactRequest(rawInput, clientIpKey),
  };

  const pdfRenderer = createReactPdfRenderer();

  cachedContainer = {
    settings,
    editorial,
    emailSender,
    pdfRenderer,
  };

  return cachedContainer;
}
