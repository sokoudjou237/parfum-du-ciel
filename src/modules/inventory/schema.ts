import { z } from 'zod';

export const productSaleModeSchema = z.enum(['CLASSIC', 'PREORDER']);
export type ProductSaleMode = z.infer<typeof productSaleModeSchema>;

export const productAvailabilityStatusSchema = z.enum([
  'IN_STOCK',
  'PREORDER',
  'TEMPORARILY_UNAVAILABLE',
  'SOLD_OUT',
]);

export type ProductAvailabilityStatus = z.infer<typeof productAvailabilityStatusSchema>;

export const productAvailabilityInputSchema = z.object({
  saleMode: productSaleModeSchema,
  stockQuantity: z.number().int(),
  preorderQuota: z.number().int(),
  preorderSoldCount: z.number().int(),
  preorderShipWindow: z.string().trim().nullable(),
  activeReservedQuantity: z.number().int().default(0),
});

export type ProductAvailabilityInput = z.infer<typeof productAvailabilityInputSchema>;

export interface ProductAvailabilityResult {
  status: ProductAvailabilityStatus;
  label: string;
  shipWindow: string | null;
  grossCapacity: number;
  activeReserved: number;
  availableForSale: number;
  isPurchasable: boolean;
  ctaLabel: string;
  statusDescription: string | null;
}

/**
 * Pure computation of real-time `disponible_vente` across the 4 mutually exclusive states:
 * `En stock`, `Précommande` (full ship window, zero ellipsis), `Temporairement indisponible`, `Épuisé`.
 * Floors capacity and available quantity at 0.
 */
export function computeProductAvailability(
  rawInput: ProductAvailabilityInput,
): ProductAvailabilityResult {
  const safeInt = (val: number): number =>
    Number.isFinite(val) ? Math.max(0, Math.trunc(val)) : 0;

  const grossCapacity =
    rawInput.saleMode === 'PREORDER'
      ? Math.max(0, safeInt(rawInput.preorderQuota) - safeInt(rawInput.preorderSoldCount))
      : safeInt(rawInput.stockQuantity);

  const activeReserved = safeInt(rawInput.activeReservedQuantity);
  const availableForSale = Math.max(0, grossCapacity - activeReserved);
  const shipWindow = rawInput.preorderShipWindow?.trim() || null;

  if (availableForSale > 0) {
    if (rawInput.saleMode === 'PREORDER') {
      return {
        status: 'PREORDER',
        label: shipWindow ? `Précommande · ${shipWindow}` : 'Précommande',
        shipWindow,
        grossCapacity,
        activeReserved,
        availableForSale,
        isPurchasable: true,
        ctaLabel: 'Précommander',
        statusDescription: null,
      };
    }

    return {
      status: 'IN_STOCK',
      label: 'En stock',
      shipWindow: null,
      grossCapacity,
      activeReserved,
      availableForSale,
      isPurchasable: true,
      ctaLabel: 'Ajouter au panier',
      statusDescription: null,
    };
  }

  if (grossCapacity > 0 && activeReserved > 0) {
    return {
      status: 'TEMPORARILY_UNAVAILABLE',
      label: 'Temporairement indisponible',
      shipWindow,
      grossCapacity,
      activeReserved,
      availableForSale: 0,
      isPurchasable: false,
      ctaLabel: 'Indisponible',
      statusDescription:
        'Toutes les unités disponibles sont momentanément réservées lors d’un paiement en cours. Réessayez dans quelques minutes.',
    };
  }

  return {
    status: 'SOLD_OUT',
    label: 'Épuisé',
    shipWindow: null,
    grossCapacity: 0,
    activeReserved,
    availableForSale: 0,
    isPurchasable: false,
    ctaLabel: 'Épuisé',
    statusDescription: 'Cette création est actuellement épuisée.',
  };
}

export const STOCK_ADJUSTMENT_REASONS = [
  'ARRIVAL',
  'ADJUSTMENT',
  'PREORDER_CONFIG',
  'SWITCH_TO_CLASSIC',
  'SWITCH_TO_PREORDER',
  'CATALOG_EDIT',
] as const;

export const stockAdjustmentReasonSchema = z.enum(STOCK_ADJUSTMENT_REASONS);
export type StockAdjustmentReason = z.infer<typeof stockAdjustmentReasonSchema>;

export const STOCK_ADJUSTMENT_REASON_LABELS: Record<StockAdjustmentReason, string> = {
  ARRIVAL: 'Arrivage',
  ADJUSTMENT: 'Ajustement manuel',
  PREORDER_CONFIG: 'Configuration précommande',
  SWITCH_TO_CLASSIC: 'Bascule vente classique',
  SWITCH_TO_PREORDER: 'Passage en précommande',
  CATALOG_EDIT: 'Modification fiche produit',
};

function emptyStringToNull(value: unknown): unknown {
  if (typeof value === 'string' && value.trim().length === 0) {
    return null;
  }
  return value;
}

const batchLabelSchema = z.preprocess(
  emptyStringToNull,
  z
    .string()
    .trim()
    .max(160, 'Le libellé de lot ne peut pas dépasser 160 caractères.')
    .nullable(),
);

const shipWindowRequiredSchema = z
  .string({ message: 'La fenêtre d’expédition est obligatoire en précommande.' })
  .trim()
  .min(1, 'La fenêtre d’expédition est obligatoire en précommande.')
  .max(200, 'La fenêtre d’expédition ne peut pas dépasser 200 caractères.');

