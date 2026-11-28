import { z } from 'zod';
import type { CheckoutIntentStatus, OrderType, ProductSaleMode } from '@/db/schema';
import type { ActionErrorCode } from '@/lib/action-result';
import {
  cartItemInputSchema,
  normalizePromoCode,
  shippingCarrierMethodSchema,
  shippingZoneCodeSchema,
  validatePostalCodeForCountry,
  type CheckoutShippingQuote,
} from '@/modules/pricing-shipping';

export function normalizeGuestEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const checkoutCustomerInputSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Veuillez saisir une adresse e-mail valide.')
      .max(320, 'Adresse e-mail trop longue.'),
    firstName: z.string().trim().min(1, 'Veuillez saisir votre prénom.').max(120),
    lastName: z.string().trim().min(1, 'Veuillez saisir votre nom.').max(120),
    phone: z
      .string()
      .trim()
      .max(40)
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    addressLine1: z
      .string()
      .trim()
      .min(1, 'Veuillez saisir votre adresse postale.')
      .max(240),
    addressLine2: z
      .string()
      .trim()
      .max(240)
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    postalCode: z
      .string()
      .trim()
      .min(2, 'Veuillez saisir un code postal valide.')
      .max(16),
    city: z.string().trim().min(1, 'Veuillez saisir votre ville.').max(120),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, 'Veuillez sélectionner un pays valide.'),
    billingSameAsShipping: z.boolean().default(true),
    billingFullName: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    billingAddressLine1: z
      .string()
      .trim()
      .max(240)
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    billingPostalCode: z
      .string()
      .trim()
      .max(16)
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    billingCity: z
      .string()
      .trim()
      .max(120)
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    billingCountryCode: z.preprocess(
      (v) => (typeof v === 'string' && v.trim().length === 0 ? null : v),
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, 'Veuillez sélectionner un pays de facturation valide.')
        .nullable()
        .optional()
        .transform((v) => v ?? null),
    ),
  })
  .superRefine((value, ctx) => {
    const postalError = validatePostalCodeForCountry(value.countryCode, value.postalCode);
    if (postalError) {
      ctx.addIssue({
        code: 'custom',
        path: ['postalCode'],
        message: postalError,
      });
    }

    if (!value.billingSameAsShipping) {
      if (!value.billingFullName) {
        ctx.addIssue({
          code: 'custom',
          path: ['billingFullName'],
          message: 'Veuillez saisir le nom de facturation.',
        });
      }
      if (!value.billingAddressLine1) {
        ctx.addIssue({
          code: 'custom',
          path: ['billingAddressLine1'],
          message: 'Veuillez saisir l’adresse de facturation.',
        });
      }
      const billingCountry = value.billingCountryCode ?? value.countryCode;
      if (!value.billingPostalCode) {
        ctx.addIssue({
          code: 'custom',
          path: ['billingPostalCode'],
          message: 'Veuillez saisir le code postal de facturation.',
        });
      } else {
        const billingPostalError = validatePostalCodeForCountry(
          billingCountry,
          value.billingPostalCode,
        );
        if (billingPostalError) {
          ctx.addIssue({
            code: 'custom',
            path: ['billingPostalCode'],
            message: billingPostalError,
          });
        }
      }
      if (!value.billingCity) {
        ctx.addIssue({
          code: 'custom',
          path: ['billingCity'],
          message: 'Veuillez saisir la ville de facturation.',
        });
      }
    }
  });

export type CheckoutCustomerInput = z.infer<typeof checkoutCustomerInputSchema>;

