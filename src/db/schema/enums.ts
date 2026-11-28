import { pgEnum } from 'drizzle-orm/pg-core';

export const productSaleModeEnum = pgEnum('product_sale_mode', ['CLASSIC', 'PREORDER']);
export type ProductSaleMode = (typeof productSaleModeEnum.enumValues)[number];

export const shippingFormatEnum = pgEnum('shipping_format', ['STANDARD', 'GRAND_FORMAT']);
export type ShippingFormat = (typeof shippingFormatEnum.enumValues)[number];

export const promotionScopeEnum = pgEnum('promotion_scope', ['PRODUCT', 'CATEGORY', 'CART']);
export type PromotionScope = (typeof promotionScopeEnum.enumValues)[number];

export const promotionDiscountTypeEnum = pgEnum('promotion_discount_type', [
  'PERCENT',
  'FIXED_CENTS',
]);
export type PromotionDiscountType = (typeof promotionDiscountTypeEnum.enumValues)[number];
