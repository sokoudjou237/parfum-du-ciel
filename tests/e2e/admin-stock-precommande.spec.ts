import { createHash, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { hashPassword } from 'better-auth/crypto';
import { eq, inArray, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/db/schema';
import {
  accounts,
  checkoutIntents,
  orderItems,
  orders,
  products,
  stockReservations,
  users,
} from '../../src/db/schema';

const PASSWORD = 'motdepasse-admin-stock-43';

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

test.describe('Story 4.3 — Pilotage précommandes, arrivages & bascule classique (/admin/produits)', () => {
  const runTag = `e2e43-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
  const createdOrderIds: string[] = [];
  const createdIntentIds: string[] = [];

  test.afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await db.delete(orders).where(inArray(orders.id, createdOrderIds));
    }
    if (createdIntentIds.length > 0) {
      await db.delete(checkoutIntents).where(inArray(checkoutIntents.id, createdIntentIds));
    }
    await db.delete(products).where(like(products.slug, `${runTag}-%`));
    await db.delete(users).where(like(users.email, `${runTag}-%@exemple.fr`));
  });

  test.beforeEach(async ({ page }) => {
    await page.context().setExtraHTTPHeaders({ 'x-real-ip': randomIp() });
  });

  test('executes Flow 4: PREORDER config, air switch PREORDER -> CLASSIC, sea arrival +200, reservation floor block, and ModaleAdmin 0 confirmation', async ({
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

    const productId = randomUUID();
    const productSlug = `${runTag}-${projectSlug}-agenda`;
    const productSku = `${runTag.slice(0, 6)}-${projectSlug}-AG43`.toUpperCase();

    await db.insert(products).values({
      id: productId,
      slug: productSlug,
      sku: productSku,
      title: `Agenda Lumière ${projectSlug}`,
      description: 'Agenda de test E2E Flow 4',
      priceCents: 3200,
      weightGrams: 420,
      shippingFormat: 'STANDARD',
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 100,
      preorderSoldCount: 80,
      preorderShipWindow: 'Expédition oct. 2026',
      lowStockThreshold: 5,
      isActive: true,
    });

    // Seed 80 PREORDER_PAID units owed
    const orderId = randomUUID();
    createdOrderIds.push(orderId);
    await db.insert(orders).values({
      id: orderId,
      orderNumber: `CMD-2026-43${orderId.slice(0, 8).toUpperCase()}`,
      guestEmail: 'precommande@exemple.fr',
      status: 'PREORDER_PAID',
      orderType: 'PREORDER',
      consolidatedShipWindow: 'Expédition oct. 2026',
      paymentIntentId: `pi_${runTag}_${projectSlug}`,
      trackingTokenHash: createHash('sha256').update(`${runTag}-${projectSlug}`).digest('hex'),
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 256_000,
      totalTtcCents: 256_000,
      totalHtCents: 256_000,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      paidAt: now,
      customerSnapshotJson: {
        email: 'precommande@exemple.fr',
        firstName: 'Marie',
        lastName: 'Test',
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
      productId,
      slug: productSlug,
      sku: productSku,
      title: `Agenda Lumière ${projectSlug}`,
      unitPriceCents: 3200,
      quantity: 80,
      reservedPool: 'PREORDER',
      shipWindow: 'Expédition oct. 2026',
      weightGrams: 420,
      shippingFormat: 'STANDARD',
      lineSubtotalCents: 256_000,
      lineTotalCents: 256_000,
    });

    // Seed 2 active PREORDER reservations (3DS2 in progress)
    const preorderIntentId = randomUUID();
    createdIntentIds.push(preorderIntentId);
    const preorderSessionHash = createHash('sha256')
      .update(`${runTag}-${projectSlug}-pre`)
      .digest('hex');
    await db.insert(checkoutIntents).values({
      id: preorderIntentId,
      checkoutSessionTokenHash: preorderSessionHash,
      recoveryTokenHash: createHash('sha256').update(`${runTag}-${projectSlug}-prec`).digest('hex'),
      guestEmail: '3ds2@exemple.fr',
      customerKeyHash: 'k',
      status: 'PAYMENT_CREATED',
      orderType: 'PREORDER',
      cgvAcceptedAt: now,
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 6400,
      totalTtcCents: 6400,
      totalHtCents: 6400,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      itemsSnapshotJson: [],
      customerSnapshotJson: {
        email: '3ds2@exemple.fr',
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
      expiresAt: new Date(now.getTime() + 600_000),
    });
    const [preorderResRow] = await db
      .insert(stockReservations)
      .values({
        checkoutIntentId: preorderIntentId,
        productId,
        checkoutSessionTokenHash: preorderSessionHash,
        reservedPool: 'PREORDER',
        quantity: 2,
        status: 'RESERVED',
        expiresAt: new Date(now.getTime() + 600_000),
      })
      .returning({ id: stockReservations.id });

    // Sign in as ADMIN
    await page.goto('/admin/connexion');
    await page.getByLabel('Adresse email').fill(adminEmail);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: /Se connecter/i }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // 1. Open /admin/produits and verify read-only summary in editor + shortcut to Stock & Précommande
    await page.goto(`/admin/produits?q=${encodeURIComponent(`${runTag}-${projectSlug}`)}`);
    await expectNoHorizontalOverflow(page);
    await expect(page.locator(`[data-admin-product="${productSlug}"]:visible`)).toContainText(
      '80 due(s) préco.',
    );

    await page.locator(`[data-admin="edit-${productSlug}"]:visible`).click();
    await expect(page.locator('[data-admin="product-editor-stock-readonly"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.locator('[data-admin="open-stock-panel-from-editor"]').click();

    // 2. Verify Stock & Précommande panel counters & touch targets
    await expect(page.locator('[data-admin="stock-preorder-panel"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page, '[data-admin="stock-preorder-panel"] button');
    await expect(page.locator('[data-admin="kpi-preorder-owed"]')).toHaveText('80');
    await expect(page.locator('[data-admin="kpi-active-reservations"]')).toContainText(
      'Classique : 0 · Préco. : 2',
    );

    // 3. Test empty ship window -> VALIDATION_ERROR + toast + preserved input
    await page.locator('[data-admin="preorder-quota-input"]').fill('300');
    await page.locator('[data-admin="preorder-ship-window-input"]').fill('   ');
    await page.locator('[data-admin="preorder-batch-label-input"]').fill('Prévente 2027');
    await page.locator('[data-admin="preorder-config-submit"]').click();

    await expect(page.locator('[data-admin="stock-panel-error"]')).toContainText(
      'fenêtre d’expédition',
    );
    await expect(page.locator('[data-toast-viewport="true"] [role="alert"]')).toBeVisible();
    await page
      .locator('[data-toast-viewport="true"] button[aria-label="Fermer la notification"]')
      .last()
      .click();
    await expect(page.locator('[data-admin="preorder-quota-input"]')).toHaveValue('300');
    await expect(page.locator('[data-admin="preorder-batch-label-input"]')).toHaveValue(
      'Prévente 2027',
    );

    // 4. Valid PREORDER update + check storefront badge
    await page.locator('[data-admin="preorder-ship-window-input"]').fill('Expédition nov. 2026');
    await page.locator('[data-admin="preorder-config-submit"]').click();
    await expect(page.locator('[data-admin="stock-panel-badge"]')).toContainText(
      'Précommande · Expédition nov. 2026',
    );
    await expect(page.locator('[data-admin="kpi-available"]')).toHaveText('218');

    await page.goto(`/produits/${productSlug}`);
    await expect(page.locator('main')).toContainText('Précommande · Expédition nov. 2026');

    // 5. Return to Stock & Précommande and switch PREORDER -> CLASSIC via air arrival assistant (100 - 80 = 20)
    await page.goto(`/admin/produits?q=${encodeURIComponent(`${runTag}-${projectSlug}`)}`);
    await page.locator(`[data-admin="stock-${productSlug}"]:visible`).click();
    await expect(page.locator('[data-admin="form-switch-to-classic"]')).toBeVisible();

    await page.locator('[data-admin="arrival-received-input"]').fill('100');
    await expect(page.locator('[data-admin="free-surplus-input"]')).toHaveValue('20');
    await expect(page.locator('[data-admin="surplus-formula-preview"]')).toContainText(
      '100 reçue(s) − 80 due(s) = 20 unité(s) de surplus libre',
    );
    await page.locator('[data-admin="switch-classic-batch-input"]').fill('Vague avion #1');
    await page.locator('[data-admin="switch-to-classic-submit"]').click();

    await expect(page.locator('[data-admin="stock-panel-badge"]')).toHaveText('En stock');
    await expect(page.locator('[data-admin="kpi-available"]')).toHaveText('20');
    await expect(page.locator('[data-admin="preorder-owed-reminder"]')).toContainText('80');
    await expect(page.locator('[data-admin="stock-adjustments-history"]')).toContainText(
      'Vague avion #1',
    );

    // Confirm 3DS2 PREORDER reservation stayed RESERVED in DB
    const [preResAfter] = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.id, preorderResRow!.id));
    expect(preResAfter?.status).toBe('RESERVED');

    // Confirm storefront shows En stock
    await page.goto(`/produits/${productSlug}`);
    await expect(page.locator('main')).toContainText('En stock');

    // 6. Sea arrival +200 (`Vague bateau #2`) -> 220
    await page.goto(`/admin/produits?q=${encodeURIComponent(`${runTag}-${projectSlug}`)}`);
    await page.locator(`[data-admin="stock-${productSlug}"]:visible`).click();
    await expect(page.locator('[data-admin="form-adjust-stock"]')).toBeVisible();

    await page.locator('[data-admin="stock-delta-input"]').fill('200');
    await page.locator('[data-admin="stock-batch-label-input"]').fill('Vague bateau #2');
    await page.locator('[data-admin="stock-adjust-submit"]').click();

    await expect(page.locator('[data-admin="kpi-available"]')).toHaveText('220');
    await expect(page.locator('[data-admin="stock-adjustments-history"]')).toContainText(
      'Vague bateau #2',
    );

    // 7. Seed 3 active CLASSIC reservations -> attempt -218 (target 2 < 3) -> blocked + input preserved
    const classicIntentId = randomUUID();
    createdIntentIds.push(classicIntentId);
    const classicSessionHash = createHash('sha256')
      .update(`${runTag}-${projectSlug}-cls`)
      .digest('hex');
    await db.insert(checkoutIntents).values({
      id: classicIntentId,
      checkoutSessionTokenHash: classicSessionHash,
      recoveryTokenHash: createHash('sha256').update(`${runTag}-${projectSlug}-clsc`).digest('hex'),
      guestEmail: 'cls@exemple.fr',
      customerKeyHash: 'k',
      status: 'PAYMENT_CREATED',
      orderType: 'CLASSIC',
      cgvAcceptedAt: now,
      shippingZoneCode: 'LOCAL_TOULOUSE',
      shippingCarrierMethod: 'LOCAL_PICKUP',
      subtotalCents: 9600,
      totalTtcCents: 9600,
      totalHtCents: 9600,
      vatMention: 'TVA non applicable, art. 293 B du CGI',
      itemsSnapshotJson: [],
      customerSnapshotJson: {
        email: 'cls@exemple.fr',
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
      expiresAt: new Date(now.getTime() + 600_000),
    });
    const [classicResRow] = await db
      .insert(stockReservations)
      .values({
        checkoutIntentId: classicIntentId,
        productId,
        checkoutSessionTokenHash: classicSessionHash,
        reservedPool: 'CLASSIC',
        quantity: 3,
        status: 'RESERVED',
        expiresAt: new Date(now.getTime() + 600_000),
      })
      .returning({ id: stockReservations.id });

    await page.getByLabel('Ajustement manuel').check();
    await page.locator('[data-admin="stock-delta-input"]').fill('-218');
    await page.locator('[data-admin="stock-batch-label-input"]').fill('Test blocage');
    await page.locator('[data-admin="stock-adjust-submit"]').click();

    await expect(page.locator('[data-admin="stock-panel-error"]')).toContainText('3');
    await expect(page.locator('[data-toast-viewport="true"] [role="alert"]')).toBeVisible();
    await page
      .locator('[data-toast-viewport="true"] button[aria-label="Fermer la notification"]')
      .last()
      .click();
    await expect(page.locator('[data-admin="stock-delta-input"]')).toHaveValue('-218');
    await expect(page.locator('[data-admin="stock-batch-label-input"]')).toHaveValue(
      'Test blocage',
    );

    // 8. Release CLASSIC reservation -> test ModaleAdmin confirmation before setting stock to 0 (Épuisé)
    await db
      .update(stockReservations)
      .set({ status: 'RELEASED', releasedAt: new Date() })
      .where(eq(stockReservations.id, classicResRow!.id));

    await page.reload();
    await page.locator(`[data-admin="stock-${productSlug}"]:visible`).click();
    await expect(page.locator('[data-admin="kpi-available"]')).toHaveText('220');

    await page.getByLabel('Ajustement manuel').check();
    await page.locator('[data-admin="stock-delta-input"]').fill('-220');
    await page.locator('[data-admin="stock-batch-label-input"]').fill('Clôture stock');
    await page.locator('[data-admin="stock-adjust-submit"]').click();

    // ModaleAdmin opens with initial focus on Annuler
    await expect(page.locator('[data-admin="modal"]')).toBeVisible();
    await expect(page.locator('[data-admin="modal-cancel"]')).toBeFocused();
    await expectTouchTargets(page, '[data-admin="modal"] button');

    // Cancel first -> stock stays 220
    await page.locator('[data-admin="modal-cancel"]').click();
    await expect(page.locator('[data-admin="modal"]')).toBeHidden();
    await expect(page.locator('[data-admin="kpi-available"]')).toHaveText('220');

    // Confirm passage to 0 -> Épuisé in admin and storefront
    await page.locator('[data-admin="stock-adjust-submit"]').click();
    await expect(page.locator('[data-admin="modal"]')).toBeVisible();
    await page.locator('[data-admin="modal-confirm"]').click();

    await expect(page.locator('[data-admin="stock-panel-badge"]')).toHaveText('Épuisé');
    await expect(page.locator('[data-admin="kpi-available"]')).toHaveText('0');

    await page.goto(`/produits/${productSlug}`);
    await expect(page.locator('main')).toContainText('Épuisé');
  });
});
