import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type {
  CheckoutCustomerSnapshot,
  CheckoutIntentItemSnapshot,
  CheckoutIntentStatus,
  CheckoutPricingSnapshot,
  CheckoutShippingSnapshot,
  OrderType,
  StoreSettingsRow,
} from '@/db/schema';
import type { ActionErrorCode } from '@/lib/action-result';
import { buildRateLimitKey } from '@/lib/client-ip';
import { getSiteOrigin } from '@/lib/site-url';
import {
  computeProductAvailability,
  type ProductAvailabilityResult,
  type ProductSaleMode,
} from '@/modules/inventory';
import {
  calculateCartPricing,
  calculateCheckoutShipping,
  promotionRowSchema,
  shippingRateRowSchema,
  shippingZoneRowSchema,
  type CartItemInput,
  type CartProductRecord,
  type PromotionWithTargetsRecord,
  type ShippingZoneWithRatesRecord,
} from '@/modules/pricing-shipping';
import type { StoreSettings } from '@/modules/settings';
import type { NotificationsModule } from '@/modules/notifications';
import type { PaymentProvider, RateLimitStore } from '@/ports';
import {
  CHECKOUT_SESSION_COOKIE_NAME,
  computeCustomerKeyHash,
  generateCheckoutSessionToken,
  generateOrderNumber,
  deriveRecoveryToken,
  deriveTrackingToken,
  isProductionRuntime,
  resolveCheckoutHmacSecret,
  safeEqualStrings,
  sha256Hex,
  signCheckoutSessionCookie,
  signTrackingProofCookie,
  TRACKING_PROOF_COOKIE_NAME,
  TRACKING_PROOF_MAX_AGE_MS,
  verifyCheckoutSessionCookie,
  verifyCronSecret,
  verifyTrackingProofCookie,
  type CheckoutSessionCookiePayload,
} from './crypto';
import {
  TRACKING_STATUS_LABELS,
  trackingStatusLabel,
  type AccountOrderRecord,
  type AccountOrderSummary,
  type TrackingDetail,
  type TrackingLookupKey,
  type TrackingOrderRecord,
  type TrackingSummary,
  type TrackingTokenResult,
  type TrackingVerifiedResult,
} from './tracking';
import type {
  AdminDashboardProductRaw,
  AdminDashboardRawData,
  CheckoutIntentStatusRecord,
  CheckoutRepository,
  CheckoutReservationTransactionContext,
  InsertCheckoutIntentRecord,
  InsertPromotionRedemptionRecord,
  InsertStockReservationRecord,
  PaymentWebhookAction,
  PaymentWebhookOutcome,
  PaymentWebhookRefund,
  ExpiredCheckoutIntentRecord,
  IntentEmailRecord,
  OpenRefundIncidentRecord,
  OrderEmailRecord,
  LowStockCrossing,
  ProcessPaymentWebhookInput,
  ProcessPaymentWebhookResult,
  PromotionUsageCounts,
  RecoveryIntentRecord,
  ResolvePaymentIncidentInput,
} from './repository';
import {
  MAX_CHECKOUT_UNITS_PER_SESSION,
  checkoutCustomerInputSchema,
  checkoutShippingSelectionInputSchema,
  initiatePaymentRequestSchema,
  normalizeGuestEmail,
  releaseCheckoutDraftInputSchema,
  reserveCheckoutIntentInputSchema,
  type CheckoutCustomerInput,
  type CheckoutErrorDetails,
  type CheckoutErrorReason,
  type CheckoutOrderResult,
  type CheckoutPaymentStatusResult,
  type CheckoutShippingSelectionInput,
  type InitiatePaymentRequest,
  type InitiatePaymentResult,
  type ReleaseCheckoutDraftInput,
  type ReleaseCheckoutDraftResult,
  type ReserveCheckoutIntentInput,
  type ReserveCheckoutIntentResult,
} from './schema';

export {
  CHECKOUT_SESSION_COOKIE_NAME,
  TRACKING_PROOF_COOKIE_NAME,
  TRACKING_STATUS_LABELS,
  trackingStatusLabel,
  signTrackingProofCookie,
  verifyTrackingProofCookie,
  generateOrderNumber,
  deriveRecoveryToken,
  deriveTrackingToken,
  MAX_CHECKOUT_UNITS_PER_SESSION,
  checkoutCustomerInputSchema,
  checkoutShippingSelectionInputSchema,
  computeCustomerKeyHash,
  generateCheckoutSessionToken,
  initiatePaymentRequestSchema,
  isProductionRuntime,
  normalizeGuestEmail,
  releaseCheckoutDraftInputSchema,
  reserveCheckoutIntentInputSchema,
  resolveCheckoutHmacSecret,
  sha256Hex,
  signCheckoutSessionCookie,
  verifyCheckoutSessionCookie,
  verifyCronSecret,
};

export type {
  AccountOrderRecord,
  AccountOrderSummary,
  AdminDashboardProductRaw,
  AdminDashboardRawData,
  TrackingDetail,
  TrackingSummary,
  TrackingTokenResult,
  TrackingVerifiedResult,
  LowStockCrossing,
  PaymentWebhookAction,
  PaymentWebhookOutcome,
  ProcessPaymentWebhookInput,
  ProcessPaymentWebhookResult,
  PaymentWebhookRefund,
  ExpiredCheckoutIntentRecord,
  IntentEmailRecord,
  OpenRefundIncidentRecord,
  OrderEmailRecord,
  ResolvePaymentIncidentInput,
  CheckoutCustomerInput,
  CheckoutErrorDetails,
  CheckoutErrorReason,
  CheckoutIntentStatusRecord,
  CheckoutOrderResult,
  CheckoutPaymentStatusResult,
  CheckoutRepository,
  CheckoutReservationTransactionContext,
  CheckoutSessionCookiePayload,
  CheckoutShippingSelectionInput,
  InitiatePaymentRequest,
  InitiatePaymentResult,
  InsertCheckoutIntentRecord,
  InsertPromotionRedemptionRecord,
  InsertStockReservationRecord,
  PromotionUsageCounts,
  RecoveryIntentRecord,
  TrackingLookupKey,
  TrackingOrderRecord,
  ReleaseCheckoutDraftInput,
  ReleaseCheckoutDraftResult,
  ReserveCheckoutIntentInput,
  ReserveCheckoutIntentResult,
};

export const CHECKOUT_RECOVERY_RATE_LIMIT_MAX = 15;
export const CHECKOUT_RECOVERY_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export interface RecoveryContext {
  clientIpKey: string;
  now?: Date;
}

export type RecoveryIntentResult =
  | { kind: 'invalid' }
  | { kind: 'rate_limited' }
  | { kind: 'error' }
  | { kind: 'confirmed' }
  | {
      kind: 'resumable';
      firstName: string;
      items: Array<{ productId: string; quantity: number; title: string }>;
      promoCode: string | null;
      customer: CheckoutCustomerSnapshot;
    };

const RECOVERY_TOKEN_REGEX = /^[0-9a-f]{64}$/;

export const CHECKOUT_INITIATE_RATE_LIMIT_MAX = 15;
export const CHECKOUT_INITIATE_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export interface InitiatePaymentContext {
  clientIpKey: string;
  checkoutSessionToken: string;
  userId?: string | null;
  now?: Date;
}

export const TRACKING_RATE_LIMIT_MAX = 10;
export const TRACKING_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

const TRACKING_TOKEN_REGEX = /^[0-9a-f]{64}$/;
const TRACKING_ORDER_NUMBER_REGEX = /^CMD(\d{4})([0-9A-HJKMNP-TV-Z]{10})$/;
const TRACKING_DUMMY_VALUE = 'dummy-tracking-value@invalid';

const trackingSecondarySchema = z.string().trim().min(3).max(254);
const trackingSearchSchema = z.object({
  orderNumber: z.string().trim().min(1).max(64),
  secondary: trackingSecondarySchema,
});

/** `CMD-AAAA-XXXXXXXXXX` canonical form, tolerating case, spaces and dashes. */
export function normalizeTrackingOrderNumber(raw: string): string | null {
  const compact = raw.toUpperCase().replace(/[\s-]+/g, '');
  const match = TRACKING_ORDER_NUMBER_REGEX.exec(compact);
  return match ? `CMD-${match[1]}-${match[2]}` : null;
}

export interface AdminLowStockProductAlert {
  productId: string;
  slug: string;
  sku: string;
  title: string;
  saleMode: ProductSaleMode;
  availableForSale: number;
  lowStockThreshold: number;
  activeReserved: number;
}

export interface AdminDashboardKpis {
  ordersTodayCount: number;
  ordersTodayRevenueCents: number;
  pendingPreordersCount: number;
  activeReservationsCount: number;
  activeReservedUnits: number;
  lowStockCount: number;
  lowStockProducts: AdminLowStockProductAlert[];
  pendingReviewsCount: number;
  generatedAt: string;
}

/**
 * Computes admin dashboard KPIs from raw DB aggregates using `computeProductAvailability`
 * so `disponible_vente` and low-stock thresholds share the single source of truth.
 */
