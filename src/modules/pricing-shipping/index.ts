import { actionError, actionOk, type ActionResult } from '@/lib/action-result';
import { buildRateLimitKey } from '@/lib/client-ip';
import type { InventoryModule } from '@/modules/inventory';
import type { StoreSettings } from '@/modules/settings';
import type { RateLimitStore } from '@/ports';
import type { OrderType } from '@/db/schema';
import {
  calculateCartPricing,
  parseShipWindowSortKey,
  selectLatestShipWindow,
} from './calculator';
import type { PricingRepository } from './repository';
import {
  applyPromoCodeInputSchema,
  cartItemInputSchema,
  normalizePromoCode,
  orderTypeSchema,
  promotionDiscountTypeSchema,
  promotionRowSchema,
  promotionScopeSchema,
  quoteCheckoutShippingInputSchema,
  recalculateCartInputSchema,
  shippingCarrierMethodSchema,
  shippingCustomsModeSchema,
  shippingFormatSchema,
  shippingRateRowSchema,
  shippingZoneCodeSchema,
  shippingZoneRowSchema,
  validatePostalCodeForCountry,
  type AppliedDiscountSummary,
  type CartEvaluatedLine,
  type CartEvaluationResult,
  type CartItemInput,
  type CartProductRecord,
  type CheckoutShippingQuote,
  type PromoRejection,
  type PromoRejectionReason,
  type PromotionWithTargetsRecord,
  type QuoteCheckoutShippingInput,
  type ShippingOptionQuote,
  type ShippingZoneWithRatesRecord,
} from './schema';
import {
  calculateCheckoutShipping,
  computeMaxShippingFormat,
  resolveDestinationZoneCode,
} from './shipping-calculator';

export {
  applyPromoCodeInputSchema,
  calculateCartPricing,
  calculateCheckoutShipping,
  cartItemInputSchema,
  computeMaxShippingFormat,
  normalizePromoCode,
  orderTypeSchema,
  parseShipWindowSortKey,
  promotionDiscountTypeSchema,
  promotionRowSchema,
  promotionScopeSchema,
  quoteCheckoutShippingInputSchema,
  recalculateCartInputSchema,
  resolveDestinationZoneCode,
  selectLatestShipWindow,
  shippingCarrierMethodSchema,
  shippingCustomsModeSchema,
  shippingFormatSchema,
  shippingRateRowSchema,
  shippingZoneCodeSchema,
  shippingZoneRowSchema,
  validatePostalCodeForCountry,
};

export type {
  AppliedDiscountSummary,
  CartEvaluatedLine,
  CartEvaluationResult,
  CartItemInput,
  CartProductRecord,
  CheckoutShippingQuote,
  OrderType,
  PricingRepository,
  PromoRejection,
  PromoRejectionReason,
  PromotionWithTargetsRecord,
  QuoteCheckoutShippingInput,
  ShippingOptionQuote,
  ShippingZoneWithRatesRecord,
};

export const PROMO_RATE_LIMIT_MAX = 10;
export const PROMO_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export interface PricingShippingModule {
  evaluateCart(
    rawInput: unknown,
    clientIpKey: string,
    now?: Date,
  ): Promise<ActionResult<CartEvaluationResult>>;
  applyPromoCode(
    rawInput: unknown,
    clientIpKey: string,
    now?: Date,
  ): Promise<ActionResult<CartEvaluationResult>>;
  quoteCheckoutShipping(
    rawInput: unknown,
    clientIpKey: string,
    now?: Date,
  ): Promise<ActionResult<CheckoutShippingQuote>>;
}

export interface PricingShippingModuleDeps {
  repository: PricingRepository;
  inventory: InventoryModule;
  rateLimitStore: RateLimitStore;
  getStoreSettings: () => Promise<StoreSettings>;
}

function validatePromotions(
  records: readonly PromotionWithTargetsRecord[],
): PromotionWithTargetsRecord[] {
  const valid: PromotionWithTargetsRecord[] = [];
  for (const record of records) {
    const parsed = promotionRowSchema.safeParse(record.promotion);
    if (!parsed.success) {
      console.warn('[pricing-shipping] skipped invalid promotion row');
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
      console.warn('[pricing-shipping] skipped invalid shipping zone row');
      continue;
    }
    const validRates = record.rates.flatMap((rate) => {
      const parsedRate = shippingRateRowSchema.safeParse(rate);
      if (!parsedRate.success) {
        console.warn('[pricing-shipping] skipped invalid shipping rate row');
        return [];
      }
      return [parsedRate.data];
    });
    valid.push({
      zone: parsedZone.data,
      rates: validRates,
    });
  }
  return valid;
}

/**
 * Pricing & promotions domain module adhering to AD-1 and AD-2.
 */
