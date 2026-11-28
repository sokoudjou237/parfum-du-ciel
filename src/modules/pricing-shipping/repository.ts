import type { CartProductRecord, PromotionWithTargetsRecord } from './schema';

export interface PricingRepository {
  findActiveProductsByIds(productIds: readonly string[]): Promise<CartProductRecord[]>;
  findActiveAutomaticCampaigns(now: Date): Promise<PromotionWithTargetsRecord[]>;
  findPromotionByCode(normalizedCode: string): Promise<PromotionWithTargetsRecord | null>;
}
