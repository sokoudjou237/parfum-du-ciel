import { createHash, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { eq, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/db/schema';
import { orders, users } from '../../src/db/schema';

const BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PASSWORD = 'motdepasse-solide-42';

const client = postgres(process.env.DATABASE_URL!, { max: 2 });
const db = drizzle(client, { schema });

function randomIp(): string {
  const octet = () => 1 + Math.floor(Math.random() * 253);
  return `10.${octet()}.${octet()}.${octet()}`;
}

async function seedOrder(params: {
  userId: string | null;
  email: string;
  status: 'PAID' | 'PREORDER_PAID';
}) {
  const id = randomUUID();
  const suffix = Array.from({ length: 10 }, () => BASE32[Math.floor(Math.random() * 32)]).join('');
  const orderNumber = `CMD-2026-${suffix}`;
  await db.insert(orders).values({
    id,
    orderNumber,
    userId: params.userId,
    guestEmail: params.email,
    status: params.status,
    orderType: params.status === 'PREORDER_PAID' ? 'PREORDER' : 'CLASSIC',
    consolidatedShipWindow: params.status === 'PREORDER_PAID' ? 'Octobre 2026' : null,
    paymentIntentId: `pi_e2e_${id}`,
    trackingTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
    shippingZoneCode: 'LOCAL_TOULOUSE',
    shippingCarrierMethod: 'LOCAL_PICKUP',
    subtotalCents: 4200,
    totalTtcCents: 4200,
    totalHtCents: 4200,
    vatMention: 'TVA non applicable, art. 293 B du CGI',
    receiptUrl: params.status === 'PAID' ? 'https://pay.stripe.com/receipts/e2e' : null,
    paidAt: new Date(),
    customerSnapshotJson: {
      email: params.email,
      firstName: 'Compte',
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
    shippingSnapshotJson: { label: 'Retrait Toulouse' } as never,
    pricingSnapshotJson: {} as never,
  });
  return orderNumber;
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

test.describe('Story 3.4 — Compte client', () => {
  const runTag = `e2e34${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

  test.afterAll(async () => {
    await db.delete(users).where(like(users.email, `${runTag}-%@exemple.fr`));
  });

  test.beforeEach(async ({ page }) => {
    await page.context().setExtraHTTPHeaders({ 'x-real-ip': randomIp() });
  });

  test('redirects /compte to /connexion without a session', async ({ page }) => {
    await page.goto('/compte');
    await expect(page).toHaveURL(/\/connexion$/);
    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('signup, isolated history, sign-out, generic login failure and sign-in', async ({ page }, testInfo) => {
    const email = `${runTag}-${testInfo.project.name}@exemple.fr`;

    await page.goto('/connexion');
    await expect(page.getByLabel('Adresse email')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page, 'main button, main input');

    await page.getByRole('button', { name: 'Créer un compte' }).first().click();
    await page.getByLabel('Prénom').fill('Compte');
    await page.getByLabel('Adresse email').fill(email);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Créer mon compte' }).click();

    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.getByRole('heading', { name: 'Mes commandes' })).toBeVisible();
    await expect(page.locator('[data-account="empty"]')).toBeVisible();

    const [row] = await db.select().from(users).where(eq(users.email, email));
    expect(row!.role).toBe('CUSTOMER');

    const guestOrder = await seedOrder({ userId: null, email, status: 'PAID' });
    const classicOrder = await seedOrder({ userId: row!.id, email, status: 'PAID' });
    const preorder = await seedOrder({ userId: row!.id, email, status: 'PREORDER_PAID' });

    await page.reload();
    await expect(page.locator(`[data-order-number="${classicOrder}"]`)).toBeVisible();
    await expect(page.locator(`[data-order-number="${preorder}"]`)).toBeVisible();
    await expect(page.locator(`[data-order-number="${guestOrder}"]`)).toHaveCount(0);
    await expect(
      page.locator(`[data-order-number="${preorder}"] [data-order-kind="preorder"]`),
    ).toContainText('Précommande');
    await expect(page.locator(`[data-order-number="${preorder}"]`)).toContainText("En attente d'arrivage");
    await expect(page.locator(`[data-order-number="${classicOrder}"]`)).toContainText('Confirmée');
    await expect(
      page.locator(`[data-order-number="${classicOrder}"] a[href^="https://pay.stripe.com/"]`),
    ).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await expectTouchTargets(page, 'main button');

    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(page).toHaveURL(/\/connexion$/);
    await page.goto('/compte');
    await expect(page).toHaveURL(/\/connexion$/);

    await page.getByLabel('Adresse email').fill(email);
    await page.getByLabel('Mot de passe').fill('mauvais-mot-de-passe');
    await page.getByRole('button', { name: 'Me connecter' }).click();
    await expect(page.locator('[data-account="message"]')).toHaveText('Email ou mot de passe incorrect.');

    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: 'Me connecter' }).click();
    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.locator(`[data-order-number="${classicOrder}"]`)).toBeVisible();

    await page.goto('/connexion');
    await expect(page).toHaveURL(/\/compte$/);
  });

  test('forgot password answers identically for an unknown email and keeps layout intact', async ({ page }, testInfo) => {
    await page.goto('/connexion');
    await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
    await page
      .getByLabel('Adresse email')
      .fill(`${runTag}-${testInfo.project.name}-inconnu@exemple.fr`);
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Envoyer le lien' }).click();
    await expect(page.locator('[data-account="message"]')).toContainText(
      'Si un compte existe pour cette adresse',
    );
    await expectNoHorizontalOverflow(page);
  });

  test('reset page without a valid token stays calm', async ({ page }) => {
    await page.goto('/connexion/reinitialiser');
    await expect(page.getByText('invalide ou a expiré')).toBeVisible();
    await page.goto('/connexion/reinitialiser?token=forged-token');
    await page.getByLabel('Nouveau mot de passe').fill('nouveau-mot-de-passe');
    await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
    await expect(page.getByText('invalide ou a expiré')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('a forged ADMIN role at signup is ignored', async ({ page, baseURL }, testInfo) => {
    const email = `${runTag}-${testInfo.project.name}-admin@exemple.fr`;
    const response = await page.request.post('/api/auth/sign-up/email', {
      headers: { origin: baseURL! },
      data: { name: 'Pirate', email, password: PASSWORD, role: 'ADMIN' },
    });
    expect(response.status()).toBe(200);
    const [row] = await db.select().from(users).where(eq(users.email, email));
    expect(row!.role).toBe('CUSTOMER');
  });
});
