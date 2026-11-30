import { createHash, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/db/schema';
import { orderItems, orders } from '../../src/db/schema';

const BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

async function seedOrder(db: ReturnType<typeof drizzle<typeof schema>>, status: 'PAID' | 'PREORDER_PAID') {
  const id = randomUUID();
  const suffix = Array.from({ length: 10 }, () => BASE32[Math.floor(Math.random() * 32)]).join('');
  const orderNumber = `CMD-2026-${suffix}`;
  const rawToken = createHash('sha256').update(randomUUID()).digest('hex');
  const email = `suivi-${suffix.toLowerCase()}@exemple.fr`;
  await db.insert(orders).values({
    id,
    orderNumber,
    guestEmail: email,
    status,
    orderType: status === 'PREORDER_PAID' ? 'PREORDER' : 'CLASSIC',
    consolidatedShipWindow: status === 'PREORDER_PAID' ? 'Octobre 2026' : null,
    paymentIntentId: `pi_e2e_${id}`,
    trackingTokenHash: createHash('sha256').update(rawToken).digest('hex'),
    shippingZoneCode: 'LOCAL_TOULOUSE',
    shippingCarrierMethod: 'LOCAL_PICKUP',
    subtotalCents: 4200,
    totalTtcCents: 4200,
    totalHtCents: 4200,
    vatMention: 'TVA non applicable, art. 293 B du CGI',
    receiptUrl: 'https://pay.stripe.com/receipts/e2e',
    paidAt: new Date(),
    customerSnapshotJson: {
      email,
      firstName: 'Suivi',
      lastName: 'Cliente',
      phone: null,
      addressLine1: '12 rue Secrète',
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
      totalWeightGrams: 300,
      baseShippingCents: 0,
      effectiveCarrierCents: 0,
      isFreeShipping: true,
      customsMode: 'NONE',
      customsSurchargeCents: 0,
      customsNotice: null,
      shippingTotalCents: 0,
      hideCarrierAddress: true,
      pickupDistrict: null,
      pickupInstructions: null,
      relayPointName: null,
    },
    pricingSnapshotJson: {
      subtotalCents: 4200,
      autoDiscountCents: 0,
      promoDiscountCents: 0,
      totalDiscountCents: 0,
      shippingCents: 0,
      customsSurchargeCents: 0,
      shippingTotalCents: 0,
      totalTtcCents: 4200,
      totalHtCents: 4200,
      vatCents: 0,
      vatEnabled: false,
      vatRateBps: 0,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      currency: 'eur',
      appliedAutoCampaigns: [],
      appliedPromo: null,
    },
  });
  await db.insert(orderItems).values({
    orderId: id,
    slug: `suivi-${suffix}`,
    sku: `SUIVI-${suffix}`,
    title: 'Bougie Suivi',
    unitPriceCents: 4200,
    quantity: 1,
    reservedPool: 'CLASSIC',
    weightGrams: 300,
    shippingFormat: 'STANDARD',
    lineSubtotalCents: 4200,
    lineTotalCents: 4200,
  });
  return { id, orderNumber, rawToken, email };
}

// IP aléatoire par test : la limite de débit (10 essais / 15 min / IP) persiste entre deux passes E2E.
function randomIp(): string {
  const octet = () => 1 + Math.floor(Math.random() * 253);
  return `10.${octet()}.${octet()}.${octet()}`;
}

test.describe('Story 3.3 — Suivi invité', () => {
  // Un client par groupe de tests : Playwright rejoue le describe pour chaque projet (viewport)
  // dans le même worker, donc un client partagé fermé par afterAll casserait le groupe suivant.
  let client: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let created: string[] = [];

  test.beforeAll(() => {
    client = postgres(process.env.DATABASE_URL!, { max: 1 });
    db = drizzle(client, { schema });
    created = [];
  });

  test.afterAll(async () => {
    for (const id of created) {
      await db.delete(orders).where(eq(orders.id, id));
    }
    await client.end();
  });

  test('search: neutral for a wrong combination, detail for the right one', async ({ page }) => {
    const seeded = await seedOrder(db, 'PAID');
    created.push(seeded.id);
    await page.setExtraHTTPHeaders({ 'x-real-ip': randomIp() });
    await page.goto('/suivi');

    await page.getByLabel('Numéro de commande').fill(seeded.orderNumber);
    await page.getByLabel('Email ou code postal de livraison').fill('mauvais@exemple.fr');
    await page.getByRole('button', { name: 'Suivre ma commande' }).click();
    const neutral = page.locator('[data-suivi="neutral"]');
    await expect(neutral).toBeVisible();
    await expect(neutral.locator('a[href="/contact"]')).toBeVisible();
    await expect(page.getByText('12 rue Secrète')).toHaveCount(0);

    await page.getByLabel('Email ou code postal de livraison').fill('31000');
    await page.getByRole('button', { name: 'Suivre ma commande' }).click();
    await expect(page.locator('[data-suivi="detail"]')).toBeVisible();
    await expect(page.getByText('12 rue Secrète')).toBeVisible();
    await expect(page.getByText('Confirmée')).toBeVisible();
    await expect(page.locator('a[href="https://pay.stripe.com/receipts/e2e"]')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });

  test('token link: summary first, verification unlocks detail and cookie keeps it', async ({ page, context }) => {
    const seeded = await seedOrder(db, 'PREORDER_PAID');
    created.push(seeded.id);
    await page.setExtraHTTPHeaders({ 'x-real-ip': randomIp() });
    const response = await page.goto(`/suivi/${seeded.rawToken}`);
    expect(response?.headers()['referrer-policy']).toBe('no-referrer');
    expect(response?.headers()['x-robots-tag']).toBe('noindex');

    await expect(page.getByText(seeded.orderNumber)).toBeVisible();
    await expect(page.getByText("En attente d'arrivage")).toBeVisible();
    await expect(page.getByText('12 rue Secrète')).toHaveCount(0);
    await expect(page.locator('a[href^="https://pay.stripe.com"]')).toHaveCount(0);

    await page.getByLabel('Email ou code postal de livraison').fill(seeded.email.toUpperCase());
    await page.getByRole('button', { name: 'Vérifier' }).click();
    await expect(page.getByText('12 rue Secrète')).toBeVisible();
    await expect(page.locator('[data-suivi="pickup"]')).toBeVisible();

    const cookie = (await context.cookies()).find((c) => c.name === 'tracking_proof');
    expect(cookie?.path).toBe('/suivi');
    expect(cookie?.httpOnly).toBe(true);

    await page.reload();
    await expect(page.getByText('12 rue Secrète')).toBeVisible();
  });

  test('invalid tokens give the same neutral page', async ({ page }) => {
    for (const token of ['0'.repeat(64), 'pas-un-jeton']) {
      await page.goto(`/suivi/${token}`);
      await expect(page.locator('[data-suivi="neutral"]')).toBeVisible();
      await expect(page.locator('[data-suivi="neutral"] a[href="/contact"]')).toBeVisible();
    }
  });
});