export const adjustStockOperationSchema = z
  .object({
    operation: z.literal('ADJUST_STOCK'),
    productId: z.string().uuid('Identifiant produit invalide.'),
    delta: z
      .number({ message: 'La variation doit être un entier.' })
      .int('La variation doit être un entier.')
      .refine((value) => value !== 0, 'La variation de stock ne peut pas être égale à 0.')
      .refine(
        (value) => value >= -1_000_000 && value <= 1_000_000,
        'La variation doit être comprise entre -1 000 000 et 1 000 000.',
      ),
    reason: z.enum(['ARRIVAL', 'ADJUSTMENT']).default('ARRIVAL'),
    batchLabel: batchLabelSchema.optional().default(null),
    confirmZeroAvailable: z.boolean().optional().default(false),
  })
  .superRefine((value, ctx) => {
    if (value.reason === 'ARRIVAL' && value.delta < 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['delta'],
        message:
          'Un arrivage doit avoir une variation positive (> 0). Utilisez « Ajustement manuel » pour retirer du stock.',
      });
    }
  });

export type AdjustStockOperationInput = z.infer<typeof adjustStockOperationSchema>;

export const updatePreorderOperationSchema = z.object({
  operation: z.literal('UPDATE_PREORDER'),
  productId: z.string().uuid('Identifiant produit invalide.'),
  preorderQuota: z
    .number({ message: 'Le quota précommande doit être un entier.' })
    .int('Le quota précommande doit être un entier.')
    .min(0, 'Le quota précommande ne peut pas être négatif.')
    .max(1_000_000),
  preorderShipWindow: shipWindowRequiredSchema,
  batchLabel: batchLabelSchema.optional().default(null),
  confirmZeroAvailable: z.boolean().optional().default(false),
});

export type UpdatePreorderOperationInput = z.infer<typeof updatePreorderOperationSchema>;

export const switchToClassicOperationSchema = z.object({
  operation: z.literal('SWITCH_TO_CLASSIC'),
  productId: z.string().uuid('Identifiant produit invalide.'),
  freeSurplusStock: z
    .number({ message: 'Le surplus libre doit être un entier.' })
    .int('Le surplus libre doit être un entier.')
    .min(0, 'Le surplus libre ne peut pas être négatif.')
    .max(1_000_000),
  receivedUnits: z
    .number({ message: 'La quantité reçue doit être un entier.' })
    .int('La quantité reçue doit être un entier.')
    .min(0)
    .max(1_000_000)
    .nullable()
    .optional()
    .default(null),
  batchLabel: batchLabelSchema.optional().default(null),
  confirmZeroAvailable: z.boolean().optional().default(false),
});

export type SwitchToClassicOperationInput = z.infer<typeof switchToClassicOperationSchema>;

export const switchToPreorderOperationSchema = z.object({
  operation: z.literal('SWITCH_TO_PREORDER'),
  productId: z.string().uuid('Identifiant produit invalide.'),
  preorderQuota: z
    .number({ message: 'Le quota précommande doit être un entier.' })
    .int('Le quota précommande doit être un entier.')
    .min(0, 'Le quota précommande ne peut pas être négatif.')
    .max(1_000_000),
  preorderShipWindow: shipWindowRequiredSchema,
  batchLabel: batchLabelSchema.optional().default(null),
  confirmZeroAvailable: z.boolean().optional().default(false),
});

export type SwitchToPreorderOperationInput = z.infer<typeof switchToPreorderOperationSchema>;

export const adminStockOperationSchema = z.discriminatedUnion('operation', [
  adjustStockOperationSchema,
  updatePreorderOperationSchema,
  switchToClassicOperationSchema,
  switchToPreorderOperationSchema,
]);

export type AdminStockOperationInput = z.infer<typeof adminStockOperationSchema>;

/**
 * Computes free surplus stock available for immediate CLASSIC sale from an arrival,
 * deducting units still owed to `PREORDER_PAID` orders without letting surplus go negative.
 */
export function computeFreeSurplusFromArrival(
  receivedUnits: number,
  pendingPreorderOwed: number,
): number {
  const safeReceived = Number.isFinite(receivedUnits) ? Math.max(0, Math.trunc(receivedUnits)) : 0;
  const safeOwed = Number.isFinite(pendingPreorderOwed)
    ? Math.max(0, Math.trunc(pendingPreorderOwed))
    : 0;
  return Math.max(0, safeReceived - safeOwed);
}

export interface StockAdjustmentHistoryItem {
  id: string;
  productId: string;
  adminUserId: string | null;
  adminName: string | null;
  adminEmail: string | null;
  saleMode: ProductSaleMode;
  delta: number;
  reason: string;
  batchLabel: string | null;
  createdAt: Date;
}

export interface AdminProductInventoryContext {
  productId: string;
  slug: string;
  sku: string;
  title: string;
  saleMode: ProductSaleMode;
  stockQuantity: number;
  preorderQuota: number;
  preorderSoldCount: number;
  preorderShipWindow: string | null;
  lowStockThreshold: number;
  pendingPreorderOwed: number;
  activeClassicReserved: number;
  activePreorderReserved: number;
  availability: ProductAvailabilityResult;
  minClassicStock: number;
  minPreorderQuota: number;
  adjustments: StockAdjustmentHistoryItem[];
}