export function buildAdminDashboardKpis(
  raw: AdminDashboardRawData,
  now: Date = new Date(),
): AdminDashboardKpis {
  let activeReservedUnits = 0;
  const lowStockProducts: AdminLowStockProductAlert[] = [];

  for (const product of raw.activeProducts) {
    const reserved = Math.max(0, Math.trunc(raw.activeReservedByProductId[product.id] ?? 0));
    activeReservedUnits += reserved;

    const availability = computeProductAvailability({
      saleMode: product.saleMode,
      stockQuantity: product.stockQuantity,
      preorderQuota: product.preorderQuota,
      preorderSoldCount: product.preorderSoldCount,
      preorderShipWindow: product.preorderShipWindow,
      activeReservedQuantity: reserved,
    });

    if (availability.availableForSale <= product.lowStockThreshold) {
      lowStockProducts.push({
        productId: product.id,
        slug: product.slug,
        sku: product.sku,
        title: product.title,
        saleMode: product.saleMode,
        availableForSale: availability.availableForSale,
        lowStockThreshold: product.lowStockThreshold,
        activeReserved: availability.activeReserved,
      });
    }
  }

  lowStockProducts.sort((a, b) => {
    if (a.availableForSale !== b.availableForSale) {
      return a.availableForSale - b.availableForSale;
    }
    return a.title.localeCompare(b.title, 'fr');
  });

  return {
    ordersTodayCount: Math.max(0, Math.trunc(raw.ordersTodayCount)),
    ordersTodayRevenueCents: Math.max(0, Math.trunc(raw.ordersTodayRevenueCents)),
    pendingPreordersCount: Math.max(0, Math.trunc(raw.pendingPreordersCount)),
    activeReservationsCount: Math.max(0, Math.trunc(raw.activeReservationIntentsCount)),
    activeReservedUnits,
    lowStockCount: lowStockProducts.length,
    lowStockProducts,
    pendingReviewsCount: 0,
    generatedAt: now.toISOString(),
  };
}

export interface TrackingContext {
  clientIpKey: string;
  now?: Date;
}

export interface CheckoutOrdersModule {
  /** `/compte`: history of the signed-in account, filtered exclusively by `user_id`. */
  listOrdersForUser(userId: string): Promise<AccountOrderSummary[]>;
  /** `/suivi`: order number + (email | postal code). Neutral on any refusal. */
  lookupTrackingByOrderNumber(
    rawInput: unknown,
    context: TrackingContext,
  ): Promise<TrackingVerifiedResult>;
  /** `/suivi/[token]` render: summary only, detail when a valid proof cookie is given. */
  lookupTrackingByToken(
    rawToken: string,
    context: { proofCookie?: string | null; now?: Date },
  ): Promise<TrackingTokenResult>;
  /** `/suivi/[token]` secondary verification (email | postal code). */
  verifyTrackingSecondary(
    rawToken: string,
    rawSecondary: unknown,
    context: TrackingContext,
  ): Promise<TrackingVerifiedResult>;
  reserveCheckoutIntent(
    rawInput: unknown,
    now?: Date,
  ): Promise<CheckoutOrderResult<ReserveCheckoutIntentResult>>;
  releaseCheckoutDraft(
    rawInput: unknown,
    now?: Date,
  ): Promise<CheckoutOrderResult<ReleaseCheckoutDraftResult>>;
  initiatePayment(
    rawInput: unknown,
    context: InitiatePaymentContext,
  ): Promise<CheckoutOrderResult<InitiatePaymentResult>>;
  getPaymentStatus(
    rawInput: {
      checkoutSessionToken: string;
      checkoutIntentId?: string | null;
    },
    now?: Date,
  ): Promise<CheckoutOrderResult<CheckoutPaymentStatusResult>>;
  handleStripeWebhook(
    rawBody: string,
    signatureHeader: string | null,
    now?: Date,
  ): Promise<StripeWebhookResult>;
  runExpirationCron(now?: Date): Promise<ExpirationCronResult>;
  getRecoveryIntent(
    rawToken: string,
    context: RecoveryContext,
  ): Promise<RecoveryIntentResult>;
  getAdminDashboardKpis(now?: Date): Promise<AdminDashboardKpis>;
}

export interface ExpirationCronCounters {
  expiredIntents: number;
  cancelFailures: number;
  purgedRateLimits: number;
  purgedIntents: number;
  refundsRetried: number;
}

export type ExpirationCronResult =
  | ({ ok: true; skipped: false } & ExpirationCronCounters)
  | { ok: true; skipped: true }
  | { ok: false; code: 'INTERNAL_ERROR' };

export const CRON_EXPIRATION_BATCH_SIZE = 100;
export const CRON_EXPIRATION_MAX_BATCHES = 5;
export const CRON_INTENT_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;
export const CRON_REFUND_MIN_AGE_MS = 2 * 60 * 1_000;
export const CRON_REFUND_MAX_PER_RUN = 20;

export type StripeWebhookResult =
  | { ok: true; handled: boolean; duplicate: boolean; outcome: PaymentWebhookOutcome | 'UNHANDLED_TYPE' }
  | { ok: false; code: 'INVALID_SIGNATURE' | 'INTERNAL_ERROR' };

const STRIPE_PROVIDER = 'stripe';
const WEBHOOK_ACTIONS: Record<string, PaymentWebhookAction> = {
  'payment_intent.succeeded': 'CONFIRM',
  'payment_intent.payment_failed': 'RELEASE',
  'payment_intent.canceled': 'RELEASE',
};

export interface CheckoutOrdersModuleDeps {
  repository: CheckoutRepository;
  getStoreSettings: () => Promise<StoreSettings>;
  getHmacSecret?: () => string;
  rateLimitStore?: RateLimitStore;
  paymentProvider?: PaymentProvider;
  /** Post-commit transactional emails (best effort, optional). */
  notifications?: NotificationsModule;
  /** Public site origin used in email links; defaults to `NEXT_PUBLIC_SITE_URL`. */
  getSiteUrl?: () => string;
}

class CheckoutRollbackError extends Error {
  readonly failure: CheckoutOrderResult<never>;

  constructor(failure: CheckoutOrderResult<never>) {
    super(failure.ok ? 'unexpected' : failure.message);
    this.failure = failure;
  }
}

function checkoutError(
  code: ActionErrorCode,
  reason: CheckoutErrorReason,
  message: string,
  options?: {
    field?: string;
    fieldErrors?: Record<string, string>;
    details?: CheckoutErrorDetails;
  },
): CheckoutOrderResult<never> {
  return {
    ok: false,
    code,
    reason,
    message,
    ...(options?.field ? { field: options.field } : {}),
    ...(options?.fieldErrors ? { fieldErrors: options.fieldErrors } : {}),
    ...(options?.details ? { details: options.details } : {}),
  };
}

function mapStoreSettingsRow(row: StoreSettingsRow): StoreSettings {
  const vatEnabled = row.vatEnabled && row.vatRateBps > 0;
  return {
    id: 1,
    storeName: row.storeName,
    brandSubtitle: row.brandSubtitle,
    contactEmail: row.contactEmail,
    adminAlertEmail: row.adminAlertEmail,
    siret: row.siret,
    instagramUrl: row.instagramUrl,
    pickupSummary: row.pickupSummary,
    pickupAddress: row.pickupAddress,
    pickupInstructions: row.pickupInstructions,
    reservationTtlMinutes: Math.max(1, row.reservationTtlMinutes),
    vatEnabled,
    vatRateBps: vatEnabled ? row.vatRateBps : 0,
    vatMention: row.vatMention,
    updatedAt: row.updatedAt,
  };
}

function mergeRequestedItems(items: readonly CartItemInput[]): CartItemInput[] {
  const merged = new Map<string, number>();
  for (const item of items) {
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
  }
  return Array.from(merged.entries()).map(([productId, quantity]) => ({
    productId,
    quantity,
  }));
}

function validatePromotions(
  records: readonly PromotionWithTargetsRecord[],
): PromotionWithTargetsRecord[] {
  const valid: PromotionWithTargetsRecord[] = [];
  for (const record of records) {
    const parsed = promotionRowSchema.safeParse(record.promotion);
    if (!parsed.success) {
      continue;
    }
    valid.push({
      promotion: parsed.data,
      targetProductIds: record.targetProductIds,
      targetCategoryIds: record.targetCategoryIds,
    });
  }
  return valid;
}

function validateShippingZones(
  records: readonly ShippingZoneWithRatesRecord[],
): ShippingZoneWithRatesRecord[] {
  const valid: ShippingZoneWithRatesRecord[] = [];
  for (const record of records) {
    const parsedZone = shippingZoneRowSchema.safeParse(record.zone);
    if (!parsedZone.success) {
      continue;
    }
    const validRates = record.rates.flatMap((rate) => {
      const parsedRate = shippingRateRowSchema.safeParse(rate);
      return parsedRate.success ? [parsedRate.data] : [];
    });
    valid.push({
      zone: parsedZone.data,
      rates: validRates,
    });
  }
  return valid;
}

function isConfirmedStatus(status: CheckoutIntentStatus): boolean {
  return status === 'CONFIRMED' || status === 'EXPIRED_RECOVERY_CONFIRMED';
}

function isTerminalFailureStatus(status: CheckoutIntentStatus): boolean {
  return (
    status === 'EXPIRED' ||
    status === 'EXPIRED_REFUNDED' ||
    status === 'OVERSOLD_REFUNDED' ||
    status === 'RELEASED'
  );
}

/**
 * Atomic checkout reservation domain module adhering to AD-1, AD-2, AD-3.
 * Executes stock, preorder quota, promotion redemption, shipping, and price checks
 * inside a short PostgreSQL transaction using sorted `FOR UPDATE` row locks.
 */
