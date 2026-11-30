import { createHash, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/db/schema';
import { checkoutIntents, products } from '../../src/db/schema';

async function seedExpiredIntent(
  db: ReturnType<typeof drizzle<typeof schema>>,
  projectName: string,
) {
    const suffix = `${projectName}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const okId = randomUUID();
    const outId = randomUUID();
    const intentId = randomUUID();
    const rawToken = createHash('sha256').update(randomUUID()).digest('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const mkProduct = (id: string, slug: string, stock: number) => ({
    id,
    slug,
    sku: `E2E-${slug}`,
    title: `Reprise ${slug}`,
    description: 'Produit test reprise.',
    priceCents: 2800,
    weightGrams: 300,
    shippingFormat: 'STANDARD' as const,
    saleMode: 'CLASSIC' as const,
    stockQuantity: stock,
    preorderQuota: 0,
    preorderSoldCount: 0,
    isActive: true,
    });
    const snap = (productId: string, slug: string) => ({
    productId,
    slug,
    sku: `E2E-${slug}`,
    title: `Reprise ${slug}`,
    unitPriceCents: 1,
    quantity: 1,
    reservedPool: 'CLASSIC' as const,
    shipWindow: null,
    weightGrams: 300,
    shippingFormat: 'STANDARD' as const,
    lineSubtotalCents: 1,
    lineAutoDiscountCents: 0,
    linePromoDiscountCents: 0,
    lineTotalCents: 1,
    });

    await db
      .insert(products)
      .values([mkProduct(okId, `ok-${suffix}`, 5), mkProduct(outId, `out-${suffix}`, 0)]);
    await db.insert(checkoutIntents).values({
      id: intentId,
      checkoutSessionTokenHash: createHash('sha256').update(`s-${suffix}`).digest('hex'),
      recoveryTokenHash: tokenHash,
      guestEmail: 'reprise@exemple.fr',
      customerKeyHash: `e2e-${intentId}`,
      status: 'EXPIRED',
      orderType: 'CLASSIC',
      cgvAcceptedAt: new Date(),
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 2,
      totalTtcCents: 2,
      totalHtCents: 2,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      itemsSnapshotJson: [snap(okId, `ok-${suffix}`), snap(outId, `out-${suffix}`)],
      customerSnapshotJson: {
        email: 'reprise@exemple.fr',
        firstName: 'Reprise',
        lastName: 'Cliente',
        phone: null,
        addressLine1: '1 rue Test',
        addressLine2: null,
        postalCode: '31000',
        city: 'Toulouse',
        countryCode: 'FR',
        billingSameAsShipping: true,
        billingFullName: null,
        billingAddressLine1: null,
        billingPostalCode: null,
        billingCity: null,
        billingCountryCode: null,
      },
      shippingSnapshotJson: {
        zoneId: randomUUID(),
        zoneCode: 'LOCAL_TOULOUSE',
        zoneName: 'Toulouse',
        rateId: randomUUID(),
        carrierMethod: 'LOCAL_PICKUP',
        label: 'Retrait Toulouse',
        estimatedDaysLabel: '24-48h',
        formatApplied: 'STANDARD',
        totalWeightGrams: 600,
        baseShippingCents: 0,
        effectiveCarrierCents: 0,
        isFreeShipping: true,
        customsMode: 'NONE',
        customsSurchargeCents: 0,
        customsNotice: null,
        shippingTotalCents: 0,
        hideCarrierAddress: true,
        pickupDistrict: 'Saint-Cyprien',
        pickupInstructions: 'Consignes',
        relayPointName: null,
      },
      pricingSnapshotJson: {
        subtotalCents: 2,
        autoDiscountCents: 0,
        promoDiscountCents: 0,
        totalDiscountCents: 0,
        shippingCents: 0,
        customsSurchargeCents: 0,
        shippingTotalCents: 0,
        totalTtcCents: 2,
        totalHtCents: 2,
        vatCents: 0,
        vatEnabled: false,
        vatRateBps: 0,
        vatMention: 'TVA non applicable, art. 293 B du CGI',
        currency: 'eur',
        appliedAutoCampaigns: [],
        appliedPromo: null,
      },
      expiresAt: new Date(Date.now() - 60_000),
    });
  return { okId, outId, intentId, rawToken };
}

test.describe('Story 2.5 — Page de reprise de commande', () => {
  test('neutral page for unknown token with no-referrer', async ({ page }, testInfo) => {
    await page.setExtraHTTPHeaders({ 'x-real-ip': `203.0.113.${50 + testInfo.workerIndex}` });
    const response = await page.goto(`/commande/reprise/${'0'.repeat(64)}`);
    expect(response?.headers()['referrer-policy']).toBe('no-referrer');
    await expect(page.getByRole('heading', { name: 'Lien invalide ou expiré' })).toBeVisible();
    await expect(page.locator('[data-checkout-reprise="neutral"] a[href="/collections/toutes"]')).toBeVisible();
    await expect(page.locator('[data-checkout-reprise="neutral"] a[href="/contact"]')).toBeVisible();
  });

  test('resumes an expired intent: sold-out line flagged, cart + form prefilled, CGV unchecked', async ({
    page,
  }, testInfo) => {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required');
    }
    await page.setExtraHTTPHeaders({
      'x-real-ip': `203.0.113.${100 + testInfo.workerIndex * 10 + testInfo.project.name.length}`,
    });
    const pg = postgres(databaseUrl, { max: 1 });
    const db = drizzle(pg, { schema });
    const seeded = await seedExpiredIntent(db, testInfo.project.name);
    const { okId, outId, intentId, rawToken } = seeded;
    try {
      await page.goto(`/commande/reprise/${rawToken}`);
      await expect(page.locator('[data-reprise-line-status="SOLD_OUT"]')).toContainText('Épuisé');
      await expect(page.locator('[data-reprise-line-status="AVAILABLE"]')).toContainText(
        'Disponible',
      );
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
      const cta = page.locator('[data-reprise-cta]');
      const box = await cta.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);

      await cta.click();
      await expect(page).toHaveURL(/\/commande$/);
      await expect(page.locator('#checkout-email')).toHaveValue('reprise@exemple.fr');
      await expect(page.locator('#checkout-first-name')).toHaveValue('Reprise');
      const stored = await page.evaluate(() => window.sessionStorage.getItem('pdc_checkout_resume_v1'));
      expect(stored).toBeNull();
    } finally {
      await db.delete(checkoutIntents).where(eq(checkoutIntents.id, intentId));
      await db.delete(products).where(inArray(products.id, [okId, outId]));
      await pg.end();
    }
  });

  test('Nouveau paiement: after resume, step 3 has CGV unchecked and pay CTA fires no initiate-payment', async ({
    page,
  }, testInfo) => {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required');
    }
    await page.setExtraHTTPHeaders({
      'x-real-ip': `203.0.113.${150 + testInfo.workerIndex * 10 + testInfo.project.name.length}`,
    });
    const pg = postgres(databaseUrl, { max: 1 });
    const db = drizzle(pg, { schema });
    const { okId, outId, intentId, rawToken } = await seedExpiredIntent(
      db,
      testInfo.project.name,
    );
    try {
      let initiateCount = 0;
      page.on('request', (req) => {
        if (req.url().includes('/api/checkout/initiate-payment')) {
          initiateCount += 1;
        }
      });

      await page.goto(`/commande/reprise/${rawToken}`);
      await page.locator('[data-reprise-cta]').click();
      await expect(page).toHaveURL(/\/commande$/);
      await expect(page.locator('#checkout-email')).toHaveValue('reprise@exemple.fr');

      await page.getByRole('button', { name: /Continuer vers la livraison/i }).click();
      await expect(page.locator('#checkout-step-2-heading')).toBeVisible();
      await page
        .getByRole('button', { name: /Continuer vers le récapitulatif/i })
        .click();
      await expect(page.locator('#checkout-step-3-heading')).toBeVisible();

      const cgv = page.locator('[data-cgv-checkbox="true"]');
      await expect(cgv).not.toBeChecked();
      await page.locator('[data-pay-cta="true"]').click();
      await expect(cgv).toBeFocused();
      expect(initiateCount).toBe(0);
    } finally {
      await db.delete(checkoutIntents).where(eq(checkoutIntents.id, intentId));
      await db.delete(products).where(inArray(products.id, [okId, outId]));
      await pg.end();
    }
  });
});
