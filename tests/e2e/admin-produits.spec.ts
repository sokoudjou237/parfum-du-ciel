import { createHash, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { hashPassword } from 'better-auth/crypto';
import { eq, inArray, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/db/schema';
import {
  accounts,
  categories,
  orderItems,
  orders,
  products,
  users,
} from '../../src/db/schema';

const PASSWORD = 'motdepasse-admin-prod-42';

const client = postgres(process.env.DATABASE_URL!, { max: 2 });
const db = drizzle(client, { schema });

function randomIp(): string {
  const octet = () => 1 + Math.floor(Math.random() * 253);
  return `10.${octet()}.${octet()}.${octet()}`;
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function expectTouchTargets(page: Page, selector: string) {
  const handles = await page.locator(selector).elementHandles();
  for (const handle of handles) {
    const box = await handle.boundingBox();
    if (box) {
      expect(box.height).toBeGreaterThanOrEqual(43.5);
      expect(box.width).toBeGreaterThanOrEqual(43.5);
    }
  }
}

test.describe('Story 4.2 — Gestion catalogue, catégories & visuels (/admin/produits)', () => {
  const runTag = `e2e42-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
  const createdOrderIds: string[] = [];

  test.afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await db.delete(orders).where(inArray(orders.id, createdOrderIds));
    }
    await db.delete(products).where(like(products.slug, `${runTag}-%`));
    await db.delete(categories).where(like(categories.slug, `${runTag}-%`));
    await db.delete(users).where(like(users.email, `${runTag}-%@exemple.fr`));
  });

  test.beforeEach(async ({ page }) => {
    await page.context().setExtraHTTPHeaders({ 'x-real-ip': randomIp() });
  });

  test('manages categories, creates product with R2 upload + alt validation, verifies storefront, and handles hard vs soft delete', async ({
    page,
  }, testInfo) => {
    const projectSlug = testInfo.project.name.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const adminEmail = `${runTag}-${projectSlug}-admin@exemple.fr`;
    const adminId = randomUUID();
    const now = new Date();

    await db.insert(users).values({
      id: adminId,
      name: 'Claire Admin',
      email: adminEmail,
      emailVerified: true,
      role: 'ADMIN',
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(accounts).values({
      id: randomUUID(),
      accountId: adminId,
      providerId: 'credential',
      userId: adminId,
      password: await hashPassword(PASSWORD),
      createdAt: now,
      updatedAt: now,
    });

    // Seed an ordered product to verify soft-delete behavior
    const orderedProductId = randomUUID();
    const orderedSlug = `${runTag}-${projectSlug}-ordered`;
    const orderedSku = `${runTag.slice(0, 6)}-${projectSlug}-ORD`.toUpperCase();
    await db.insert(products).values({
      id: orderedProductId,
      slug: orderedSlug,
      sku: orderedSku,
      title: `Produit Commandé ${projectSlug}`,
      description: 'Produit lié à une commande',
      priceCents: 3100,
      weightGrams: 300,
      shippingFormat: 'STANDARD',
      saleMode: 'CLASSIC',
      stockQuantity: 5,
      preorderQuota: 0,
      preorderSoldCount: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const orderId = randomUUID();
    createdOrderIds.push(orderId);
    await db.insert(orders).values({
      id: orderId,
      orderNumber: `CMD-2026-${projectSlug.slice(0, 4).toUpperCase()}${Date.now().toString(36).slice(-6).toUpperCase()}`,
      guestEmail: 'buyer@exemple.fr',
      status: 'PAID',
      orderType: 'CLASSIC',
      paymentIntentId: `pi_${runTag}_${projectSlug}`,
      trackingTokenHash: createHash('sha256').update(`${runTag}-${projectSlug}`).digest('hex'),
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 3100,
      totalTtcCents: 3100,
      totalHtCents: 3100,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      paidAt: now,
      customerSnapshotJson: {
        email: 'buyer@exemple.fr',
        firstName: 'A',
        lastName: 'B',
        phone: null,
        addressLine1: '1 rue',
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
      shippingSnapshotJson: { label: 'Retrait Toulouse' } as never,
      pricingSnapshotJson: {} as never,
    });
    await db.insert(orderItems).values({
      orderId,
      productId: orderedProductId,
      slug: orderedSlug,
      sku: orderedSku,
      title: `Produit Commandé ${projectSlug}`,
      unitPriceCents: 3100,
      quantity: 1,
      reservedPool: 'CLASSIC',
      weightGrams: 300,
      shippingFormat: 'STANDARD',
      lineSubtotalCents: 3100,
      lineTotalCents: 3100,
    });

    // Sign in as ADMIN
    await page.goto('/admin/connexion');
    await page.getByLabel('Adresse email').fill(adminEmail);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: /Se connecter/i }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // 1. Navigate to /admin/produits and create a category
    await page.goto('/admin/produits');
    await expectNoHorizontalOverflow(page);

    await page.locator('[data-admin="tab-categories"]').click();
    await expect(page.locator('[data-admin="new-category"]')).toBeVisible();
    await page.locator('[data-admin="new-category"]').click();

    const catSlug = `${runTag}-${projectSlug}-cat`;
    await page.getByLabel('Nom *').fill(`Collection ${projectSlug}`);
    await page.getByLabel('Slug URL *').fill(catSlug);
    await page.locator('[data-admin="category-save"]').click();
    await expect(page.locator('[data-admin="categories-list"]')).toContainText(catSlug);

    // 2. Switch back to Produits tab and create a new product with R2 upload
    await page.locator('[data-admin="tab-produits"]').click();
    await page.locator('[data-admin="new-product"]').click();
    await expectNoHorizontalOverflow(page);

    const draftSlug = `${runTag}-${projectSlug}-nouveau`;
    const draftSku = `${runTag.slice(0, 6)}-${projectSlug}-NEW`.toUpperCase();
    const fakeR2Key = `products/2026/12/${runTag}-${projectSlug}-cover.png`;

    await page.route('**/api/admin/uploads/presign', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          uploadUrl: '/_mock-r2/upload',
          key: fakeR2Key,
          publicUrl: '/images/logo.jpeg',
          requiredHeaders: {
            'Content-Type': 'image/png',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
          maxBytes: 10 * 1024 * 1024,
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
        }),
      });
    });
    await page.route('**/_mock-r2/**', async (route) => {
      await route.fulfill({ status: 200, body: '' });
    });

    await page.getByLabel('Titre *').fill(`Carnet Lumière ${projectSlug}`);
    await page.getByLabel('Slug URL *').fill(draftSlug);
    await page.getByLabel('Code SKU *').fill(draftSku);
    await page.getByLabel('Description *').fill('Carnet illustré de test E2E');
    await page.getByLabel('Prix TTC (€) *').fill('24,50');
    await page.getByLabel('Stock physique').fill('8');

    // Upload a 1x1 PNG
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
    await page.locator('[data-admin="product-image-input"]').setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBase64, 'base64'),
    });
    await expect(page.locator('[data-admin="image-alt-0"]')).toBeVisible();

    // Try saving without alt_text -> preserves inputs and displays destructive error
    await page.locator('[data-admin="product-save"]').click();
    await expect(page.locator('[data-admin="product-editor-error"]')).toContainText('texte alternatif');
    await expect(page.locator('[data-toast-viewport="true"] [role="alert"]')).toBeVisible();
    await page.locator('[data-toast-viewport="true"] button[aria-label="Fermer la notification"]').last().click();
    await expect(page.getByLabel('Titre *')).toHaveValue(`Carnet Lumière ${projectSlug}`);
    await expect(page.getByLabel('Prix TTC (€) *')).toHaveValue('24,50');

    // Provide alt_text and save -> appears immediately on storefront
    await page.locator('[data-admin="image-alt-0"]').fill('Couverture Carnet Lumière');
    await page.locator('[data-admin="product-save"]').click();
    await expect(page.locator('[data-admin="product-save"]')).toBeHidden();
    await page.goto(`/admin/produits?q=${encodeURIComponent(`${runTag}-${projectSlug}`)}`);
    await expect(page.locator(`[data-admin-product="${draftSlug}"]:visible`)).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Verify immediate storefront visibility
    await page.goto(`/produits/${draftSlug}`);
    await expect(page.getByRole('heading', { name: `Carnet Lumière ${projectSlug}` })).toBeVisible();

    // 3. Return to /admin/produits -> test ModaleAdmin initial focus on Annuler + hard delete
    await page.goto(`/admin/produits?q=${encodeURIComponent(`${runTag}-${projectSlug}`)}`);
    await page.locator(`[data-admin="delete-${draftSlug}"]:visible`).click();
    await expect(page.locator('[data-admin="modal"]')).toBeVisible();
    await expect(page.locator('[data-admin="modal-cancel"]')).toBeFocused();
    await expectTouchTargets(page, '[data-admin="modal"] button');

    // Cancel first -> product stays
    await page.locator('[data-admin="modal-cancel"]').click();
    await expect(page.locator('[data-admin="modal"]')).toBeHidden();
    await expect(page.locator(`[data-admin-product="${draftSlug}"]:visible`)).toBeVisible();

    // Confirm hard delete -> disappears and /produits/[slug] returns 404
    await page.locator(`[data-admin="delete-${draftSlug}"]:visible`).click();
    await page.locator('[data-admin="modal-confirm"]').click();
    await expect(page.locator(`[data-admin-product="${draftSlug}"]:visible`)).toHaveCount(0);

    const deletedPublicRes = await page.request.get(`/produits/${draftSlug}`);
    expect(deletedPublicRes.status()).toBe(404);

    // 4. Soft-delete ordered product -> deleted_at set in DB & order preserved
    await page.locator(`[data-admin="delete-${orderedSlug}"]:visible`).click();
    await expect(page.locator('[data-admin="modal"]')).toContainText('soft-delete');
    await page.locator('[data-admin="modal-confirm"]').click();
    await expect(page.locator(`[data-admin-product="${orderedSlug}"]:visible`)).toHaveCount(0);

    const [softDeletedRow] = await db
      .select()
      .from(products)
      .where(eq(products.id, orderedProductId));
    expect(softDeletedRow?.deletedAt).not.toBeNull();
    expect(softDeletedRow?.isActive).toBe(false);

    const orderItemsRemaining = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));
    expect(orderItemsRemaining).toHaveLength(1);
  });
});
