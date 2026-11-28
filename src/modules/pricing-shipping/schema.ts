import { z } from 'zod';
import type {
  OrderType,
  ProductRow,
  ProductSaleMode,
  PromotionDiscountType,
  PromotionRow,
  PromotionScope,
  ShippingCarrierMethod,
  ShippingCustomsMode,
  ShippingFormat,
  ShippingRateRow,
  ShippingZoneCode,
  ShippingZoneRow,
} from '@/db/schema';

export const orderTypeSchema = z.enum(['CLASSIC', 'PREORDER', 'MIXED']);
export const promotionScopeSchema = z.enum(['PRODUCT', 'CATEGORY', 'CART']);
export const promotionDiscountTypeSchema = z.enum(['PERCENT', 'FIXED_CENTS']);
export const shippingFormatSchema = z.enum(['STANDARD', 'GRAND_FORMAT']);
export const shippingZoneCodeSchema = z.enum([
  'LOCAL_TOULOUSE',
  'FR_METRO',
  'DROM_971_976',
  'INTL_MAURICE_MADAGASCAR',
  'INTL_WORLD',
]);
export const shippingCustomsModeSchema = z.enum([
  'NONE',
  'AT_ARRIVAL',
  'SURCHARGE_INCLUDED',
]);
export const shippingCarrierMethodSchema = z.enum([
  'LOCAL_PICKUP',
  'HOME_STANDARD',
  'HOME_TRACKED',
  'RELAY_POINT',
]);

export const cartItemInputSchema = z.object({
  productId: z.string().trim().min(1).max(128),
  quantity: z.number().int().min(1).max(999),
});

export type CartItemInput = z.infer<typeof cartItemInputSchema>;

export function normalizePromoCode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

export const recalculateCartInputSchema = z.object({
  items: z.array(cartItemInputSchema).max(50),
  promoCode: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((value) => normalizePromoCode(value)),
});

export type RecalculateCartInput = z.infer<typeof recalculateCartInputSchema>;

export const applyPromoCodeInputSchema = z.object({
  items: z.array(cartItemInputSchema).max(50),
  promoCode: z
    .string()
    .trim()
    .min(1, 'Veuillez saisir un code promotionnel.')
    .max(64, 'Le code promotionnel est trop long.')
    .transform((value) => value.toUpperCase()),
});

export type ApplyPromoCodeInput = z.infer<typeof applyPromoCodeInputSchema>;

export const promotionRowSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(1).max(200),
    description: z.string().nullable(),
    code: z.string().trim().nullable(),
    scope: promotionScopeSchema,
    discountType: promotionDiscountTypeSchema,
    discountValue: z.number().int().min(1),
    minSubtotalCents: z.number().int().min(0),
    maxUses: z.number().int().min(1).nullable(),
    maxUsesPerCustomer: z.number().int().min(1).nullable(),
    usedCount: z.number().int().min(0),
    isStackable: z.boolean(),
    isActive: z.boolean(),
    startsAt: z.coerce.date().nullable(),
    endsAt: z.coerce.date().nullable(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
  })
  .superRefine((value, ctx) => {
    if (value.discountType === 'PERCENT' && value.discountValue > 10000) {
      ctx.addIssue({
        code: 'custom',
        path: ['discountValue'],
        message: 'Percentage discount in bps must be <= 10000',
      });
    }
  }) satisfies z.ZodType<PromotionRow>;

export interface CartProductRecord {
  product: ProductRow;
  categoryIds: string[];
  primaryImageUrl: string | null;
  primaryImageAlt: string;
}

export interface PromotionWithTargetsRecord {
  promotion: PromotionRow;
  targetProductIds: string[];
  targetCategoryIds: string[];
}

export interface CartEvaluatedLine {
  productId: string;
  slug: string;
  sku: string;
  title: string;
  unitPriceCents: number;
  quantity: number;
  availableForSale: number;
  wasQuantityAdjusted: boolean;
  saleMode: ProductSaleMode;
  shipWindow: string | null;
  weightGrams: number;
  shippingFormat: ShippingFormat;
  primaryImageUrl: string | null;
  primaryImageAlt: string;
  lineSubtotalCents: number;
  lineAutoDiscountCents: number;
  linePromoDiscountCents: number;
  lineTotalCents: number;
}

export interface AppliedDiscountSummary {
  id: string;
  name: string;
  code: string | null;
  scope: PromotionScope;
  discountType: PromotionDiscountType;
  discountValue: number;
  discountCents: number;
}

export type PromoRejectionReason =
  | 'EMPTY_CART'
  | 'CODE_INVALID'
  | 'CODE_INACTIVE'
  | 'CODE_NOT_STARTED'
  | 'CODE_EXPIRED'
  | 'CODE_EXHAUSTED'
  | 'MIN_SUBTOTAL_NOT_MET'
  | 'CODE_NOT_STACKABLE'
  | 'CODE_NOT_APPLICABLE';

export interface PromoRejection {
  code: string;
  reason: PromoRejectionReason;
  message: string;
}

