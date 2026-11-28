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

export const shippingZoneCodeEnum = pgEnum('shipping_zone_code', [
  'LOCAL_TOULOUSE',
  'FR_METRO',
  'DROM_971_976',
  'INTL_MAURICE_MADAGASCAR',
  'INTL_WORLD',
]);
export type ShippingZoneCode = (typeof shippingZoneCodeEnum.enumValues)[number];

export const shippingCustomsModeEnum = pgEnum('shipping_customs_mode', [
  'NONE',
  'AT_ARRIVAL',
  'SURCHARGE_INCLUDED',
]);
export type ShippingCustomsMode = (typeof shippingCustomsModeEnum.enumValues)[number];

export const shippingCarrierMethodEnum = pgEnum('shipping_carrier_method', [
  'LOCAL_PICKUP',
  'HOME_STANDARD',
  'HOME_TRACKED',
  'RELAY_POINT',
]);
export type ShippingCarrierMethod = (typeof shippingCarrierMethodEnum.enumValues)[number];
