import { cache } from 'react';
import {
  createPgCatalogRepository,
  createPgCheckoutRepository,
  createPgEditorialRepository,
  createPgEmailLogRepository,
  createPgInventoryRepository,
  createPgPricingRepository,
  createPgRateLimitStore,
  createPgSettingsRepository,
} from '@/infra/db';
import { createReactPdfRenderer } from '@/infra/pdf/react-pdf-renderer';
import { createResendEmailSender } from '@/infra/resend';
import { createStripePaymentProvider } from '@/infra/stripe';
import { createCatalogModule, type CatalogModule } from '@/modules/catalog';
import {
  createCheckoutOrdersModule,
  type CheckoutOrdersModule,
} from '@/modules/checkout-orders';
import {
  createEditorialModule,
  type EditorialModule,
  type EditorialPageContent,
  type EditorialPageSlug,
  type HomeShowcaseData,
  type StorefrontBanner,
} from '@/modules/editorial';
import {
  createNotificationsModule,
  type NotificationsModule,
} from '@/modules/notifications';
import { createInventoryModule, type InventoryModule } from '@/modules/inventory';
import {
  createPricingShippingModule,
  type PricingShippingModule,
} from '@/modules/pricing-shipping';
import {
  createSettingsModule,
  type SettingsModule,
  type StoreSettings,
} from '@/modules/settings';
import type { EmailSender, PaymentProvider, PdfRenderer, RateLimitStore } from '@/ports';

export interface AppContainer {
  settings: SettingsModule;
  editorial: EditorialModule;
  inventory: InventoryModule;
  catalog: CatalogModule;
  pricingShipping: PricingShippingModule;
  checkoutOrders: CheckoutOrdersModule;
  paymentProvider: PaymentProvider;
  emailSender: EmailSender;
  notifications: NotificationsModule;
  pdfRenderer: PdfRenderer;
  rateLimitStore: RateLimitStore;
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

  const rateLimitStore = createPgRateLimitStore();
  const emailSender = createResendEmailSender();
  const baseEditorial = createEditorialModule({
    repository: createPgEditorialRepository(),
    rateLimitStore,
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

  const inventory = createInventoryModule({
    repository: createPgInventoryRepository(),
  });

  const baseCatalog = createCatalogModule({
    repository: createPgCatalogRepository(),
    inventory,
  });

  const getCachedCategories = withRequestCache(
    async () => baseCatalog.listActiveCategories(),
  );
  const getCachedHomeCatalog = withRequestCache(
    async (limit: number = 8) => baseCatalog.getHomeCatalog(limit),
  );
  const getCachedProductBySlug = withRequestCache(
    async (slug: string) => baseCatalog.getProductBySlug(slug),
  );

  const catalog: CatalogModule = {
    listActiveCategories: getCachedCategories,
    getHomeCatalog: getCachedHomeCatalog,
    getCollectionCatalog: (input) => baseCatalog.getCollectionCatalog(input),
    getProductBySlug: getCachedProductBySlug,
  };

  const pricingShipping = createPricingShippingModule({
    repository: createPgPricingRepository(),
    inventory,
    rateLimitStore,
    getStoreSettings: () => settings.getStoreSettings(),
  });

  const paymentProvider = createStripePaymentProvider();
  const notifications = createNotificationsModule({
    repository: createPgEmailLogRepository(),
    emailSender,
  });
  const checkoutOrders = createCheckoutOrdersModule({
    repository: createPgCheckoutRepository(),
    getStoreSettings: () => settings.getStoreSettings(),
    rateLimitStore,
    paymentProvider,
    notifications,
  });

  const pdfRenderer = createReactPdfRenderer();

  cachedContainer = {
    settings,
    editorial,
    inventory,
    catalog,
    pricingShipping,
    checkoutOrders,
    paymentProvider,
    emailSender,
    notifications,
    pdfRenderer,
    rateLimitStore,
  };

  return cachedContainer;
}