export function createCheckoutOrdersModule(
  deps: CheckoutOrdersModuleDeps,
): CheckoutOrdersModule {
  async function executeReservation(
    input: ReserveCheckoutIntentInput,
    now: Date,
  ): Promise<
    CheckoutOrderResult<{
      reservation: ReserveCheckoutIntentResult;
      supersededPaymentIntentIds: string[];
    }>
  > {
    const normalizedEmail = normalizeGuestEmail(input.customer.email);
    const sessionTokenHash = sha256Hex(input.checkoutSessionToken);

    let hmacSecret: string;
    try {
      hmacSecret = deps.getHmacSecret
        ? deps.getHmacSecret()
        : resolveCheckoutHmacSecret();
    } catch {
      console.error('[checkout-orders] missing CHECKOUT_HMAC_SECRET in production');
      return checkoutError(
        'INTERNAL_ERROR',
        'INTERNAL_ERROR',
        'La configuration de sécurité du paiement est incomplète.',
      );
    }

    const customerKeyHash = computeCustomerKeyHash({
      userId: input.userId ?? null,
      normalizedEmail,
      hmacSecret,
    });

    const mergedItems = mergeRequestedItems(input.items);
    const sortedUniqueProductIds = Array.from(
      new Set(mergedItems.map((item) => item.productId)),
    ).sort((a, b) => a.localeCompare(b));

    try {
      const txResult = await deps.repository.withTransaction(async (tx) => {
        // 0. Serialize concurrent operations for the same checkout session
        await tx.lockSession(sessionTokenHash);

        // 1. Lock products in deterministic ascending ID order (`FOR UPDATE`)
        const lockedProducts = await tx.lockProductsForUpdate(sortedUniqueProductIds);
        const productsById = new Map<string, CartProductRecord>();
        for (const record of lockedProducts) {
          if (record.product.isActive && record.product.deletedAt === null) {
            productsById.set(record.product.id, record);
          }
        }

        // 2. Lock promotions in deterministic ascending ID order (`FOR UPDATE`)
        const lockedPromotions = await tx.lockPromotionsForUpdate(
          input.promoCode ?? null,
        );

        // 3. Release any previous active reservation owned by the same checkout session
        const releasedPrev = await tx.releaseSessionReservations(sessionTokenHash, now);

        // 4. Query active reservations from other sessions (`reserved_pool = products.sale_mode`)
        const activeReservedMap = await tx.countActiveReservedByProductIds(
          sortedUniqueProductIds,
          now,
        );

          // 5. Compute availability & verify requested quantities atomically
          const availabilityByProductId: Record<string, ProductAvailabilityResult> = {};
          for (const item of mergedItems) {
            const record = productsById.get(item.productId);
            if (!record) {
              throw new CheckoutRollbackError(
                checkoutError(
                  'CONFLICT',
                  'OUT_OF_STOCK',
                  'Un article de votre panier n’est plus disponible à la vente.',
                  { details: { productId: item.productId, availableForSale: 0 } },
                ),
              );
            }

            const activeReservedQuantity = Math.max(
              0,
              Math.trunc(activeReservedMap[item.productId] ?? 0),
            );
            const availability = computeProductAvailability({
              saleMode: record.product.saleMode,
              stockQuantity: record.product.stockQuantity,
              preorderQuota: record.product.preorderQuota,
              preorderSoldCount: record.product.preorderSoldCount,
              preorderShipWindow: record.product.preorderShipWindow,
              activeReservedQuantity,
            });
            availabilityByProductId[item.productId] = availability;

            if (availability.availableForSale < item.quantity) {
              if (
                availability.availableForSale === 0 &&
                availability.grossCapacity > 0 &&
                availability.activeReserved > 0
              ) {
                throw new CheckoutRollbackError(
                  checkoutError(
                    'CONFLICT',
                    'TEMPORARILY_UNAVAILABLE',
                    `« ${record.product.title} » est temporairement indisponible en raison de réservations en cours.`,
                    {
                      details: {
                        productId: record.product.id,
                        availableForSale: availability.availableForSale,
                      },
                    },
                  ),
                );
              }
              throw new CheckoutRollbackError(
                checkoutError(
                  'CONFLICT',
                  'OUT_OF_STOCK',
                  availability.availableForSale === 0
                    ? `« ${record.product.title} » est épuisé.`
                    : `Il ne reste que ${availability.availableForSale} exemplaire(s) disponible(s) pour « ${record.product.title} ».`,
                  {
                    details: {
                      productId: record.product.id,
                      availableForSale: availability.availableForSale,
                    },
                  },
                ),
              );
            }
          }

          // 6. Load settings & active shipping zones
          const [settingsRow, rawZones] = await Promise.all([
            tx.findStoreSettings(),
            tx.findActiveShippingZonesWithRates(),
          ]);
          const storeSettings = settingsRow
            ? mapStoreSettingsRow(settingsRow)
            : await deps.getStoreSettings();

          // 7. Fetch promotion usage counts BEFORE pricing so exhausted automatic campaigns are skipped
          const validPromotions = validatePromotions(lockedPromotions);
          const usageMap =
            validPromotions.length > 0
              ? await tx.getPromotionUsageCounts(
                  validPromotions.map((entry) => entry.promotion.id),
                  customerKeyHash,
                  now,
                )
              : {};

          const automaticCampaigns = validPromotions.filter((entry) => {
            const promo = entry.promotion;
            if (promo.code !== null || !promo.isActive) {
              return false;
            }
            const usage = usageMap[promo.id] ?? {
              activeReservedCount: 0,
              confirmedCount: 0,
              customerUsedCount: 0,
            };
            const effectiveGlobalUsed =
              Math.max(promo.usedCount, usage.confirmedCount) +
              usage.activeReservedCount;
            if (promo.maxUses !== null && effectiveGlobalUsed >= promo.maxUses) {
              return false;
            }
            if (
              promo.maxUsesPerCustomer !== null &&
              usage.customerUsedCount >= promo.maxUsesPerCustomer
            ) {
              return false;
            }
            return true;
          });

          const promoCandidate = input.promoCode
            ? (validPromotions.find(
                (entry) => entry.promotion.code === input.promoCode,
              ) ?? null)
            : null;

          const cart = calculateCartPricing({
            requestedItems: mergedItems,
            productsById,
            availabilityByProductId,
            automaticCampaigns,
            promoCandidate,
            requestedPromoCode: input.promoCode ?? null,
            storeSettings,
            now,
          });

          if (input.promoCode && cart.promoRejection) {
            const isLimit = cart.promoRejection.reason === 'CODE_EXHAUSTED';
            throw new CheckoutRollbackError(
              checkoutError(
                'CONFLICT',
                isLimit ? 'PROMO_LIMIT_REACHED' : 'PROMO_NOT_APPLICABLE',
                cart.promoRejection.message,
                { field: 'promoCode' },
              ),
            );
          }

          // 8. Enforce global `max_uses` and `max_uses_per_customer` on explicitly requested promo code
          if (cart.appliedPromo) {
            const promoById = new Map(
              validPromotions.map((entry) => [entry.promotion.id, entry.promotion]),
            );
            const promo = promoById.get(cart.appliedPromo.id);
            if (promo) {
              const usage = usageMap[promo.id] ?? {
                activeReservedCount: 0,
                confirmedCount: 0,
                customerUsedCount: 0,
              };
              const effectiveGlobalUsed =
                Math.max(promo.usedCount, usage.confirmedCount) +
                usage.activeReservedCount;

              if (promo.maxUses !== null && effectiveGlobalUsed >= promo.maxUses) {
                throw new CheckoutRollbackError(
                  checkoutError(
                    'CONFLICT',
                    'PROMO_LIMIT_REACHED',
                    'Ce code promotionnel a atteint sa limite d’utilisation.',
                    {
                      field: 'promoCode',
                      details: { promotionId: promo.id },
                    },
                  ),
                );
              }

              if (
                promo.maxUsesPerCustomer !== null &&
                usage.customerUsedCount >= promo.maxUsesPerCustomer
              ) {
                throw new CheckoutRollbackError(
                  checkoutError(
                    'CONFLICT',
                    'PROMO_LIMIT_REACHED',
                    'Vous avez déjà atteint la limite d’utilisation autorisée pour cette offre.',
                    {
                      field: 'promoCode',
                      details: { promotionId: promo.id },
                    },
                  ),
                );
              }
            }
          }

          const appliedPromotions = [
            ...cart.appliedAutoCampaigns.map((c) => ({
              id: c.id,
              discountCents: c.discountCents,
            })),
            ...(cart.appliedPromo
              ? [
                  {
                    id: cart.appliedPromo.id,
                    discountCents: cart.appliedPromo.discountCents,
                  },
                ]
              : []),
          ];

          // 9. Authoritatively compute shipping and enforce explicit selection & `PRICE_CHANGED`
          const validZones = validateShippingZones(rawZones);
          const quote = calculateCheckoutShipping({
            cart,
            countryCode: input.customer.countryCode,
            postalCode: input.customer.postalCode,
            zonesWithRates: validZones,
            storeSettings,
            selectedZoneCode: input.shipping.selectedZoneCode ?? null,
            selectedRateId: input.shipping.selectedRateId ?? null,
            selectedCarrierMethod: input.shipping.selectedCarrierMethod ?? null,
            now,
          });

          if (!quote.selectedOption) {
            throw new CheckoutRollbackError(
              checkoutError(
                'CONFLICT',
                'SHIPPING_UNAVAILABLE',
                quote.unavailableNotices[0] ??
                  'Aucun mode de livraison disponible pour votre panier et cette destination.',
              ),
            );
          }

          if (
            (input.shipping.selectedRateId &&
              quote.selectedOption.rateId !== input.shipping.selectedRateId) ||
            (input.shipping.selectedZoneCode &&
              quote.selectedOption.zoneCode !== input.shipping.selectedZoneCode) ||
            (input.shipping.selectedCarrierMethod &&
              quote.selectedOption.carrierMethod !==
                input.shipping.selectedCarrierMethod)
          ) {
            throw new CheckoutRollbackError(
              checkoutError(
                'CONFLICT',
                'SHIPPING_UNAVAILABLE',
                'L’option de livraison sélectionnée n’est plus disponible pour votre panier.',
              ),
            );
          }

          if (
            quote.selectedOption.requiresRelayPoint &&
            (!input.shipping.relayPointName ||
              input.shipping.relayPointName.trim().length < 3)
          ) {
            throw new CheckoutRollbackError(
              checkoutError(
                'VALIDATION_ERROR',
                'VALIDATION_ERROR',
                'Veuillez indiquer le Point Relais souhaité (au moins 3 caractères).',
                { field: 'shipping.relayPointName' },
              ),
            );
          }

          if (quote.totalTtcCents !== input.expectedTotalTtcCents) {
            throw new CheckoutRollbackError(
              checkoutError(
                'CONFLICT',
                'PRICE_CHANGED',
                'Le montant de votre commande a évolué depuis votre dernier calcul. Veuillez vérifier le récapitulatif mis à jour.',
                {
                  details: {
                    expectedTotalTtcCents: input.expectedTotalTtcCents,
                    serverTotalTtcCents: quote.totalTtcCents,
                  },
                },
              ),
            );
          }

          // 10. Persist `checkout_intents`, `stock_reservations`, and `promotion_redemptions`
          const ttlMinutes = Math.max(1, storeSettings.reservationTtlMinutes || 10);
          const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);
          const checkoutIntentId = randomUUID();
          const { rawToken: recoveryToken, tokenHash: recoveryTokenHash } =
            deriveRecoveryToken(hmacSecret, checkoutIntentId);

          const itemsSnapshotJson: CheckoutIntentItemSnapshot[] = cart.items.map(
            (line) => ({
              productId: line.productId,
              slug: line.slug,
              sku: line.sku,
              title: line.title,
              unitPriceCents: line.unitPriceCents,
              quantity: line.quantity,
              reservedPool: line.saleMode,
              shipWindow: line.shipWindow,
              weightGrams: line.weightGrams,
              shippingFormat: line.shippingFormat,
              lineSubtotalCents: line.lineSubtotalCents,
              lineAutoDiscountCents: line.lineAutoDiscountCents,
              linePromoDiscountCents: line.linePromoDiscountCents,
              lineTotalCents: line.lineTotalCents,
            }),
          );

          const customerSnapshotJson: CheckoutCustomerSnapshot = {
            email: normalizedEmail,
            firstName: input.customer.firstName,
            lastName: input.customer.lastName,
            phone: input.customer.phone ?? null,
            addressLine1: input.customer.addressLine1,
            addressLine2: input.customer.addressLine2 ?? null,
            postalCode: input.customer.postalCode,
            city: input.customer.city,
            countryCode: input.customer.countryCode,
            billingSameAsShipping: input.customer.billingSameAsShipping,
            billingFullName: input.customer.billingSameAsShipping
              ? null
              : (input.customer.billingFullName ?? null),
            billingAddressLine1: input.customer.billingSameAsShipping
              ? null
              : (input.customer.billingAddressLine1 ?? null),
            billingPostalCode: input.customer.billingSameAsShipping
              ? null
              : (input.customer.billingPostalCode ?? null),
            billingCity: input.customer.billingSameAsShipping
              ? null
              : (input.customer.billingCity ?? null),
            billingCountryCode: input.customer.billingSameAsShipping
              ? null
              : (input.customer.billingCountryCode ?? input.customer.countryCode),
          };

          const selectedOpt = quote.selectedOption;
          const shippingSnapshotJson: CheckoutShippingSnapshot = {
            zoneId: selectedOpt.zoneId,
            zoneCode: selectedOpt.zoneCode,
            zoneName: selectedOpt.zoneName,
            rateId: selectedOpt.rateId,
            carrierMethod: selectedOpt.carrierMethod,
            label: selectedOpt.label,
            estimatedDaysLabel: selectedOpt.estimatedDaysLabel,
            formatApplied: selectedOpt.formatApplied,
            totalWeightGrams: quote.totalWeightGrams,
            baseShippingCents: selectedOpt.baseShippingCents,
            effectiveCarrierCents: selectedOpt.effectiveCarrierCents,
            isFreeShipping: selectedOpt.isFreeShipping,
            customsMode: selectedOpt.customsMode,
            customsSurchargeCents: selectedOpt.customsSurchargeCents,
            customsNotice: selectedOpt.customsNotice,
            shippingTotalCents: selectedOpt.shippingTotalCents,
            hideCarrierAddress: selectedOpt.hideCarrierAddress,
            pickupDistrict: selectedOpt.pickupDistrict,
            pickupInstructions: selectedOpt.pickupInstructions,
            relayPointName: selectedOpt.requiresRelayPoint
              ? (input.shipping.relayPointName ?? null)
              : null,
          };

          const pricingSnapshotJson: CheckoutPricingSnapshot = {
            subtotalCents: quote.subtotalCents,
            autoDiscountCents: cart.autoDiscountCents,
            promoDiscountCents: cart.promoDiscountCents,
            totalDiscountCents: quote.totalDiscountCents,
            shippingCents: quote.shippingCents,
            customsSurchargeCents: quote.customsSurchargeCents,
            shippingTotalCents: quote.shippingTotalCents,
            totalTtcCents: quote.totalTtcCents,
            totalHtCents: quote.totalHtCents,
            vatCents: quote.vatCents,
            vatEnabled: quote.vatEnabled,
            vatRateBps: quote.vatRateBps,
            vatMention: quote.vatMention,
            currency: 'eur',
            appliedAutoCampaigns: cart.appliedAutoCampaigns.map((c) => ({
              id: c.id,
              name: c.name,
              discountCents: c.discountCents,
            })),
            appliedPromo:
              cart.appliedPromo && cart.appliedPromo.code
                ? {
                    id: cart.appliedPromo.id,
                    name: cart.appliedPromo.name,
                    code: cart.appliedPromo.code,
                    discountCents: cart.appliedPromo.discountCents,
                  }
                : null,
          };

          const orderType: OrderType = cart.orderType;
          const insertedIntent = await tx.insertCheckoutIntent({
            id: checkoutIntentId,
            checkoutSessionTokenHash: sessionTokenHash,
            recoveryTokenHash,
            userId: input.userId ?? null,
            guestEmail: normalizedEmail,
            customerKeyHash,
            orderType,
            consolidatedShipWindow: cart.consolidatedShipWindow,
            cgvAcceptedAt: now,
            shippingZoneCode: selectedOpt.zoneCode,
            shippingCarrierMethod: selectedOpt.carrierMethod,
            shippingRateId: selectedOpt.rateId,
            promoCode: cart.appliedPromo?.code ?? null,
            promotionId: cart.appliedPromo?.id ?? null,
            subtotalCents: quote.subtotalCents,
            autoDiscountCents: cart.autoDiscountCents,
            promoDiscountCents: cart.promoDiscountCents,
            totalDiscountCents: quote.totalDiscountCents,
            shippingCents: quote.shippingCents,
            customsSurchargeCents: quote.customsSurchargeCents,
            shippingTotalCents: quote.shippingTotalCents,
            totalTtcCents: quote.totalTtcCents,
            totalHtCents: quote.totalHtCents,
            vatCents: quote.vatCents,
            vatEnabled: quote.vatEnabled,
            vatRateBps: quote.vatRateBps,
            vatMention: quote.vatMention,
            currency: 'eur',
            itemsSnapshotJson,
            customerSnapshotJson,
            shippingSnapshotJson,
            pricingSnapshotJson,
            expiresAt,
            now,
          });

          const reservationRecords: InsertStockReservationRecord[] = cart.items.map(
            (line) => ({
              checkoutIntentId: insertedIntent.id,
              productId: line.productId,
              checkoutSessionTokenHash: sessionTokenHash,
              reservedPool: line.saleMode,
              quantity: line.quantity,
              expiresAt,
              now,
            }),
          );
          await tx.insertStockReservations(reservationRecords);

          if (appliedPromotions.length > 0) {
            const redemptionRecords: InsertPromotionRedemptionRecord[] =
              appliedPromotions.map((applied) => ({
                promotionId: applied.id,
                checkoutIntentId: insertedIntent.id,
                checkoutSessionTokenHash: sessionTokenHash,
                customerKeyHash,
                discountCents: applied.discountCents,
                expiresAt,
                now,
              }));
            await tx.insertPromotionRedemptions(redemptionRecords);
          }

          return {
            reservation: {
              checkoutIntentId: insertedIntent.id,
              checkoutSessionTokenHash: sessionTokenHash,
              recoveryToken,
              orderType,
              consolidatedShipWindow: cart.consolidatedShipWindow,
              reservationTtlMinutes: ttlMinutes,
              expiresAt: expiresAt.toISOString(),
              quote,
              reservedLines: cart.items.map((line) => ({
                productId: line.productId,
                quantity: line.quantity,
                reservedPool: line.saleMode,
                shipWindow: line.shipWindow,
              })),
            },
            supersededPaymentIntentIds: releasedPrev.releasedPaymentIntentIds ?? [],
          };
        });

      return { ok: true, data: txResult };
    } catch (error) {
      if (error instanceof CheckoutRollbackError) {
        return error.failure;
      }
      console.error('[checkout-orders] reserveCheckoutIntent failed');
      return checkoutError(
        'INTERNAL_ERROR',
        'INTERNAL_ERROR',
        'Impossible de réserver vos articles pour le moment. Merci de réessayer.',
      );
    }
  }

  const STRIPE_RECEIPT_URL_PREFIX = 'https://pay.stripe.com/';

  // ---- Guest tracking (anti-enumeration) ----

  function trackingSecret(): string {
    return deps.getHmacSecret ? deps.getHmacSecret() : resolveCheckoutHmacSecret();
  }

  /** Compares email (contains `@`) or postal code in constant time. Always does the same work. */
  function matchesSecondary(order: TrackingOrderRecord | null, rawSecondary: string): boolean {
    const candidate = rawSecondary.trim();
    const isEmail = candidate.includes('@');
    const provided = isEmail
      ? normalizeGuestEmail(candidate)
      : candidate.replace(/\s+/g, '').toUpperCase();
    const expectedA = order
      ? isEmail
        ? normalizeGuestEmail(order.guestEmail)
        : order.postalCode.replace(/\s+/g, '').toUpperCase()
      : TRACKING_DUMMY_VALUE;
    const expectedB = order
      ? isEmail
        ? normalizeGuestEmail(order.customerEmail)
        : expectedA
      : TRACKING_DUMMY_VALUE;
    const a = safeEqualStrings(provided, expectedA);
    const b = safeEqualStrings(provided, expectedB);
    return order !== null && (a || b);
  }

  function toTrackingSummary(order: TrackingOrderRecord): TrackingSummary {
    return {
      orderNumber: order.orderNumber,
      status: order.status,
      statusLabel: trackingStatusLabel(order.status),
      isPreorder: order.status === 'PREORDER_PAID',
      consolidatedShipWindow: order.consolidatedShipWindow,
      lines: order.lines.map((line) => ({
        title: line.title,
        quantity: line.quantity,
        lineTotalCents: line.lineTotalCents,
        shipWindow: line.shipWindow,
      })),
    };
  }

  async function ensureReceiptUrl(order: TrackingOrderRecord): Promise<string | null> {
    if (order.receiptUrl) {
      return order.receiptUrl;
    }
    if (!deps.paymentProvider || !deps.repository.setOrderReceiptUrl) {
      return null;
    }
    try {
      const url = await deps.paymentProvider.getReceiptUrl(order.paymentIntentId);
      if (!url || !url.startsWith(STRIPE_RECEIPT_URL_PREFIX)) {
        return null;
      }
      await deps.repository.setOrderReceiptUrl({ orderId: order.orderId, receiptUrl: url });
      return url;
    } catch {
      console.warn('[checkout-orders] on-demand Stripe receipt failed');
      return null;
    }
  }

  async function toTrackingDetail(order: TrackingOrderRecord): Promise<TrackingDetail> {
    const receiptUrl = await ensureReceiptUrl(order);
    let pickup: TrackingDetail['pickup'] = null;
    if (order.carrierMethod === 'LOCAL_PICKUP') {
      try {
        const settings = await deps.getStoreSettings();
        pickup = {
          address: settings.pickupAddress,
          instructions: settings.pickupInstructions,
        };
      } catch {
        pickup = null;
      }
    }
    return {
      ...toTrackingSummary(order),
      totalTtcCents: order.totalTtcCents,
      paidAt: order.paidAt.toISOString(),
      address: {
        fullName: `${order.firstName} ${order.lastName}`.trim(),
        line1: order.addressLine1,
        line2: order.addressLine2,
        postalCode: order.postalCode,
        city: order.city,
        countryCode: order.countryCode,
      },
      shippingLabel: order.shippingLabel,
      pickup,
      receiptUrl,
    };
  }

  async function verifiedResult(
    order: TrackingOrderRecord,
    now: Date,
  ): Promise<TrackingVerifiedResult> {
    const detail = await toTrackingDetail(order);
    const value = signTrackingProofCookie(
      { orderId: order.orderId, issuedAt: now.getTime() },
      trackingSecret(),
    );
    return {
      kind: 'verified',
      detail,
      proofCookie: { value, maxAgeSeconds: Math.floor(TRACKING_PROOF_MAX_AGE_MS / 1000) },
    };
  }

  /** Per-IP bucket, then per-order-identity bucket (computed from the input, not from the DB). */
  async function consumeTrackingAttempt(
    context: TrackingContext,
    now: Date,
    orderIdentity: string,
  ): Promise<boolean> {
    const store = deps.rateLimitStore!;
    const ip = await store.consume({
      key: buildRateLimitKey('order-tracking', context.clientIpKey),
      limit: TRACKING_RATE_LIMIT_MAX,
      windowSeconds: TRACKING_RATE_LIMIT_WINDOW_SECONDS,
      now,
    });
    if (!ip.allowed) {
      return false;
    }
    const perOrder = await store.consume({
      key: buildRateLimitKey('order-tracking-order', sha256Hex(orderIdentity)),
      limit: TRACKING_RATE_LIMIT_MAX,
      windowSeconds: TRACKING_RATE_LIMIT_WINDOW_SECONDS,
      now,
    });
    return perOrder.allowed;
  }

  /** Best-effort, post-commit: never throws, never logs PII. */
  async function recordStripeReceipt(orderId: string, paymentIntentId: string): Promise<void> {
    try {
      if (!deps.paymentProvider || !deps.repository.setOrderReceiptUrl) {
        return;
      }
      const url = await deps.paymentProvider.getReceiptUrl(paymentIntentId);
      if (!url) {
        console.warn('[checkout-orders] Stripe receipt not available');
        return;
      }
      if (!url.startsWith(STRIPE_RECEIPT_URL_PREFIX)) {
        console.warn('[checkout-orders] Stripe receipt URL rejected (unexpected host)');
        return;
      }
      await deps.repository.setOrderReceiptUrl({ orderId, receiptUrl: url });
    } catch {
      console.warn('[checkout-orders] recording Stripe receipt failed');
    }
  }

  // ---- Post-commit transactional emails (best effort, never throw, no PII in logs) ----

  /** Returns null in production when the public site URL is not configured (no localhost links). */
  function resolveSiteUrl(): string | null {
    const raw = (
      (deps.getSiteUrl ? deps.getSiteUrl() : getSiteOrigin()) ?? ''
    ).trim();
    if (!raw) {
      return isProductionRuntime() ? null : 'http://localhost:3000';
    }
    return raw.replace(/\/+$/, '');
  }

  function resolveSecret(): string {
    return deps.getHmacSecret ? deps.getHmacSecret() : resolveCheckoutHmacSecret();
  }

  async function notifyOrderConfirmation(orderId: string, now: Date): Promise<void> {
    try {
      if (!deps.notifications || !deps.repository.findOrderEmailData) {
        return;
      }
      const order = await deps.repository.findOrderEmailData(orderId);
      if (!order) {
        return;
      }
      const siteUrl = resolveSiteUrl();
      if (!siteUrl) {
        console.error(
          `[checkout-orders] ORDER_CONFIRMATION email skipped: NEXT_PUBLIC_SITE_URL missing (${orderId})`,
        );
        return;
      }
      const { rawToken } = deriveTrackingToken(resolveSecret(), order.orderNumber);
      await deps.notifications.sendOrderConfirmation(
        {
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          to: order.guestEmail,
          firstName: order.firstName,
          lines: order.lines.map((line) => ({
            title: line.title,
            quantity: line.quantity,
            lineTotalCents: line.lineTotalCents,
            isPreorder: line.reservedPool === 'PREORDER',
            shipWindow: line.shipWindow,
          })),
          discountCents: order.totalDiscountCents,
          shippingLabel: order.shippingLabel,
          shippingTotalCents: order.shippingTotalCents,
          totalTtcCents: order.totalTtcCents,
          vatEnabled: order.vatEnabled,
          vatCents: order.vatCents,
          vatMention: order.vatMention,
          isPreorder: order.orderType === 'PREORDER',
          hasPreorderLines: order.lines.some((line) => line.reservedPool === 'PREORDER'),
          consolidatedShipWindow: order.consolidatedShipWindow,
          isLocalPickup: order.shippingZoneCode === 'LOCAL_TOULOUSE',
          trackingUrl: `${siteUrl}/suivi/${rawToken}`,
          receiptUrl: order.receiptUrl,
        },
        now,
      );
    } catch {
      console.error(`[checkout-orders] order confirmation email failed (${orderId})`);
    }
  }

  async function notifyAdminAlerts(
    orderId: string,
    lowStock: LowStockCrossing[],
    now: Date,
  ): Promise<void> {
    try {
      if (!deps.notifications || !deps.repository.findOrderEmailData) {
        return;
      }
      const adminEmail = ((await deps.getStoreSettings()).adminAlertEmail ?? '').trim();
      if (!adminEmail) {
        console.error(`[checkout-orders] admin alerts skipped: no alert email configured (${orderId})`);
        return;
      }
      const order = await deps.repository.findOrderEmailData(orderId);
      if (!order) {
        return;
      }
      const preorderLines = order.lines.filter((line) => line.reservedPool === 'PREORDER').length;
      const kind =
        preorderLines === 0 ? 'CLASSIC' : preorderLines === order.lines.length ? 'PREORDER' : 'MIXED';
      try {
        await deps.notifications.sendNewOrderAlert(
          {
            orderId: order.orderId,
            orderNumber: order.orderNumber,
            to: adminEmail,
            kind,
            lines: order.lines.map((line) => ({
              title: line.title,
              quantity: line.quantity,
              lineTotalCents: line.lineTotalCents,
              isPreorder: line.reservedPool === 'PREORDER',
            })),
            totalTtcCents: order.totalTtcCents,
            shippingZoneLabel: order.shippingLabel,
          },
          now,
        );
      } catch {
        console.error(`[checkout-orders] new order alert email failed (${orderId})`);
      }
      if (lowStock.length > 0) {
        try {
          await deps.notifications.sendLowStockAlert(
            {
              orderId: order.orderId,
              orderNumber: order.orderNumber,
              to: adminEmail,
              items: lowStock.map((item) => ({
                productId: item.productId,
                title: item.title,
                pool: item.pool,
                remaining: item.remaining,
                threshold: item.threshold,
              })),
            },
            now,
          );
        } catch {
          console.error(`[checkout-orders] low stock alert email failed (${orderId})`);
        }
      }
    } catch {
      console.error(`[checkout-orders] admin alert emails failed (${orderId})`);
    }
  }

  async function notifyPaymentFailed(
    checkoutIntentId: string,
    reason: 'FAILED' | 'EXPIRED',
    now: Date,
  ): Promise<void> {
    try {
      if (!deps.notifications || !deps.repository.findIntentEmailData) {
        return;
      }
      const intent = await deps.repository.findIntentEmailData(checkoutIntentId);
      // A click on "Payer" creates the PaymentIntent: no PI means an abandoned cart.
      if (!intent || !intent.paymentIntentId) {
        return;
      }
      const siteUrl = resolveSiteUrl();
      if (!siteUrl) {
        console.error(
          `[checkout-orders] PAYMENT_FAILED_OR_EXPIRED email skipped: NEXT_PUBLIC_SITE_URL missing (${checkoutIntentId})`,
        );
        return;
      }
      const { rawToken } = deriveRecoveryToken(resolveSecret(), intent.checkoutIntentId);
      await deps.notifications.sendPaymentFailedOrExpired(
        {
          checkoutIntentId: intent.checkoutIntentId,
          to: intent.guestEmail,
          firstName: intent.firstName,
          totalTtcCents: intent.totalTtcCents,
          resumeUrl: `${siteUrl}/commande/reprise/${rawToken}`,
          reason,
        },
        now,
      );
    } catch {
      console.error(`[checkout-orders] payment failed email failed (${checkoutIntentId})`);
    }
  }

  async function notifyAutoRefund(
    checkoutIntentId: string,
    refundedCents: number,
    now: Date,
  ): Promise<void> {
    try {
      if (!deps.notifications || !deps.repository.findIntentEmailData) {
        return;
      }
      const intent = await deps.repository.findIntentEmailData(checkoutIntentId);
      if (!intent) {
        return;
      }
      await deps.notifications.sendAutoRefund(
        {
          checkoutIntentId: intent.checkoutIntentId,
          to: intent.guestEmail,
          firstName: intent.firstName,
          refundedCents,
        },
        now,
      );
    } catch {
      console.error(`[checkout-orders] auto refund email failed (${checkoutIntentId})`);
    }
  }

  // Post-commit refund: idempotent Stripe key, incident kept OPEN on failure (never throws).
  async function runPostCommitRefund(
    refund: NonNullable<ProcessPaymentWebhookResult['refund']>,
    now: Date,
  ): Promise<void> {
    const provider = deps.paymentProvider;
    const resolve = deps.repository.resolvePaymentIncident?.bind(deps.repository);
    if (!provider || !resolve) {
      console.error('[checkout-orders] refund wiring missing');
      return;
    }
    let refundId: string;
    try {
      ({ refundId } = await provider.refundIntent({
        paymentIntentId: refund.paymentIntentId,
        amountCents: refund.amountCents,
        idempotencyKey: refund.idempotencyKey,
        reason: 'requested_by_customer',
      }));
    } catch {
      console.error('[checkout-orders] automatic refund failed, incident left open');
      try {
        await resolve({
          incidentId: refund.incidentId,
          status: 'OPEN',
          kind: 'REFUND_FAILED',
          now,
        });
      } catch {
        console.error('[checkout-orders] unable to flag refund incident');
      }
      return;
    }
    try {
      await resolve({
        incidentId: refund.incidentId,
        status: 'RESOLVED',
        details: { refundId },
        now,
      });
    } catch {
      console.error(
        `[checkout-orders] refund issued but incident ${refund.incidentId} not resolved`,
      );
    }
    if (refund.checkoutIntentId) {
      await notifyAutoRefund(refund.checkoutIntentId, refund.amountCents, now);
    }
  }

  return {
    async listOrdersForUser(userId: string): Promise<AccountOrderSummary[]> {
      if (!z.string().uuid().safeParse(userId).success || !deps.repository.listOrdersForUser) {
        return [];
      }
      const records = await deps.repository.listOrdersForUser(userId);
      return records.map((record) => ({
        orderNumber: record.orderNumber,
        status: record.status,
        statusLabel: trackingStatusLabel(record.status),
        isPreorder: record.orderType === 'PREORDER',
        totalTtcCents: record.totalTtcCents,
        paidAt: record.paidAt.toISOString(),
        receiptUrl: record.receiptUrl,
      }));
    },

    async reserveCheckoutIntent(
      rawInput: unknown,
      now = new Date(),
    ): Promise<CheckoutOrderResult<ReserveCheckoutIntentResult>> {
      const parsed = reserveCheckoutIntentInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path.join('.') || 'form';
          if (!fieldErrors[key]) {
            fieldErrors[key] = issue.message;
          }
        }
        const firstIssue = parsed.error.issues[0];
        const firstField = firstIssue?.path.join('.') || undefined;
        return checkoutError(
          'VALIDATION_ERROR',
          'VALIDATION_ERROR',
          firstIssue?.message ?? 'Les informations de commande sont invalides.',
          {
            ...(firstField ? { field: firstField } : {}),
            fieldErrors,
          },
        );
      }

      const reserved = await executeReservation(parsed.data, now);
      if (!reserved.ok) {
        return reserved;
      }
      return { ok: true, data: reserved.data.reservation };
    },

    async initiatePayment(
      rawInput: unknown,
      context: InitiatePaymentContext,
    ): Promise<CheckoutOrderResult<InitiatePaymentResult>> {
      const now = context.now ?? new Date();
      const parsedRequest = initiatePaymentRequestSchema.safeParse(rawInput);
      if (!parsedRequest.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsedRequest.error.issues) {
          const key = issue.path.join('.') || 'form';
          if (!fieldErrors[key]) {
            fieldErrors[key] = issue.message;
          }
        }
        const firstIssue = parsedRequest.error.issues[0];
        const firstField = firstIssue?.path.join('.') || undefined;
        return checkoutError(
          'VALIDATION_ERROR',
          'VALIDATION_ERROR',
          firstIssue?.message ?? 'Les informations de commande sont invalides.',
          {
            ...(firstField ? { field: firstField } : {}),
            fieldErrors,
          },
        );
      }

      if (
        !deps.rateLimitStore ||
        !deps.paymentProvider ||
        !deps.repository.attachPaymentIntent ||
        !deps.repository.releaseCheckoutIntentById
      ) {
        console.error('[checkout-orders] payment dependencies not configured');
        return checkoutError(
          'INTERNAL_ERROR',
          'INTERNAL_ERROR',
          'Le service de paiement n’est pas configuré.',
        );
      }

      let rateLimit: Awaited<ReturnType<RateLimitStore['consume']>>;
      try {
        rateLimit = await deps.rateLimitStore.consume({
          key: buildRateLimitKey('checkout-initiate', context.clientIpKey),
          limit: CHECKOUT_INITIATE_RATE_LIMIT_MAX,
          windowSeconds: CHECKOUT_INITIATE_RATE_LIMIT_WINDOW_SECONDS,
          now,
        });
      } catch {
        console.error('[checkout-orders] rateLimitStore.consume failed');
        return checkoutError(
          'INTERNAL_ERROR',
          'INTERNAL_ERROR',
          'Impossible de vérifier les tentatives de paiement pour le moment. Merci de réessayer.',
        );
      }

      if (!rateLimit.allowed) {
        return checkoutError(
          'RATE_LIMITED',
          'RATE_LIMITED',
          'Vous avez effectué trop de tentatives de paiement. Merci de patienter quelques minutes avant de réessayer.',
        );
      }

      const reserved = await executeReservation(
        {
          ...parsedRequest.data,
          checkoutSessionToken: context.checkoutSessionToken,
          userId: context.userId ?? null,
        },
        now,
      );

      if (!reserved.ok) {
        return reserved;
      }

      const { reservation, supersededPaymentIntentIds } = reserved.data;

      // Cancel any superseded PaymentIntents outside the DB transaction
      for (const oldPaymentIntentId of supersededPaymentIntentIds) {
        await deps.paymentProvider.cancelIntent(oldPaymentIntentId).catch(() => {
          console.warn('[checkout-orders] failed to cancel superseded PaymentIntent');
        });
      }

      if (reservation.quote.totalTtcCents < 50) {
        await deps.repository
          .releaseCheckoutIntentById({
            checkoutIntentId: reservation.checkoutIntentId,
            now: new Date(),
          })
          .catch(() => {
            console.error('[checkout-orders] releaseCheckoutIntentById failed for <50 cents');
          });
        return checkoutError(
          'VALIDATION_ERROR',
          'VALIDATION_ERROR',
          'Le montant minimum pour un paiement par carte bancaire est de 0,50 €.',
        );
      }

      // Call Stripe outside the SQL transaction (AD-2 / AD-4 / AD-11)
      let intentResult: Awaited<ReturnType<PaymentProvider['createIntent']>>;
      try {
        intentResult = await deps.paymentProvider.createIntent({
          amountCents: reservation.quote.totalTtcCents,
          currency: 'eur',
          checkoutSessionTokenHash: reservation.checkoutSessionTokenHash,
          idempotencyKey: reservation.checkoutIntentId,
          receiptEmail: normalizeGuestEmail(parsedRequest.data.customer.email),
          metadata: {
            checkout_intent_id: reservation.checkoutIntentId,
            order_type: reservation.orderType,
          },
        });
      } catch {
        console.error('[checkout-orders] Stripe createIntent failed, releasing reservation');
        try {
          await deps.repository.releaseCheckoutIntentById({
            checkoutIntentId: reservation.checkoutIntentId,
            now: new Date(),
          });
        } catch {
          console.error('[checkout-orders] compensation releaseCheckoutIntentById failed');
        }
        return checkoutError(
          'INTERNAL_ERROR',
          'PAYMENT_GATEWAY_ERROR',
          'Le service de paiement par carte bancaire est momentanément indisponible. Vos articles n’ont pas été débités ; merci de réessayer.',
        );
      }

      let attached = false;
      let attachThrew = false;
      try {
        attached = await deps.repository.attachPaymentIntent({
          checkoutIntentId: reservation.checkoutIntentId,
          paymentIntentId: intentResult.paymentIntentId,
          now: new Date(),
        });
      } catch {
        attachThrew = true;
        console.error('[checkout-orders] attachPaymentIntent failed, compensating');
      }

      if (attachThrew || !attached) {
        await deps.paymentProvider
          .cancelIntent(intentResult.paymentIntentId)
          .catch(() => {});
        await deps.repository
          .releaseCheckoutIntentById({
            checkoutIntentId: reservation.checkoutIntentId,
            now: new Date(),
          })
          .catch(() => {});
        if (attachThrew) {
          return checkoutError(
            'INTERNAL_ERROR',
            'INTERNAL_ERROR',
            'Impossible d’enregistrer votre tentative de paiement. Vos articles n’ont pas été débités ; merci de réessayer.',
          );
        }
        return checkoutError(
          'CONFLICT',
          'INTERNAL_ERROR',
          'Votre session de réservation a évolué pendant l’initialisation du paiement. Merci de réessayer.',
        );
      }

      return {
        ok: true,
        data: {
          checkoutIntentId: reservation.checkoutIntentId,
          paymentIntentId: intentResult.paymentIntentId,
          clientSecret: intentResult.clientSecret,
          amountCents: reservation.quote.totalTtcCents,
          currency: 'eur',
          orderType: reservation.orderType,
          consolidatedShipWindow: reservation.consolidatedShipWindow,
          reservationTtlMinutes: reservation.reservationTtlMinutes,
          expiresAt: reservation.expiresAt,
          quote: reservation.quote,
        },
      };
    },

    async releaseCheckoutDraft(
      rawInput: unknown,
      now = new Date(),
    ): Promise<CheckoutOrderResult<ReleaseCheckoutDraftResult>> {
      const parsed = releaseCheckoutDraftInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return checkoutError(
          'VALIDATION_ERROR',
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Jeton de session invalide.',
        );
      }

      const sessionTokenHash = sha256Hex(parsed.data.checkoutSessionToken);
      try {
        const result = await deps.repository.releaseDraftBySessionTokenHash(
          sessionTokenHash,
          now,
        );

        if (deps.paymentProvider && result.releasedPaymentIntentIds) {
          for (const paymentIntentId of result.releasedPaymentIntentIds) {
            await deps.paymentProvider.cancelIntent(paymentIntentId).catch(() => {
              console.warn('[checkout-orders] cancelIntent failed during releaseCheckoutDraft');
            });
          }
        }

        return {
          ok: true,
          data: {
            releasedIntentsCount: result.releasedIntentsCount,
            releasedReservationsCount: result.releasedReservationsCount,
            releasedRedemptionsCount: result.releasedRedemptionsCount,
          },
        };
      } catch {
        console.error('[checkout-orders] releaseCheckoutDraft failed');
        return checkoutError(
          'INTERNAL_ERROR',
          'INTERNAL_ERROR',
          'Impossible de libérer la réservation en cours.',
        );
      }
    },

    async getPaymentStatus(
      rawInput: {
        checkoutSessionToken: string;
        checkoutIntentId?: string | null;
      },
    ): Promise<CheckoutOrderResult<CheckoutPaymentStatusResult>> {
      if (!deps.repository.findLatestCheckoutIntentBySession) {
        return checkoutError(
          'INTERNAL_ERROR',
          'INTERNAL_ERROR',
          'Le suivi de paiement n’est pas configuré.',
        );
      }

      const sessionTokenHash = sha256Hex(rawInput.checkoutSessionToken);
      try {
        const record = await deps.repository.findLatestCheckoutIntentBySession({
          sessionTokenHash,
          checkoutIntentId: rawInput.checkoutIntentId ?? null,
        });

        if (!record) {
          return checkoutError(
            'NOT_FOUND',
            'NOT_FOUND',
            'Aucune tentative de paiement trouvée pour cette session.',
          );
        }

        return {
          ok: true,
          data: {
            checkoutIntentId: record.id,
            status: record.status,
            isConfirmed: isConfirmedStatus(record.status),
            isTerminalFailure: isTerminalFailureStatus(record.status),
            totalTtcCents: record.totalTtcCents,
            currency: record.currency,
            orderType: record.orderType,
            consolidatedShipWindow: record.consolidatedShipWindow,
            expiresAt: record.expiresAt.toISOString(),
            confirmedAt: record.confirmedAt ? record.confirmedAt.toISOString() : null,
          },
        };
      } catch {
        console.error('[checkout-orders] getPaymentStatus failed');
        return checkoutError(
          'INTERNAL_ERROR',
          'INTERNAL_ERROR',
          'Impossible de vérifier le statut du paiement pour le moment.',
        );
      }
    },

    async lookupTrackingByOrderNumber(rawInput, context) {
      const now = context.now ?? new Date();
      if (!deps.rateLimitStore || !deps.repository.findOrderForTracking) {
        console.error('[checkout-orders] tracking dependencies not configured');
        return { kind: 'error' };
      }
      try {
        const parsed = trackingSearchSchema.safeParse(rawInput);
        const orderNumber = parsed.success
          ? normalizeTrackingOrderNumber(parsed.data.orderNumber)
          : null;
        const identity =
          orderNumber ??
          (parsed.success ? `raw:${parsed.data.orderNumber.toUpperCase()}` : 'raw:invalid');
        if (!(await consumeTrackingAttempt(context, now, `order:${identity}`))) {
          return { kind: 'rate_limited' };
        }
        if (!parsed.success || !orderNumber) {
          // Equivalent work for malformed input, then the same neutral answer.
          matchesSecondary(null, parsed.success ? parsed.data.secondary : TRACKING_DUMMY_VALUE);
          return { kind: 'neutral' };
        }
        const order = await deps.repository.findOrderForTracking({ orderNumber });
        const matched = matchesSecondary(order, parsed.data.secondary);
        if (!order || !matched) {
          return { kind: 'neutral' };
        }
        return await verifiedResult(order, now);
      } catch {
        console.error('[checkout-orders] lookupTrackingByOrderNumber failed');
        return { kind: 'error' };
      }
    },

    async lookupTrackingByToken(rawToken, context) {
      const now = context.now ?? new Date();
      if (!deps.repository.findOrderForTracking) {
        console.error('[checkout-orders] tracking dependencies not configured');
        return { kind: 'error' };
      }
      try {
        if (typeof rawToken !== 'string' || !TRACKING_TOKEN_REGEX.test(rawToken)) {
          return { kind: 'neutral' };
        }
        const order = await deps.repository.findOrderForTracking({
          trackingTokenHash: sha256Hex(rawToken),
        });
        if (!order) {
          return { kind: 'neutral' };
        }
        const proof = verifyTrackingProofCookie(
          context.proofCookie,
          trackingSecret(),
          order.orderId,
          now.getTime(),
        );
        if (proof) {
          return { kind: 'verified', detail: await toTrackingDetail(order) };
        }
        return { kind: 'unverified', summary: toTrackingSummary(order) };
      } catch {
        console.error('[checkout-orders] lookupTrackingByToken failed');
        return { kind: 'error' };
      }
    },

    async verifyTrackingSecondary(rawToken, rawSecondary, context) {
      const now = context.now ?? new Date();
      if (!deps.rateLimitStore || !deps.repository.findOrderForTracking) {
        console.error('[checkout-orders] tracking dependencies not configured');
        return { kind: 'error' };
      }
      try {
        if (!(await consumeTrackingAttempt(context, now, `token:${String(rawToken)}`))) {
          return { kind: 'rate_limited' };
        }
        const secondary = trackingSecondarySchema.safeParse(rawSecondary);
        const tokenOk = typeof rawToken === 'string' && TRACKING_TOKEN_REGEX.test(rawToken);
        const order =
          tokenOk
            ? await deps.repository.findOrderForTracking({
                trackingTokenHash: sha256Hex(rawToken),
              })
            : null;
        const matched = matchesSecondary(
          order,
          secondary.success ? secondary.data : TRACKING_DUMMY_VALUE,
        );
        if (!order || !secondary.success || !matched) {
          return { kind: 'neutral' };
        }
        return await verifiedResult(order, now);
      } catch {
        console.error('[checkout-orders] verifyTrackingSecondary failed');
        return { kind: 'error' };
      }
    },

    async getRecoveryIntent(
      rawToken: string,
      context: RecoveryContext,
    ): Promise<RecoveryIntentResult> {
      const now = context.now ?? new Date();
      if (!deps.rateLimitStore || !deps.repository.findRecoveryIntentByTokenHash) {
        console.error('[checkout-orders] recovery dependencies not configured');
        return { kind: 'error' };
      }

      try {
        const rateLimit = await deps.rateLimitStore.consume({
          key: buildRateLimitKey('checkout-recovery', context.clientIpKey),
          limit: CHECKOUT_RECOVERY_RATE_LIMIT_MAX,
          windowSeconds: CHECKOUT_RECOVERY_RATE_LIMIT_WINDOW_SECONDS,
          now,
        });
        if (!rateLimit.allowed) {
          return { kind: 'rate_limited' };
        }

        if (typeof rawToken !== 'string' || !RECOVERY_TOKEN_REGEX.test(rawToken)) {
          return { kind: 'invalid' };
        }

        const record = await deps.repository.findRecoveryIntentByTokenHash(
          sha256Hex(rawToken),
        );
        if (!record) {
          return { kind: 'invalid' };
        }
        if (isConfirmedStatus(record.status)) {
          return { kind: 'confirmed' };
        }

        return {
          kind: 'resumable',
          firstName: record.customerSnapshot.firstName,
          items: record.itemsSnapshot.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            title: item.title,
          })),
          promoCode: record.promoCode,
          customer: record.customerSnapshot,
        };
      } catch {
        console.error('[checkout-orders] getRecoveryIntent failed');
        return { kind: 'error' };
      }
    },

    async runExpirationCron(now: Date = new Date()): Promise<ExpirationCronResult> {
      const repo = deps.repository;
      if (
        !repo.runWithCronLock ||
        !repo.expireDueCheckoutIntents ||
        !repo.purgeEphemeralData ||
        !repo.listOpenRefundIncidents ||
        !deps.paymentProvider
      ) {
        console.error('[checkout-orders] cron is not configured');
        return { ok: false, code: 'INTERNAL_ERROR' };
      }
      const provider = deps.paymentProvider;
      try {
        const locked = await repo.runWithCronLock(async () => {
          const counters: ExpirationCronCounters = {
            expiredIntents: 0,
            cancelFailures: 0,
            purgedRateLimits: 0,
            purgedIntents: 0,
            refundsRetried: 0,
          };

          for (let batch = 0; batch < CRON_EXPIRATION_MAX_BATCHES; batch += 1) {
            // Expiration is committed before any Stripe call.
            const expired = await repo.expireDueCheckoutIntents!({
              now,
              limit: CRON_EXPIRATION_BATCH_SIZE,
            });
            counters.expiredIntents += expired.length;
            for (const intent of expired) {
              if (!intent.paymentIntentId) {
                continue;
              }
              try {
                await provider.cancelIntent(intent.paymentIntentId);
              } catch {
                counters.cancelFailures += 1;
                console.error('[checkout-orders] cron: payment intent cancel failed');
              }
              await notifyPaymentFailed(intent.id, 'EXPIRED', now);
            }
            if (expired.length < CRON_EXPIRATION_BATCH_SIZE) {
              break;
            }
          }

          const purged = await repo.purgeEphemeralData!({
            now,
            intentsCreatedBefore: new Date(now.getTime() - CRON_INTENT_RETENTION_MS),
          });
          counters.purgedRateLimits = purged.purgedRateLimits;
          counters.purgedIntents = purged.purgedIntents;

          const incidents = await repo.listOpenRefundIncidents!({
            createdBefore: new Date(now.getTime() - CRON_REFUND_MIN_AGE_MS),
            limit: CRON_REFUND_MAX_PER_RUN,
          });
          for (const incident of incidents) {
            counters.refundsRetried += 1;
            await runPostCommitRefund(
              {
                paymentIntentId: incident.paymentIntentId,
                amountCents: incident.amountCents,
                idempotencyKey: incident.idempotencyKey,
                incidentId: incident.incidentId,
                checkoutIntentId: incident.checkoutIntentId ?? null,
              },
              now,
            );
          }
          return counters;
        });
        if (!locked.acquired || !locked.value) {
          return { ok: true, skipped: true };
        }
        return { ok: true, skipped: false, ...locked.value };
      } catch {
        console.error('[checkout-orders] cron failed');
        return { ok: false, code: 'INTERNAL_ERROR' };
      }
    },

    async handleStripeWebhook(
      rawBody: string,
      signatureHeader: string | null,
      now: Date = new Date(),
    ): Promise<StripeWebhookResult> {
      if (!deps.paymentProvider || !deps.repository.processPaymentWebhook) {
        console.error('[checkout-orders] webhook handling is not configured');
        return { ok: false, code: 'INTERNAL_ERROR' };
      }
      if (!signatureHeader || signatureHeader.trim().length === 0) {
        return { ok: false, code: 'INVALID_SIGNATURE' };
      }

      let event: Awaited<ReturnType<PaymentProvider['verifyWebhook']>>;
      try {
        event = await deps.paymentProvider.verifyWebhook(rawBody, signatureHeader);
      } catch (error) {
        if (error instanceof Error && /not configured/i.test(error.message)) {
          console.error('[checkout-orders] webhook secret is not configured');
          return { ok: false, code: 'INTERNAL_ERROR' };
        }
        return { ok: false, code: 'INVALID_SIGNATURE' };
      }

      const action = WEBHOOK_ACTIONS[event.type];
      if (!action || !event.paymentIntentId) {
        return { ok: true, handled: false, duplicate: false, outcome: 'UNHANDLED_TYPE' };
      }

      try {
        const result = await deps.repository.processPaymentWebhook({
          provider: STRIPE_PROVIDER,
          eventId: event.eventId,
          eventType: event.type,
          paymentIntentId: event.paymentIntentId,
          action,
          amountReceived:
            typeof event.payload.amount_received === 'number'
              ? event.payload.amount_received
              : null,
          currency:
            typeof event.payload.currency === 'string'
              ? event.payload.currency.toLowerCase()
              : null,
          now,
          generateOrderNumber,
          computeTrackingTokenHash: (orderNumber: string) =>
            deriveTrackingToken(resolveSecret(), orderNumber).tokenHash,
        });
        if (result.outcome.startsWith('IGNORED_')) {
          console.error(`[checkout-orders] webhook ${event.type} not applied: ${result.outcome}`);
        }
        if (result.refund) {
          await runPostCommitRefund(result.refund, now);
        }
        if (
          (result.outcome === 'ORDER_CREATED' || result.outcome === 'RECOVERED') &&
          result.orderId
        ) {
          await recordStripeReceipt(result.orderId, event.paymentIntentId);
          await notifyOrderConfirmation(result.orderId, now);
          await notifyAdminAlerts(result.orderId, result.lowStock ?? [], now);
        }
        if (result.outcome === 'RELEASED' && result.checkoutIntentId) {
          await notifyPaymentFailed(result.checkoutIntentId, 'FAILED', now);
        }
        return {
          ok: true,
          handled: true,
          duplicate: result.outcome === 'DUPLICATE',
          outcome: result.outcome,
        };
      } catch {
        console.error(
          `[checkout-orders] webhook processing failed (event ${event.eventId})`,
        );
        return { ok: false, code: 'INTERNAL_ERROR' };
      }
    },

    async getAdminDashboardKpis(now: Date = new Date()): Promise<AdminDashboardKpis> {
      if (!deps.repository.findAdminDashboardSummary) {
        return buildAdminDashboardKpis(
          {
            ordersTodayCount: 0,
            ordersTodayRevenueCents: 0,
            pendingPreordersCount: 0,
            activeReservationIntentsCount: 0,
            activeReservedByProductId: {},
            activeProducts: [],
          },
          now,
        );
      }
      const raw = await deps.repository.findAdminDashboardSummary(now);
      return buildAdminDashboardKpis(raw, now);
    },
  };
}
