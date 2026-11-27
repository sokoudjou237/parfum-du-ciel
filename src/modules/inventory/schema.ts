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
