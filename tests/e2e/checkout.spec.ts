import { expect, test } from '@playwright/test';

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