export interface CartEvaluationResult {
  items: CartEvaluatedLine[];
  totalQuantity: number;
  totalWeightGrams: number;
  subtotalCents: number;
  autoDiscountCents: number;
  promoDiscountCents: number;
  totalDiscountCents: number;
  totalTtcCents: number;
  totalHtCents: number;
  vatCents: number;
  vatEnabled: boolean;
  vatRateBps: number;
  vatMention: string;
  appliedAutoCampaigns: AppliedDiscountSummary[];
  appliedPromo: AppliedDiscountSummary | null;
  promoRejection: PromoRejection | null;
  hasPreorderItems: boolean;
  isMixedPreorderCart: boolean;
  orderType: OrderType;
  preorderShipWindows: string[];
  consolidatedShipWindow: string | null;
  notices: string[];
  evaluatedAt: string;
}

const FRENCH_AND_DROM_COUNTRIES = new Set(['FR', 'RE', 'GP', 'MQ', 'GF', 'YT']);

export function validatePostalCodeForCountry(
  countryCode: string,
  postalCode: string,
): string | null {
  const normalizedCountry = countryCode.trim().toUpperCase();
  const normalizedPostal = postalCode.trim();

  if (FRENCH_AND_DROM_COUNTRIES.has(normalizedCountry)) {
    if (!/^\d{5}$/.test(normalizedPostal)) {
      return 'Veuillez saisir un code postal à 5 chiffres valide (ex. 75001 ou 97400).';
    }
    return null;
  }

  if (!/^(?=.*[A-Za-z0-9])[A-Za-z0-9\s-]{2,16}$/.test(normalizedPostal)) {
    return 'Veuillez saisir un code postal valide (2 à 16 caractères).';
  }

  return null;
}

export const quoteCheckoutShippingInputSchema = z.object({
  items: z.array(cartItemInputSchema).min(1, 'Votre panier est vide.').max(50),
  promoCode: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((value) => normalizePromoCode(value)),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Veuillez sélectionner un pays valide.'),
  postalCode: z
    .string()
    .trim()
    .min(2, 'Veuillez saisir un code postal valide.')
    .max(16, 'Le code postal est trop long.'),
  selectedZoneCode: shippingZoneCodeSchema.nullable().optional(),
  selectedRateId: z.string().trim().min(1).max(128).nullable().optional(),
  selectedCarrierMethod: shippingCarrierMethodSchema.nullable().optional(),
});

export type QuoteCheckoutShippingInput = z.infer<typeof quoteCheckoutShippingInputSchema>;

export const shippingRateRowSchema = z
  .object({
    id: z.string().min(1),
    zoneId: z.string().min(1),
    carrierMethod: shippingCarrierMethodSchema,
    label: z.string().trim().min(1).max(200),
    formatFilter: shippingFormatSchema,
    minWeightGrams: z.number().int().min(0),
    maxWeightGrams: z.number().int().min(0),
    priceCents: z.number().int().min(0),
    estimatedDaysLabel: z.string().trim().min(1).max(120),
    isActive: z.boolean(),
    sortOrder: z.number().int(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
  })
  .superRefine((value, ctx) => {
    if (value.maxWeightGrams < value.minWeightGrams) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxWeightGrams'],
        message: 'maxWeightGrams must be >= minWeightGrams',
      });
    }
  }) satisfies z.ZodType<ShippingRateRow>;

export const shippingZoneRowSchema = z.object({
  id: z.string().min(1),
  code: shippingZoneCodeSchema,
  name: z.string().trim().min(1).max(200),
  description: z.string().nullable(),
  countryCodes: z.array(z.string()),
  postalPrefixes: z.array(z.string()),
  freeShippingThresholdCents: z.number().int().min(0).nullable(),
  customsMode: shippingCustomsModeSchema,
  customsSurchargeCents: z.number().int().min(0),
  customsNotice: z.string().nullable(),
  pickupDistrict: z.string().nullable(),
  pickupInstructions: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
}) satisfies z.ZodType<ShippingZoneRow>;

export interface ShippingZoneWithRatesRecord {
  zone: ShippingZoneRow;
  rates: ShippingRateRow[];
}

export interface ShippingOptionQuote {
  rateId: string;
  zoneId: string;
  zoneCode: ShippingZoneCode;
  zoneName: string;
  carrierMethod: ShippingCarrierMethod;
  label: string;
  estimatedDaysLabel: string;
  formatApplied: ShippingFormat;
  baseShippingCents: number;
  effectiveCarrierCents: number;
  isFreeShipping: boolean;
  freeShippingThresholdCents: number | null;
  customsMode: ShippingCustomsMode;
  customsSurchargeCents: number;
  customsNotice: string | null;
  shippingTotalCents: number;
  hideCarrierAddress: boolean;
  pickupDistrict: string | null;
  pickupInstructions: string | null;
  requiresRelayPoint: boolean;
}

export interface CheckoutShippingQuote {
  cart: CartEvaluationResult;
  destinationCountryCode: string;
  destinationPostalCode: string;
  routedZoneCode: ShippingZoneCode;
  totalWeightGrams: number;
  maxFormat: ShippingFormat;
  availableOptions: ShippingOptionQuote[];
  selectedOption: ShippingOptionQuote | null;
  unavailableNotices: string[];
  subtotalCents: number;
  totalDiscountCents: number;
  discountedSubtotalCents: number;
  shippingCents: number;
  customsSurchargeCents: number;
  shippingTotalCents: number;
  totalTtcCents: number;
  totalHtCents: number;
  vatCents: number;
  vatEnabled: boolean;
  vatRateBps: number;
  vatMention: string;
  evaluatedAt: string;
}
