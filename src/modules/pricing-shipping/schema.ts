import { z } from 'zod';
import type {
  ProductRow,
  ProductSaleMode,
  PromotionDiscountType,
  PromotionRow,
  PromotionScope,
  ShippingFormat,
} from '@/db/schema';

export const promotionScopeSchema = z.enum(['PRODUCT', 'CATEGORY', 'CART']);
export const promotionDiscountTypeSchema = z.enum(['PERCENT', 'FIXED_CENTS']);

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
  preorderShipWindows: string[];
  notices: string[];
  evaluatedAt: string;
}
