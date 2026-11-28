import { createHash, createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/db/schema';
import { checkoutIntents, products, stockReservations } from '../../src/db/schema';

test.describe('Story 2.1 — Calcul multi-zones de livraison & tunnel checkout (Étapes 1 & 2)', () => {
  test('redirects empty cart to /collections/toutes with calm toast and no empty tunnel', async ({
    page,
  }) => {
    await page.goto('/commande');
    await expect(page).toHaveURL(/\/collections\/toutes$/);
    await expect(page.locator('[data-toast-viewport="true"]')).toContainText(
      'Votre panier est vide',
    );
    await expect(page.locator('[data-checkout-step]')).toHaveCount(0);
  });

  test('navigates from cart drawer to /commande (960px, no mobile bottom bar), validates DROM 974 & Retrait Toulouse, preserves customs notice into step 3 without horizontal overflow', async ({
    page,
  }, testInfo) => {
    await page.setExtraHTTPHeaders({
      'x-real-ip': `198.51.100.${testInfo.project.name === 'desktop-1280' ? '40' : testInfo.project.name === 'mobile-375' ? '41' : '42'}`,
    });

    // 1. Add item from home page into cart drawer and navigate to /commande
    await page.goto('/');
    const agendaCard = page.locator('[data-carte-produit="agenda-2027-essentiel"]');
    await agendaCard.getByRole('button', { name: /Précommander/i }).click();

    const dialog = page.getByRole('dialog', { name: 'Votre panier' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('link', { name: 'Passer la commande' }).click();

    await expect(page).toHaveURL(/\/commande$/);
    await expect(page.locator('[data-checkout-shell="true"]')).toBeVisible();
    await expect(page.locator('[data-mobile-bottom-bar="true"]')).toHaveCount(0);

    const scrollPaddingTop = await page.evaluate(
      () => window.getComputedStyle(document.documentElement).scrollPaddingTop,
    );
    expect(scrollPaddingTop).toBe('64px');

    const mainMaxWidth = await page.evaluate(() => {
      const main = document.querySelector('[data-checkout-main="true"]');
      return main ? window.getComputedStyle(main).maxWidth : null;
    });
    expect(mainMaxWidth).toBe('960px');

    // Step 1: check aria-current="step" and test invalid postal code preserves input
    await expect(page.locator('[aria-current="step"]')).toContainText('1. Coordonnées');
    await page.locator('#checkout-email').fill('claire@parfumduciel.fr');
    await page.locator('#checkout-first-name').fill('Claire');
    await page.locator('#checkout-last-name').fill('Dupont');
    await page.locator('#checkout-address-line1').fill('18 rue de Bourbon');
    await page.locator('#checkout-postal-code').fill('974');
    await page.locator('#checkout-city').fill('Saint-Denis');
    await page.getByRole('button', { name: /Continuer vers la livraison/i }).click();

    await expect(page.locator('#checkout-postal-code')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(page.locator('#checkout-postal-code')).toHaveValue('974');
    await expect(page.locator('#checkout-email')).toHaveValue(
      'claire@parfumduciel.fr',
    );

    // Fix DROM postal code (97400) and advance to Step 2
    await page.locator('#checkout-postal-code').fill('97400');
    await page.getByRole('button', { name: /Continuer vers la livraison/i }).click();

    const step2Heading = page.locator('#checkout-step-2-heading');
    await expect(step2Heading).toBeVisible();
    await expect(step2Heading).toBeFocused();
    await expect(page.locator('[aria-current="step"]')).toContainText('2. Livraison');

    // DROM customs notice and shipping total (32,00 + 12,90 = 44,90 €)
    await expect(page.locator('[data-customs-notice="true"]')).toContainText(
      'octroi de mer',
    );

    if (testInfo.project.name.startsWith('mobile')) {
      await expect(
        page.locator('[data-checkout-summary-mobile-total="true"]'),
      ).toContainText('44,90');
    } else {
      await expect(
        page.locator('[data-checkout-total-ttc="true"]'),
      ).toContainText('44,90');
    }

    // Check RadioGroup target height >= 44px
    const dromRadio = page.locator('[data-shipping-option="DROM_971_976"]');
    const dromBox = await dromRadio.boundingBox();
    expect(dromBox?.height).toBeGreaterThanOrEqual(44);

    // Switch to Retrait à l'atelier — Toulouse (0,00 €, district only, carrier address hidden)
    const toulouseRadio = page.locator('[data-shipping-option="LOCAL_TOULOUSE"]');
    await toulouseRadio.click();
    await expect(page.locator('[data-toulouse-pickup-details="true"]')).toContainText(
      'Saint-Cyprien',
    );
    await expect(page.locator('[data-carrier-address-summary]')).toHaveCount(0);

    if (testInfo.project.name.startsWith('mobile')) {
      await expect(
        page.locator('[data-checkout-summary-mobile-total="true"]'),
      ).toContainText('32,00');
    } else {
      await expect(
        page.locator('[data-checkout-total-ttc="true"]'),
      ).toContainText('32,00');
    }

    // Switch back to DROM and proceed to Step 3
    await dromRadio.click();
    await expect(page.locator('[data-customs-notice="true"]')).toBeVisible();
    await page
      .getByRole('button', { name: /Continuer vers le récapitulatif/i })
      .click();

    const step3Heading = page.locator('#checkout-step-3-heading');
    await expect(step3Heading).toBeVisible();
    await expect(step3Heading).toBeFocused();
    await expect(page.locator('[aria-current="step"]')).toContainText(
      '3. Récapitulatif',
    );
    await expect(page.locator('[data-customs-notice="true"]')).toContainText(
      'octroi de mer',
    );

    // Verify zero horizontal overflow across 320px / 375px / 1280px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });

  test('applies FR_METRO franco (>= 60,00 €) and INTL_MAURICE_MADAGASCAR SURCHARGE_INCLUDED (4,50 €) into Step 3', async ({
    page,
  }, testInfo) => {
    await page.setExtraHTTPHeaders({
      'x-real-ip': `198.51.100.${testInfo.project.name === 'desktop-1280' ? '50' : testInfo.project.name === 'mobile-375' ? '51' : '52'}`,
    });

    // Add 2 x Agenda 2027 (64,00 € >= 60,00 € franco)
    await page.goto('/produits/agenda-2027-essentiel');
    await page.getByRole('button', { name: 'Augmenter la quantité' }).click();
    await page.getByRole('button', { name: /Précommander/i }).click();

    const dialog = page.getByRole('dialog', { name: 'Votre panier' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('link', { name: 'Passer la commande' }).click();

    await expect(page).toHaveURL(/\/commande$/);

    // Step 1: France métropolitaine (75001) -> FR_METRO franco (0,00 € (Franco))
    await page.locator('#checkout-email').fill('claire@parfumduciel.fr');
    await page.locator('#checkout-first-name').fill('Claire');
    await page.locator('#checkout-last-name').fill('Dupont');
    await page.locator('#checkout-country').selectOption('FR');
    await page.locator('#checkout-address-line1').fill('10 rue de Rivoli');
    await page.locator('#checkout-postal-code').fill('75001');
    await page.locator('#checkout-city').fill('Paris');
    await page.getByRole('button', { name: /Continuer vers la livraison/i }).click();

    await expect(page.locator('#checkout-step-2-heading')).toBeVisible();
    await expect(
      page.locator('[data-shipping-option="FR_METRO"]').first(),
    ).toContainText('Franco de port');

    // Return to Step 1 and switch to Île Maurice (MU) -> SURCHARGE_INCLUDED (4,50 €)
    await page.getByRole('button', { name: /Modifier les coordonnées/i }).click();
    await page.locator('#checkout-country').selectOption('MU');
    await page.locator('#checkout-postal-code').fill('11201');
    await page.locator('#checkout-city').fill('Port-Louis');
    await page.getByRole('button', { name: /Continuer vers la livraison/i }).click();

    await expect(page.locator('#checkout-step-2-heading')).toBeVisible();
    await expect(
      page.locator('[data-shipping-option="INTL_MAURICE_MADAGASCAR"]'),
    ).toContainText('4,50');
    await expect(page.locator('[data-customs-notice="true"]')).toContainText(
      '4,50',
    );

    await page
      .getByRole('button', { name: /Continuer vers le récapitulatif/i })
      .click();
    await expect(page.locator('#checkout-step-3-heading')).toBeVisible();
    await expect(page.locator('[data-customs-notice="true"]')).toContainText(
      '4,50',
    );

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});

test.describe('Story 2.2 — Vitrine temps réel Temporairement indisponible & Épuisé', () => {
  test('renders Temporairement indisponible and aria-disabled CTA without opacity-50 when stock is actively reserved, vs Épuisé at 0 capacity', async ({
    page,
  }, testInfo) => {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required for E2E storefront availability test');
    }

    const pgClient = postgres(databaseUrl, { max: 1 });
    const db = drizzle(pgClient, { schema });
    const uniqueSuffix = `${testInfo.project.name}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const tempProductId = randomUUID();
    const soldOutProductId = randomUUID();
    const intentId = randomUUID();
    const tempSlug = `e2e-temp-unavail-${uniqueSuffix}`;
    const soldOutSlug = `e2e-sold-out-${uniqueSuffix}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60_000);

    try {
      await db.insert(products).values([
        {
          id: tempProductId,
          slug: tempSlug,
          sku: `E2E-TEMP-${uniqueSuffix}`,
          title: `Création Réservée ${uniqueSuffix}`,
          description: 'Produit test temporairement indisponible.',
          priceCents: 2800,
          weightGrams: 300,
          shippingFormat: 'STANDARD',
          saleMode: 'CLASSIC',
          stockQuantity: 1,
          preorderQuota: 0,
          preorderSoldCount: 0,
          isActive: true,
        },
        {
          id: soldOutProductId,
          slug: soldOutSlug,
          sku: `E2E-OUT-${uniqueSuffix}`,
          title: `Création Épuisée ${uniqueSuffix}`,
          description: 'Produit test épuisé.',
          priceCents: 2800,
          weightGrams: 300,
          shippingFormat: 'STANDARD',
          saleMode: 'CLASSIC',
          stockQuantity: 0,
          preorderQuota: 0,
          preorderSoldCount: 0,
          isActive: true,
        },
      ]);

      await db.insert(checkoutIntents).values({
        id: intentId,
        checkoutSessionTokenHash: `e2e-session-${uniqueSuffix}`,
        recoveryTokenHash: `e2e-recovery-${uniqueSuffix}`,
        guestEmail: 'e2e@exemple.fr',
        customerKeyHash: `e2e-cust-${uniqueSuffix}`,
        status: 'INITIATED',
        orderType: 'CLASSIC',
        cgvAcceptedAt: now,
        shippingZoneCode: 'LOCAL_TOULOUSE',
        shippingCarrierMethod: 'LOCAL_PICKUP',
        subtotalCents: 2800,
        totalTtcCents: 2800,
        totalHtCents: 2800,
        vatMention: 'TVA non applicable, art. 293 B du CGI',
        itemsSnapshotJson: [],
        customerSnapshotJson: {
          email: 'e2e@exemple.fr',
          firstName: 'Test',
          lastName: 'E2E',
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
          totalWeightGrams: 300,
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
          subtotalCents: 2800,
          autoDiscountCents: 0,
          promoDiscountCents: 0,
          totalDiscountCents: 0,
          shippingCents: 0,
          customsSurchargeCents: 0,
          shippingTotalCents: 0,
          totalTtcCents: 2800,
          totalHtCents: 2800,
          vatCents: 0,
          vatEnabled: false,
          vatRateBps: 0,
          vatMention: 'TVA non applicable, art. 293 B du CGI',
          currency: 'eur',
          appliedAutoCampaigns: [],
          appliedPromo: null,
        },
        expiresAt,
      });

      await db.insert(stockReservations).values({
        checkoutIntentId: intentId,
        productId: tempProductId,
        checkoutSessionTokenHash: `e2e-session-${uniqueSuffix}`,
        reservedPool: 'CLASSIC',
        quantity: 1,
        status: 'RESERVED',
        expiresAt,
      });

      // 1. Vitrine collection search for temp reserved product
      await page.goto(`/collections/toutes?q=${encodeURIComponent(uniqueSuffix)}`);
      const tempCard = page.locator(`[data-carte-produit="${tempSlug}"]`);
      await expect(tempCard).toBeVisible();
      await expect(
        tempCard.locator('[data-badge-etat="TEMPORARILY_UNAVAILABLE"]'),
      ).toHaveText('Temporairement indisponible');
      const cardCta = tempCard.getByRole('button', { name: /Indisponible/i });
      await expect(cardCta).toHaveAttribute('aria-disabled', 'true');
      const cardCtaClass = await cardCta.getAttribute('class');
      expect(cardCtaClass ?? '').not.toContain('opacity-50');
      expect(
        await cardCta.evaluate((el) => window.getComputedStyle(el).opacity),
      ).toBe('1');

      const soldCard = page.locator(`[data-carte-produit="${soldOutSlug}"]`);
      await expect(soldCard.locator('[data-badge-etat="SOLD_OUT"]')).toHaveText(
        'Épuisé',
      );

      // 2. Product detail page for Temporairement indisponible
      await page.goto(`/produits/${tempSlug}`);
      const detail = page.locator(`[data-galerie-fiche-produit="${tempSlug}"]`);
      await expect(
        detail.locator('[data-badge-etat="TEMPORARILY_UNAVAILABLE"]'),
      ).toHaveText('Temporairement indisponible');
      const detailCta = detail.getByRole('button', { name: /Indisponible/i });
      await expect(detailCta).toHaveAttribute('aria-disabled', 'true');
      expect(
        await detailCta.evaluate((el) => window.getComputedStyle(el).opacity),
      ).toBe('1');

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    } finally {
      await db
        .delete(checkoutIntents)
        .where(eq(checkoutIntents.id, intentId))
        .catch(() => {});
      await db
        .delete(products)
        .where(inArray(products.id, [tempProductId, soldOutProductId]))
        .catch(() => {});
      await pgClient.end().catch(() => {});
    }
  });
});

test.describe('Story 2.3 — Paiement CB EUR, garde CGV, 409 PRICE_CHANGED, TTL & release-draft', () => {
  test('enforces CGV guard (>=44x44, focus, assertive alert, no initiate-payment), preorder immediate-debit, TTL banner, 409 PRICE_CHANGED, and release-draft on Step 3 -> Step 2 without overflow', async ({
    page,
  }, testInfo) => {
    await page.setExtraHTTPHeaders({
      'x-real-ip': `198.51.100.${testInfo.project.name === 'desktop-1280' ? '60' : testInfo.project.name === 'mobile-375' ? '61' : '62'}`,
    });

    await page.goto('/produits/agenda-2027-essentiel');
    await page.getByRole('button', { name: /Précommander/i }).click();
    const dialog = page.getByRole('dialog', { name: 'Votre panier' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('link', { name: 'Passer la commande' }).click();
    await expect(page).toHaveURL(/\/commande$/);

    // Step 1 -> Step 2 -> Step 3
    await page.locator('#checkout-email').fill('claire@parfumduciel.fr');
    await page.locator('#checkout-first-name').fill('Claire');
    await page.locator('#checkout-last-name').fill('Dupont');
    await page.locator('#checkout-address-line1').fill('18 rue de Bourbon');
    await page.locator('#checkout-postal-code').fill('97400');
    await page.locator('#checkout-city').fill('Saint-Denis');
    await page.getByRole('button', { name: /Continuer vers la livraison/i }).click();

    await expect(page.locator('#checkout-step-2-heading')).toBeVisible();
    await page
      .getByRole('button', { name: /Continuer vers le récapitulatif/i })
      .click();
    await expect(page.locator('#checkout-step-3-heading')).toBeVisible();

    // Above CGV: preorder immediate-debit, fiscal mention, customs notice
    await expect(
      page.locator('[data-preorder-immediate-debit="true"]'),
    ).toContainText('Débit immédiat');
    await expect(
      page.locator('[data-checkout-fiscal-recap="true"]'),
    ).toContainText('art. 293 B du CGI');
    await expect(page.locator('[data-customs-notice="true"]')).toContainText(
      'octroi de mer',
    );

    const cgvCheckbox = page.locator('[data-cgv-checkbox="true"]');
    await expect(cgvCheckbox).not.toBeChecked();
    const cgvLabelBox = await page
      .locator('label[for="checkout-cgv-checkbox"]')
      .first()
      .boundingBox();
    expect(cgvLabelBox?.height).toBeGreaterThanOrEqual(44);
    expect(cgvLabelBox?.width).toBeGreaterThanOrEqual(44);

    const cgvLink = page.locator('[data-cgv-link="true"]');
    await expect(cgvLink).toHaveAttribute('href', '/cgv');
    await expect(cgvLink).toHaveAttribute('target', '_blank');
    await expect(cgvLink).toContainText('(nouvel onglet)');

    const payCta = page.locator('[data-pay-cta="true"]');
    await expect(payCta).toContainText('Payer');
    await expect(payCta).toContainText('commande avec obligation de paiement');
    const payCtaClass = (await payCta.getAttribute('class')) ?? '';
    expect(payCtaClass).not.toContain('opacity-50');

    // Track requests to /api/checkout/initiate-payment
    let initiateCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/checkout/initiate-payment')) {
        initiateCount += 1;
      }
    });

    // Click Pay without checking CGV -> 0 request, focus CGV, #B91C1C assertive alert
    await payCta.click();
    expect(initiateCount).toBe(0);
    await expect(cgvCheckbox).toBeFocused();
    const cgvError = page.locator('[data-cgv-error="true"]');
    await expect(cgvError).toHaveAttribute('aria-live', 'assertive');
    await expect(cgvError).toContainText(
      'Veuillez accepter les CGV pour continuer',
    );

    // Check CGV -> test 409 PRICE_CHANGED once, then nominal initiation + TTL + release-draft on return to Step 2
    await cgvCheckbox.check();

    let callIndex = 0;
    await page.route('**/api/checkout/initiate-payment', async (route) => {
      callIndex += 1;
      if (callIndex === 1) {
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          headers: { 'Cache-Control': 'no-store' },
          body: JSON.stringify({
            ok: false,
            code: 'CONFLICT',
            reason: 'PRICE_CHANGED',
            message:
              'Le montant de votre commande a évolué depuis votre dernier calcul.',
            details: {
              expectedTotalTtcCents: 4490,
              serverTotalTtcCents: 4490,
            },
          }),
        });
        return;
      }

      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Cache-Control': 'no-store' },
        body: JSON.stringify({
          ok: true,
          data: {
            checkoutIntentId: 'e2e-intent-23',
            paymentIntentId: 'pi_e2e_23',
            clientSecret: 'pi_e2e_23_secret',
            amountCents: 4490,
            currency: 'eur',
            orderType: 'PREORDER',
            consolidatedShipWindow: 'Expédition estimée mi-décembre 2026',
            reservationTtlMinutes: 10,
            expiresAt,
          },
        }),
      });
    });

    await page.route('**/api/checkout/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Cache-Control': 'no-store' },
        body: JSON.stringify({
          ok: true,
          data: {
            checkoutIntentId: 'e2e-intent-23',
            status: 'PAYMENT_CREATED',
            isConfirmed: false,
            isTerminalFailure: false,
            totalTtcCents: 4490,
            currency: 'eur',
            orderType: 'PREORDER',
            consolidatedShipWindow: null,
            expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
            confirmedAt: null,
          },
        }),
      });
    });

    // 1st click -> 409 PRICE_CHANGED calm alert
    await payCta.click();
    await expect(page.locator('[data-payment-error="true"]')).toContainText(
      'montant de votre commande a évolué',
    );

    // 2nd click -> nominal 200 -> TTL banner visible with HH:MM tabular-nums
    await payCta.click();
    const ttlBanner = page.locator('[data-ttl-banner="true"]');
    await expect(ttlBanner).toBeVisible();
    await expect(ttlBanner).toContainText('Vos articles sont réservés jusqu’à');
    await expect(page.locator('[data-ttl-time="true"]')).toHaveText(/^\d{2}:\d{2}$/);

    // Verify zero horizontal overflow across 320px / 375px / 1280px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Return Step 3 -> Step 2 calls POST /api/checkout/release-draft
    const releasePromise = page.waitForRequest(
      (req) =>
        req.url().includes('/api/checkout/release-draft') &&
        req.method() === 'POST',
    );
    await page.getByRole('button', { name: /Retour à la livraison/i }).click();
    const releaseReq = await releasePromise;
    expect(releaseReq.method()).toBe('POST');
    await expect(page.locator('#checkout-step-2-heading')).toBeVisible();
  });

  test('verifies server /api/checkout/status 401 without cookie, 409 PRICE_CHANGED on real initiate-payment, and real release-draft cleanup', async ({
    request,
  }) => {
    // 1. /api/checkout/status rejects unauthenticated ?payment_intent= with 401
    const unauthStatus = await request.get(
      '/api/checkout/status?payment_intent=pi_forged_123',
    );
    expect(unauthStatus.status()).toBe(401);
    expect(unauthStatus.headers()['cache-control']).toBe('no-store');

    // 2. Real /api/checkout/initiate-payment rejects 409 PRICE_CHANGED when expectedTotalTtcCents mismatches
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required');
    }
    const pgClient = postgres(databaseUrl, { max: 1 });
    const db = drizzle(pgClient, { schema });

    try {
      const [agenda] = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.slug, 'agenda-2027-essentiel'))
        .limit(1);
      expect(agenda?.id).toBeTruthy();

      const priceChangedRes = await request.post('/api/checkout/initiate-payment', {
        headers: { 'x-real-ip': '198.51.100.77' },
        data: {
          items: [{ productId: agenda!.id, quantity: 1 }],
          promoCode: null,
          expectedTotalTtcCents: 123,
          cgvAccepted: true,
          customer: {
            email: 'e2e23@parfumduciel.fr',
            firstName: 'Claire',
            lastName: 'Dupont',
            addressLine1: '10 rue de Metz',
            postalCode: '31000',
            city: 'Toulouse',
            countryCode: 'FR',
            billingSameAsShipping: true,
          },
          shipping: {
            selectedZoneCode: 'LOCAL_TOULOUSE',
            selectedCarrierMethod: 'LOCAL_PICKUP',
            relayPointName: null,
          },
        },
      });
      expect(priceChangedRes.status()).toBe(409);
      const priceChangedBody = await priceChangedRes.json();
      expect(priceChangedBody.reason).toBe('PRICE_CHANGED');

      // 3. Real /api/checkout/release-draft clears seeded checkout_intent + cookie
      const sessionToken = `e2e-session-23-${randomUUID()}`;
      const sessionHash = createHash('sha256')
        .update(sessionToken, 'utf8')
        .digest('hex');
      const intentId = randomUUID();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 10 * 60_000);

      await db.insert(checkoutIntents).values({
        id: intentId,
        checkoutSessionTokenHash: sessionHash,
        recoveryTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
        guestEmail: 'e2e23@parfumduciel.fr',
        customerKeyHash: `e2e-${intentId}`,
        status: 'INITIATED',
        orderType: 'PREORDER',
        cgvAcceptedAt: now,
        shippingZoneCode: 'LOCAL_TOULOUSE',
        shippingCarrierMethod: 'LOCAL_PICKUP',
        subtotalCents: 3200,
        totalTtcCents: 3200,
        totalHtCents: 3200,
        vatMention: 'TVA non applicable, art. 293 B du CGI',
        itemsSnapshotJson: [],
        customerSnapshotJson: {
          email: 'e2e23@parfumduciel.fr',
          firstName: 'Claire',
          lastName: 'Dupont',
          phone: null,
          addressLine1: '10 rue de Metz',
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
          totalWeightGrams: 420,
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
          subtotalCents: 3200,
          autoDiscountCents: 0,
          promoDiscountCents: 0,
          totalDiscountCents: 0,
          shippingCents: 0,
          customsSurchargeCents: 0,
          shippingTotalCents: 0,
          totalTtcCents: 3200,
          totalHtCents: 3200,
          vatCents: 0,
          vatEnabled: false,
          vatRateBps: 0,
          vatMention: 'TVA non applicable, art. 293 B du CGI',
          currency: 'eur',
          appliedAutoCampaigns: [],
          appliedPromo: null,
        },
        expiresAt,
      });

      const hmacSecret =
        process.env.CHECKOUT_HMAC_SECRET?.trim() ||
        process.env.BETTER_AUTH_SECRET?.trim() ||
        'pdc-dev-checkout-hmac-secret-not-for-production';
      const encoded = Buffer.from(
        JSON.stringify({
          sessionToken,
          checkoutIntentId: intentId,
          issuedAt: now.getTime(),
        }),
        'utf8',
      ).toString('base64url');
      const sig = createHmac('sha256', hmacSecret)
        .update(encoded, 'utf8')
        .digest('hex');

      const cookieHeader = `checkout_session=${encoded}.${sig}`;
      const statusRes = await request.get('/api/checkout/status', {
        headers: { cookie: cookieHeader },
      });
      expect(statusRes.status()).toBe(200);
      const statusJson = await statusRes.json();
      expect(statusJson.data.checkoutIntentId).toBe(intentId);
      expect(statusJson.data.status).toBe('INITIATED');

      const releaseRes = await request.post('/api/checkout/release-draft', {
        headers: { cookie: cookieHeader },
      });
      expect(releaseRes.status()).toBe(200);
      expect(releaseRes.headers()['set-cookie']).toContain('Max-Age=0');
      const releaseJson = await releaseRes.json();
      expect(releaseJson.data.releasedIntentsCount).toBe(1);

      await db.delete(checkoutIntents).where(eq(checkoutIntents.id, intentId));
    } finally {
      await pgClient.end().catch(() => {});
    }
  });
});
