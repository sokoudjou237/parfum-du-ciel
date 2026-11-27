import { pgEnum } from 'drizzle-orm/pg-core';

export const productSaleModeEnum = pgEnum('product_sale_mode', ['CLASSIC', 'PREORDER']);
export type ProductSaleMode = (typeof productSaleModeEnum.enumValues)[number];

export const shippingFormatEnum = pgEnum('shipping_format', ['STANDARD', 'GRAND_FORMAT']);
export type ShippingFormat = (typeof shippingFormatEnum.enumValues)[number];
