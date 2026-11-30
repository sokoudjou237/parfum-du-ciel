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

export const orderTypeEnum = pgEnum('order_type', ['CLASSIC', 'PREORDER', 'MIXED']);
export type OrderType = (typeof orderTypeEnum.enumValues)[number];

export const checkoutIntentStatusEnum = pgEnum('checkout_intent_status', [
  'INITIATED',
  'PAYMENT_CREATED',
  'CONFIRMED',
  'EXPIRED',
  'EXPIRED_RECOVERY_CONFIRMED',
  'EXPIRED_REFUNDED',
  'OVERSOLD_REFUNDED',
  'RELEASED',
]);
export type CheckoutIntentStatus = (typeof checkoutIntentStatusEnum.enumValues)[number];

export const stockReservationStatusEnum = pgEnum('stock_reservation_status', [
  'RESERVED',
  'CONFIRMED',
  'RELEASED',
  'EXPIRED',
]);
export type StockReservationStatus = (typeof stockReservationStatusEnum.enumValues)[number];

export const promotionRedemptionStatusEnum = pgEnum('promotion_redemption_status', [
  'RESERVED',
  'CONFIRMED',
  'RELEASED',
  'EXPIRED',
]);
export type PromotionRedemptionStatus =
  (typeof promotionRedemptionStatusEnum.enumValues)[number];

export const orderStatusEnum = pgEnum('order_status', [
  'PAID',
  'PREORDER_PAID',
  'PREPARING',
  'SHIPPED',
  'DELIVERED',
  'CANCELED',
  'REFUNDED',
]);
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
