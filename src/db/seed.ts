import fs from 'node:fs';
import path from 'node:path';
import { and, eq, isNull, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
  DEFAULT_CATALOG_CATEGORIES,
  DEFAULT_CATALOG_PRODUCTS,
} from './catalog-defaults';
import { DEFAULT_EDITORIAL_PAGES, EDITORIAL_PAGE_SLUGS } from './editorial-defaults';
import { DEFAULT_PROMOTIONS } from './promotion-defaults';
import { DEFAULT_SHIPPING_ZONES } from './shipping-defaults';
import {
  categories,
  editorialPages,
  productCategories,
  productImages,
  products,
  promotions,
  shippingRates,
  shippingZones,
  storeSettings,
} from './schema';

/**
 * Idempotent seed ensuring store_settings singleton (id = 1), the 5 fixed editorial pages,
 * and the initial 2027 catalog (categories, products, links, images) exist.
 * Keeps editorial_banners empty so storefront home starts with the editorial #FAF9F7 fallback.
 */
export async function seedDatabase(databaseUrl?: string): Promise<void> {
  if (databaseUrl === undefined && !process.env.DATABASE_URL?.trim() && fs.existsSync('.env')) {
    process.loadEnvFile('.env');
  }

  const resolvedUrl = (databaseUrl ?? process.env.DATABASE_URL ?? '').trim();
  if (!resolvedUrl) {
    throw new Error('DATABASE_URL is required to run seed');
  }

  const client = postgres(resolvedUrl, { max: 1 });
  const db = drizzle(client);

  try {
    await db
      .insert(storeSettings)
      .values({
        id: 1,
        storeName: 'PARFUM DU CIEL',
        brandSubtitle: 'Ministère des Femmes',
        contactEmail: 'contact@parfumduciel.fr',
        adminAlertEmail: 'contact@parfumduciel.fr',
        siret: null,
        instagramUrl: null,
        pickupSummary: "Retrait à l'atelier (Toulouse) — Offert",
        pickupAddress: null,
        pickupInstructions:
          "Toulouse — L'adresse exacte et les consignes de retrait vous sont communiquées dès que votre commande est prête.",
        reservationTtlMinutes: 10,
        vatEnabled: false,
        vatRateBps: 0,
        vatMention: 'TVA non applicable, art. 293 B du CGI',
      })
      .onConflictDoNothing({ target: storeSettings.id });

    for (const slug of EDITORIAL_PAGE_SLUGS) {
      const page = DEFAULT_EDITORIAL_PAGES[slug];
      await db
        .insert(editorialPages)
        .values({
          slug: page.slug,
          title: page.title,
          subtitle: page.subtitle,
          bodyMarkdown: page.bodyMarkdown,
          seoDescription: page.seoDescription,
        })
        .onConflictDoNothing({ target: editorialPages.slug });
    }

    const categoryIdBySlug = new Map<string, string>();
    for (const category of DEFAULT_CATALOG_CATEGORIES) {
      await db
        .insert(categories)
        .values({
          slug: category.slug,
          name: category.name,
          description: category.description,
          sortOrder: category.sortOrder,
          isActive: true,
        })
        .onConflictDoNothing({ target: categories.slug });

      const [existingCategory] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, category.slug))
        .limit(1);

      if (existingCategory) {
        categoryIdBySlug.set(category.slug, existingCategory.id);
      }
    }

    for (const item of DEFAULT_CATALOG_PRODUCTS) {
      const [existingProduct] = await db
        .select({ id: products.id, deletedAt: products.deletedAt })
        .from(products)
        .where(or(eq(products.slug, item.slug), eq(products.sku, item.sku)))
        .limit(1);

      if (existingProduct?.deletedAt) {
        continue;
      }

      let productId = existingProduct?.id;
      if (!productId) {
        const [inserted] = await db
          .insert(products)
          .values({
            slug: item.slug,
            sku: item.sku,
            title: item.title,
            subtitle: item.subtitle,
            description: item.description,
            priceCents: item.priceCents,
            compareAtPriceCents: item.compareAtPriceCents,
            weightGrams: item.weightGrams,
            shippingFormat: item.shippingFormat,
            saleMode: item.saleMode,
            stockQuantity: item.stockQuantity,
            preorderQuota: item.preorderQuota,
            preorderSoldCount: item.preorderSoldCount,
            preorderShipWindow: item.preorderShipWindow,
            lowStockThreshold: item.lowStockThreshold,
            isFeatured: item.isFeatured,
            isActive: true,
            sortOrder: item.sortOrder,
          })
          .onConflictDoNothing()
          .returning({ id: products.id });

        productId = inserted?.id;
        if (!productId) {
          const [fallback] = await db
            .select({ id: products.id })
            .from(products)
            .where(and(eq(products.slug, item.slug), isNull(products.deletedAt)))
            .limit(1);
          productId = fallback?.id;
        }
      }

      if (!productId) {
        continue;
      }

      for (const categorySlug of item.categorySlugs) {
        const categoryId = categoryIdBySlug.get(categorySlug);
        if (!categoryId) {
          continue;
        }
        await db
          .insert(productCategories)
          .values({
            productId,
            categoryId,
            sortOrder: item.sortOrder,
          })
          .onConflictDoNothing();
      }

      for (const image of item.images) {
        await db
          .insert(productImages)
          .values({
            productId,
            r2Key: image.r2Key,
            altText: image.altText,
            isDecorative: image.isDecorative,
            isPrimary: image.isPrimary,
            isHoverAlt: image.isHoverAlt,
            sortOrder: image.sortOrder,
          })
          .onConflictDoNothing({ target: productImages.r2Key });
      }
    }

    for (const promo of DEFAULT_PROMOTIONS) {
      if (promo.code) {
        const [existingPromo] = await db
          .select({ id: promotions.id })
          .from(promotions)
          .where(eq(promotions.code, promo.code))
          .limit(1);

        if (existingPromo) {
          continue;
        }
      }

      await db
        .insert(promotions)
        .values({
          name: promo.name,
          description: promo.description,
          code: promo.code,
          scope: promo.scope,
          discountType: promo.discountType,
          discountValue: promo.discountValue,
          minSubtotalCents: promo.minSubtotalCents,
          maxUses: promo.maxUses,
          maxUsesPerCustomer: promo.maxUsesPerCustomer,
          usedCount: promo.usedCount,
          isStackable: promo.isStackable,
          isActive: promo.isActive,
          startsAt: promo.startsAt,
          endsAt: promo.endsAt,
        })
        .onConflictDoNothing();
    }

    for (const zone of DEFAULT_SHIPPING_ZONES) {
      await db
        .insert(shippingZones)
        .values({
          code: zone.code,
          name: zone.name,
          description: zone.description,
          countryCodes: zone.countryCodes,
          postalPrefixes: zone.postalPrefixes,
          freeShippingThresholdCents: zone.freeShippingThresholdCents,
          customsMode: zone.customsMode,
          customsSurchargeCents: zone.customsSurchargeCents,
          customsNotice: zone.customsNotice,
          pickupDistrict: zone.pickupDistrict,
          pickupInstructions: zone.pickupInstructions,
          isActive: zone.isActive,
          sortOrder: zone.sortOrder,
        })
        .onConflictDoNothing({ target: shippingZones.code });

      const [existingZone] = await db
        .select({ id: shippingZones.id })
        .from(shippingZones)
        .where(eq(shippingZones.code, zone.code))
        .limit(1);

      if (!existingZone) {
        continue;
      }

      const existingRates = await db
        .select({ id: shippingRates.id })
        .from(shippingRates)
        .where(eq(shippingRates.zoneId, existingZone.id))
        .limit(1);

      if (existingRates.length === 0 && zone.rates.length > 0) {
        await db.insert(shippingRates).values(
          zone.rates.map((rate) => ({
            zoneId: existingZone.id,
            carrierMethod: rate.carrierMethod,
            label: rate.label,
            formatFilter: rate.formatFilter,
            minWeightGrams: rate.minWeightGrams,
            maxWeightGrams: rate.maxWeightGrams,
            priceCents: rate.priceCents,
            estimatedDaysLabel: rate.estimatedDaysLabel,
            isActive: rate.isActive,
            sortOrder: rate.sortOrder,
          })),
        );
      }
    }
  } finally {
    await client.end();
  }
}

export const seedStoreSettings = seedDatabase;

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  path.basename(process.argv[1] ?? '') === 'seed.ts';

if (isDirectExecution) {
  seedDatabase()
    .then(() => {
      console.log('[seed] store_settings id=1, 5 editorial_pages, and 2027 catalog ensured');
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error('[seed] failed', error instanceof Error ? error.message : 'unknown error');
      process.exit(1);
    });
}
