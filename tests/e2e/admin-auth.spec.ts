import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { hashPassword } from 'better-auth/crypto';
import { inArray, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/db/schema';
import { accounts, products, users } from '../../src/db/schema';

const PASSWORD = 'motdepasse-admin-e2e-42';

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

test.describe('Story 4.1 — Authentification privée ADMIN & Tableau de bord KPI', () => {
  const runTag = `e2e41-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
  const createdProductIds: string[] = [];

  test.afterAll(async () => {
    if (createdProductIds.length > 0) {
      await db.delete(products).where(inArray(products.id, createdProductIds));
    }
    await db.delete(users).where(like(users.email, `${runTag}-%@exemple.fr`));
  });

  test.beforeEach(async ({ page }) => {
    await page.context().setExtraHTTPHeaders({ 'x-real-ip': randomIp() });
  });

  test('redirects unauthenticated /admin to /admin/connexion without public signup or bottom bar', async ({
    page,
  }) => {
    const presignUnauth = await page.request.post('/api/admin/uploads/presign', {
      data: { scope: 'products', contentType: 'image/jpeg', fileSizeBytes: 1024 },
    });
    expect(presignUnauth.status()).toBe(401);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/connexion$/);
    await expect(page.getByRole('heading', { name: 'Administration privée' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Créer un compte/i })).toHaveCount(0);
    await expect(page.locator('[data-mobile-bottom-bar="true"]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page, 'main button, main input');
  });

  test('blocks CUSTOMER login on /admin/connexion, blocks CUSTOMER session on /admin, and signs in ADMIN with KPI drill-down', async ({
    page,
  }, testInfo) => {
    const projectSlug = testInfo.project.name.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const adminEmail = `${runTag}-${projectSlug}-admin@exemple.fr`;
    const customerEmail = `${runTag}-${projectSlug}-customer@exemple.fr`;

    const passwordHash = await hashPassword(PASSWORD);
    const adminId = randomUUID();
    const customerId = randomUUID();
    const now = new Date();

    await db.insert(users).values([
      {
        id: adminId,
        name: 'Claire Admin',
        email: adminEmail,
        emailVerified: true,
        role: 'ADMIN',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: customerId,
        name: 'Cliente E2E',
        email: customerEmail,
        emailVerified: true,
        role: 'CUSTOMER',
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(accounts).values([
      {
        id: randomUUID(),
        accountId: adminId,
        providerId: 'credential',
        userId: adminId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: randomUUID(),
        accountId: customerId,
        providerId: 'credential',
        userId: customerId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const lowStockProductId = randomUUID();
    createdProductIds.push(lowStockProductId);
    await db.insert(products).values({
      id: lowStockProductId,
      slug: `${runTag}-${projectSlug}-lowstock`,
      sku: `${runTag.slice(0, 8)}-${projectSlug}`.toUpperCase(),
      title: `Agenda Seuil Bas ${projectSlug}`,
      description: 'Produit test seuil bas',
      priceCents: 3200,
      weightGrams: 300,
      shippingFormat: 'STANDARD',
      saleMode: 'CLASSIC',
      stockQuantity: 1,
      preorderQuota: 0,
      preorderSoldCount: 0,
      lowStockThreshold: 3,
      isActive: true,
    });

    // 1. CUSTOMER cannot sign in on /admin/connexion -> identical neutral message
    await page.goto('/admin/connexion');
    await page.getByLabel('Adresse email').fill(customerEmail);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: /Se connecter/i }).click();
    await expect(page.locator('[data-admin="signin-message"]')).toHaveText('Identifiants incorrects.');
    await expect(page.getByLabel('Adresse email')).toHaveValue(customerEmail);

    // 2. CUSTOMER authenticated via storefront /connexion is rejected from /admin and /api/admin/dashboard
    await page.goto('/connexion');
    await page.getByLabel('Adresse email').fill(customerEmail);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: 'Me connecter' }).click();
    await expect(page).toHaveURL(/\/compte$/);

    const apiForbidden = await page.request.get('/api/admin/dashboard');
    expect(apiForbidden.status()).toBe(403);

    const presignForbidden = await page.request.post('/api/admin/uploads/presign', {
      data: { scope: 'products', contentType: 'image/jpeg', fileSizeBytes: 1024 },
    });
    expect(presignForbidden.status()).toBe(403);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/connexion$/);

    // 3. ADMIN signs in cleanly -> lands on /admin dashboard
    await page.getByLabel('Adresse email').fill(adminEmail);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: /Se connecter/i }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
    await expect(page.locator('[data-mobile-bottom-bar="true"]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    // KPI cards visible and low-stock alert highlighted
    await expect(page.locator('[data-admin-kpi="orders-today"]')).toBeVisible();
    await expect(page.locator('[data-admin-kpi="pending-preorders"]')).toBeVisible();
    await expect(page.locator('[data-admin-kpi="active-reservations"]')).toBeVisible();
    const lowStockCard = page.locator('[data-admin-kpi="low-stock"]');
    await expect(lowStockCard).toBeVisible();
    await expect(lowStockCard).toHaveClass(/bg-\[#FAF3E1\]/);
    await expect(page.getByText(`Agenda Seuil Bas ${projectSlug}`)).toBeVisible();

    // Sidebar visible on desktop or via Sheet trigger on mobile
    const isDesktop = (page.viewportSize()?.width ?? 0) >= 1024;
    if (isDesktop) {
      await expect(page.locator('[data-admin="sidebar"]')).toBeVisible();
      await expectTouchTargets(page, '[data-admin="sidebar"] a, [data-admin="sidebar"] button');
    } else {
      const trigger = page.locator('[data-admin="mobile-menu-trigger"]');
      await expect(trigger).toBeVisible();
      await trigger.click();
      await expect(page.locator('[data-slot="sheet-content"] [data-admin-nav="produits"]')).toBeVisible();
      await expectTouchTargets(page, '[data-slot="sheet-content"] a, [data-slot="sheet-content"] button');
      await page.keyboard.press('Escape');
    }

    // KPI click filters target screen
    await page.locator('[data-admin-kpi="pending-preorders"]').click();
    await expect(page).toHaveURL(/\/admin\/commandes\?filtre=precommandes$/);
    await expect(page.locator('[data-admin="active-filter"]')).toContainText('precommandes');

    // Navigate back to dashboard and sign out cleanly
    await page.goto('/admin');
    if (isDesktop) {
      await page.locator('[data-admin="sidebar"] [data-admin="signout"]').click();
    } else {
      await page.locator('[data-admin="mobile-menu-trigger"]').click();
      await page.locator('[data-slot="sheet-content"] [data-admin="signout"]').click();
    }
    await expect(page).toHaveURL(/\/admin\/connexion$/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/connexion$/);
  });
});