export const checkoutShippingSelectionInputSchema = z.object({
  selectedZoneCode: shippingZoneCodeSchema.nullable().optional(),
  selectedRateId: z.string().trim().min(1).max(128).nullable().optional(),
  selectedCarrierMethod: shippingCarrierMethodSchema.nullable().optional(),
  relayPointName: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export type CheckoutShippingSelectionInput = z.infer<
  typeof checkoutShippingSelectionInputSchema
>;

export const MAX_CHECKOUT_UNITS_PER_SESSION = 50;

const checkoutItemsArraySchema = z
  .array(cartItemInputSchema)
  .min(1, 'Votre panier est vide.')
  .max(50, 'Votre panier dépasse la limite d’articles autorisée.')
  .refine(
    (items) =>
      items.reduce((sum, item) => sum + item.quantity, 0) <=
      MAX_CHECKOUT_UNITS_PER_SESSION,
    'Votre panier dépasse la limite de 50 unités par commande.',
  );

export const reserveCheckoutIntentInputSchema = z.object({
  checkoutSessionToken: z
    .string()
    .trim()
    .min(16, 'Jeton de session de paiement invalide.')
    .max(256, 'Jeton de session de paiement invalide.'),
  userId: z.string().uuid().nullable().optional().default(null),
  items: checkoutItemsArraySchema,
  promoCode: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((value) => normalizePromoCode(value)),
  expectedTotalTtcCents: z
    .number()
    .int()
    .min(0, 'Le montant total attendu doit être positif ou nul.'),
  cgvAccepted: z.literal(true, {
    message: 'Veuillez accepter les CGV pour continuer.',
  }),
  customer: checkoutCustomerInputSchema,
  shipping: checkoutShippingSelectionInputSchema.default({ relayPointName: null }),
});

export type ReserveCheckoutIntentInput = z.infer<typeof reserveCheckoutIntentInputSchema>;

export const initiatePaymentRequestSchema = z.object({
  items: checkoutItemsArraySchema,
  promoCode: z
    .string()
    .trim()
    .max(64)
    .nullable()
    .optional()
    .transform((value) => normalizePromoCode(value)),
  expectedTotalTtcCents: z
    .number()
    .int()
    .min(0, 'Le montant total attendu doit être positif ou nul.'),
  cgvAccepted: z.literal(true, {
    message: 'Veuillez accepter les CGV pour continuer.',
  }),
  customer: checkoutCustomerInputSchema,
  shipping: checkoutShippingSelectionInputSchema.default({ relayPointName: null }),
});

export type InitiatePaymentRequest = z.infer<typeof initiatePaymentRequestSchema>;

export const releaseCheckoutDraftInputSchema = z.object({
  checkoutSessionToken: z
    .string()
    .trim()
    .min(16, 'Jeton de session de paiement invalide.')
    .max(256, 'Jeton de session de paiement invalide.'),
});

export type ReleaseCheckoutDraftInput = z.infer<typeof releaseCheckoutDraftInputSchema>;

export type CheckoutErrorReason =
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'OUT_OF_STOCK'
  | 'TEMPORARILY_UNAVAILABLE'
  | 'PROMO_LIMIT_REACHED'
  | 'PROMO_NOT_APPLICABLE'
  | 'PRICE_CHANGED'
  | 'SHIPPING_UNAVAILABLE'
  | 'PAYMENT_GATEWAY_ERROR'
  | 'INTERNAL_ERROR';

export interface CheckoutErrorDetails {
  productId?: string;
  availableForSale?: number;
  promotionId?: string;
  expectedTotalTtcCents?: number;
  serverTotalTtcCents?: number;
}

export type CheckoutOrderResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ActionErrorCode;
      reason: CheckoutErrorReason;
      message: string;
      field?: string;
      fieldErrors?: Record<string, string>;
      details?: CheckoutErrorDetails;
    };

export interface ReservedStockLineSummary {
  productId: string;
  quantity: number;
  reservedPool: ProductSaleMode;
  shipWindow: string | null;
}

export interface ReserveCheckoutIntentResult {
  checkoutIntentId: string;
  checkoutSessionTokenHash: string;
  recoveryToken: string;
  orderType: OrderType;
  consolidatedShipWindow: string | null;
  reservationTtlMinutes: number;
  expiresAt: string;
  quote: CheckoutShippingQuote;
  reservedLines: ReservedStockLineSummary[];
}

export interface InitiatePaymentResult {
  checkoutIntentId: string;
  paymentIntentId: string;
  clientSecret: string;
  amountCents: number;
  currency: 'eur';
  orderType: OrderType;
  consolidatedShipWindow: string | null;
  reservationTtlMinutes: number;
  expiresAt: string;
  quote: CheckoutShippingQuote;
}

export interface CheckoutPaymentStatusResult {
  checkoutIntentId: string;
  status: CheckoutIntentStatus;
  isConfirmed: boolean;
  isTerminalFailure: boolean;
  totalTtcCents: number;
  currency: 'eur';
  orderType: OrderType;
  consolidatedShipWindow: string | null;
  expiresAt: string;
  confirmedAt: string | null;
}

export interface ReleaseCheckoutDraftResult {
  releasedIntentsCount: number;
  releasedReservationsCount: number;
  releasedRedemptionsCount: number;
  releasedPaymentIntentIds?: string[];
}
