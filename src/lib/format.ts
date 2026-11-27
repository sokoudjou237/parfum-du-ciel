import type { ProductSaleMode, ShippingFormat } from '@/db/schema';

const euroFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const weightKgFormatter = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Formats integer TTC euro cents into French EUR currency string (e.g. `32,00 €`).
 * Zero floating-point pricing calculations: only divides exact cents by 100 at display boundary.
 */
export function formatEuroCents(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  return euroFormatter.format(safeCents / 100);
}

/**
 * Formats indicative integer grams weight into `420 g` or `1,2 kg`.
 */
export function formatWeightGrams(grams: number): string {
  const safeGrams = Number.isFinite(grams) ? Math.max(0, Math.trunc(grams)) : 0;
  if (safeGrams >= 1000) {
    return `${weightKgFormatter.format(safeGrams / 1000)} kg`;
  }
  return `${safeGrams} g`;
}

export const SHIPPING_FORMAT_LABELS: Record<ShippingFormat, string> = {
  STANDARD: 'Format standard',
  GRAND_FORMAT: 'Grand format',
};

export const PRODUCT_SALE_MODE_LABELS: Record<ProductSaleMode, string> = {
  CLASSIC: 'Classique',
  PREORDER: 'Précommande',
};