export function createPricingShippingModule(
  deps: PricingShippingModuleDeps,
): PricingShippingModule {
  async function computeEvaluation(
    items: readonly CartItemInput[],
    promoCode: string | null,
    now: Date,
    preloadedStoreSettings?: StoreSettings,
  ): Promise<CartEvaluationResult> {
    const productIds = Array.from(new Set(items.map((item) => item.productId)));

    const [productRecords, autoCampaignRecords, promoCandidateRecord, storeSettings] =
      await Promise.all([
        productIds.length > 0
          ? deps.repository.findActiveProductsByIds(productIds)
          : Promise.resolve([]),
        productIds.length > 0
          ? deps.repository.findActiveAutomaticCampaigns(now)
          : Promise.resolve([]),
        promoCode && productIds.length > 0
          ? deps.repository.findPromotionByCode(promoCode)
          : Promise.resolve(null),
        preloadedStoreSettings !== undefined
          ? Promise.resolve(preloadedStoreSettings)
          : deps.getStoreSettings(),
      ]);

    const productsById = new Map<string, CartProductRecord>();
    for (const record of productRecords) {
      if (record.product.isActive && record.product.deletedAt === null) {
        productsById.set(record.product.id, record);
      }
    }

    const availabilityByProductId =
      productsById.size > 0
        ? await deps.inventory.getAvailabilityForProducts(
            Array.from(productsById.values()).map((entry) => entry.product),
            now,
          )
        : {};

    const validAutoCampaigns = validatePromotions(autoCampaignRecords);
    const validPromoCandidate = promoCandidateRecord
      ? (validatePromotions([promoCandidateRecord])[0] ?? null)
      : null;

    return calculateCartPricing({
      requestedItems: items,
      productsById,
      availabilityByProductId,
      automaticCampaigns: validAutoCampaigns,
      promoCandidate: validPromoCandidate,
      requestedPromoCode: promoCode,
      storeSettings,
      now,
    });
  }

  async function computeEvaluationWithSettings(
    items: readonly CartItemInput[],
    promoCode: string | null,
    now: Date,
  ): Promise<{ cart: CartEvaluationResult; storeSettings: StoreSettings }> {
    const storeSettings = await deps.getStoreSettings();
    const cart = await computeEvaluation(items, promoCode, now, storeSettings);
    return { cart, storeSettings };
  }

  return {
    async evaluateCart(
      rawInput: unknown,
      clientIpKey: string,
      now = new Date(),
    ): Promise<ActionResult<CartEvaluationResult>> {
      const parsed = recalculateCartInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        return actionError('VALIDATION_ERROR', 'Les données du panier sont invalides.');
      }

      const { items, promoCode } = parsed.data;

      try {
        // Guard against already rate-limited IPs testing valid codes via evaluateCart
        if (promoCode && items.length > 0 && deps.rateLimitStore.peek) {
          const peekResult = await deps.rateLimitStore.peek({
            key: buildRateLimitKey('promo', clientIpKey),
            limit: PROMO_RATE_LIMIT_MAX,
            now,
          });
          if (!peekResult.allowed) {
            return actionError(
              'RATE_LIMITED',
              'Vous avez atteint la limite de 10 essais de code promo par tranche de 15 minutes. Merci de patienter avant de réessayer.',
              { field: 'promoCode' },
            );
          }
        }

        const result = await computeEvaluation(items, promoCode ?? null, now);

        // Anti-bypass: consume promo IP quota when recalculateCart receives an invalid/rejected promo code
        if (
          promoCode &&
          result.promoRejection !== null &&
          result.promoRejection.reason !== 'EMPTY_CART'
        ) {
          const rateResult = await deps.rateLimitStore.consume({
            key: buildRateLimitKey('promo', clientIpKey),
            limit: PROMO_RATE_LIMIT_MAX,
            windowSeconds: PROMO_RATE_LIMIT_WINDOW_SECONDS,
            now,
          });

          if (!rateResult.allowed) {
            return actionError(
              'RATE_LIMITED',
              'Vous avez atteint la limite de 10 essais de code promo par tranche de 15 minutes. Merci de patienter avant de réessayer.',
              { field: 'promoCode' },
            );
          }
        }

        return actionOk(result);
      } catch {
        console.error('[pricing-shipping] cart recalculation failed');
        return actionError(
          'INTERNAL_ERROR',
          'Impossible d’actualiser le panier pour le moment. Vos articles restent conservés localement.',
        );
      }
    },

    async applyPromoCode(
      rawInput: unknown,
      clientIpKey: string,
      now = new Date(),
    ): Promise<ActionResult<CartEvaluationResult>> {
      const parsed = applyPromoCodeInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        const firstMessage =
          parsed.error.issues[0]?.message ?? 'Veuillez saisir un code promotionnel valide.';
        return actionError('VALIDATION_ERROR', firstMessage, { field: 'promoCode' });
      }

      const { items, promoCode } = parsed.data;

      if (items.length === 0) {
        return actionError(
          'VALIDATION_ERROR',
          'Ajoutez au moins une création avant d’appliquer un code promo.',
          { field: 'promoCode' },
        );
      }

      try {
        const rateResult = await deps.rateLimitStore.consume({
          key: buildRateLimitKey('promo', clientIpKey),
          limit: PROMO_RATE_LIMIT_MAX,
          windowSeconds: PROMO_RATE_LIMIT_WINDOW_SECONDS,
          now,
        });

        if (!rateResult.allowed) {
          return actionError(
            'RATE_LIMITED',
            'Vous avez atteint la limite de 10 essais de code promo par tranche de 15 minutes. Merci de patienter avant de réessayer.',
            { field: 'promoCode' },
          );
        }
      } catch {
        console.error('[pricing-shipping] promo rate-limit check failed');
        return actionError(
          'INTERNAL_ERROR',
          'La validation des codes promo est momentanément indisponible. Merci de réessayer.',
          { field: 'promoCode' },
        );
      }

      try {
        const result = await computeEvaluation(items, promoCode, now);
        if (result.promoRejection) {
          return actionError('VALIDATION_ERROR', result.promoRejection.message, {
            field: 'promoCode',
          });
        }
        return actionOk(result);
      } catch {
        console.error('[pricing-shipping] applyPromoCode failed');
        return actionError(
          'INTERNAL_ERROR',
          'Impossible de vérifier ce code promotionnel pour le moment. Merci de réessayer.',
          { field: 'promoCode' },
        );
      }
    },

    async quoteCheckoutShipping(
      rawInput: unknown,
      clientIpKey: string,
      now = new Date(),
    ): Promise<ActionResult<CheckoutShippingQuote>> {
      const parsed = quoteCheckoutShippingInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const fieldKey = String(issue.path[0] ?? 'form');
          if (!fieldErrors[fieldKey]) {
            fieldErrors[fieldKey] = issue.message;
          }
        }
        const firstIssue = parsed.error.issues[0];
        const firstField = firstIssue?.path[0] ? String(firstIssue.path[0]) : undefined;
        return actionError(
          'VALIDATION_ERROR',
          firstIssue?.message ?? 'Les informations de destination sont invalides.',
          {
            ...(firstField ? { field: firstField } : {}),
            fieldErrors,
          },
        );
      }

      const {
        items,
        promoCode,
        countryCode,
        postalCode,
        selectedZoneCode,
        selectedRateId,
        selectedCarrierMethod,
      } = parsed.data;

      const postalError = validatePostalCodeForCountry(countryCode, postalCode);
      if (postalError) {
        return actionError('VALIDATION_ERROR', postalError, {
          field: 'postalCode',
          fieldErrors: { postalCode: postalError },
        });
      }

      try {
        if (promoCode && items.length > 0 && deps.rateLimitStore.peek) {
          const peekResult = await deps.rateLimitStore.peek({
            key: buildRateLimitKey('promo', clientIpKey),
            limit: PROMO_RATE_LIMIT_MAX,
            now,
          });
          if (!peekResult.allowed) {
            return actionError(
              'RATE_LIMITED',
              'Vous avez atteint la limite de 10 essais de code promo par tranche de 15 minutes. Merci de patienter avant de réessayer.',
              { field: 'promoCode' },
            );
          }
        }

        const [{ cart, storeSettings }, rawZones] = await Promise.all([
          computeEvaluationWithSettings(items, promoCode ?? null, now),
          deps.repository.findActiveShippingZonesWithRates(),
        ]);

        if (
          promoCode &&
          cart.promoRejection !== null &&
          cart.promoRejection.reason !== 'EMPTY_CART'
        ) {
          const rateResult = await deps.rateLimitStore.consume({
            key: buildRateLimitKey('promo', clientIpKey),
            limit: PROMO_RATE_LIMIT_MAX,
            windowSeconds: PROMO_RATE_LIMIT_WINDOW_SECONDS,
            now,
          });

          if (!rateResult.allowed) {
            return actionError(
              'RATE_LIMITED',
              'Vous avez atteint la limite de 10 essais de code promo par tranche de 15 minutes. Merci de patienter avant de réessayer.',
              { field: 'promoCode' },
            );
          }
        }

        const validZones = validateShippingZones(rawZones);
        const quote = calculateCheckoutShipping({
          cart,
          countryCode,
          postalCode,
          zonesWithRates: validZones,
          storeSettings,
          selectedZoneCode: selectedZoneCode ?? null,
          selectedRateId: selectedRateId ?? null,
          selectedCarrierMethod: selectedCarrierMethod ?? null,
          now,
        });

        return actionOk(quote);
      } catch {
        console.error('[pricing-shipping] shipping quote failed');
        return actionError(
          'INTERNAL_ERROR',
          'Impossible de calculer les frais de livraison pour le moment. Vos saisies restent conservées.',
        );
      }
    },
  };
}
