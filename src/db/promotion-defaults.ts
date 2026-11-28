export interface DefaultPromotionSeed {
  name: string;
  description: string | null;
  code: string | null;
  scope: 'PRODUCT' | 'CATEGORY' | 'CART';
  discountType: 'PERCENT' | 'FIXED_CENTS';
  /** Percentage in basis points (1000 = 10%) or fixed amount in TTC cents. */
  discountValue: number;
  minSubtotalCents: number;
  maxUses: number | null;
  maxUsesPerCustomer: number | null;
  usedCount: number;
  isStackable: boolean;
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

/**
 * Self-contained promotion defaults (zero imports) for Docker seed runner.
 * Seeds only the demo promo code `PARFUM10` (-10% cart, non-stackable);
 * no automatic campaigns are seeded so 2027 catalog prices remain untouched by default.
 */
export const DEFAULT_PROMOTIONS: readonly DefaultPromotionSeed[] = [
  {
    name: 'Bienvenue — 10 % sur votre panier',
    description: 'Code promotionnel de démonstration (-10 % sur le panier, non cumulable).',
    code: 'PARFUM10',
    scope: 'CART',
    discountType: 'PERCENT',
    discountValue: 1000,
    minSubtotalCents: 0,
    maxUses: null,
    maxUsesPerCustomer: null,
    usedCount: 0,
    isStackable: false,
    isActive: true,
    startsAt: null,
    endsAt: null,
  },
];
