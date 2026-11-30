import { expect, test } from '@playwright/test';

test.describe('Story 1.4 — Panier temps réel, promotions et codes promo', () => {
  test('adds items from home and product detail, applies/removes PARFUM10, persists across reload, and clears cleanly without horizontal overflow', async ({
    page,
  }, testInfo) => {
    // Isolate rate_limits per Playwright project
    await page.setExtraHTTPHeaders({
      'x-real-ip': `198.51.100.${testInfo.project.name === 'desktop-1280' ? '10' : testInfo.project.name === 'mobile-375' ? '11' : '12'}`,
    });

    await page.goto('/boutique');

    // Counter badge is hidden at 0
    await expect(page.locator('[data-cart-badge]')).toHaveCount(0);

    // 1. Add +1 Agenda 2027 (PREORDER) from CarteProduit on home page
    const agendaCard = page.locator('[data-carte-produit="agenda-2027-essentiel"]');
    await agendaCard.getByRole('button', { name: /Précommander/i }).click();

    const dialog = page.getByRole('dialog', { name: 'Votre panier' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('[data-toast-viewport="true"] [role="status"]')).toHaveCount(0);
    await expect(dialog.locator('[data-cart-line="agenda-2027-essentiel"]')).toBeVisible();
    await expect(dialog.locator('[data-cart-preorder-notice="true"]')).toContainText(
      'Expédition estimée mi-décembre 2026',
    );
    await expect(dialog).toContainText('ne réserve pas le stock');

    // Close drawer and check badge + localStorage AD-2 purity
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    if (testInfo.project.name.startsWith('mobile')) {
      await expect(page.locator('[data-cart-badge="mobile"]')).toHaveText('1');
    } else {
      await expect(page.locator('[data-cart-badge="header"]')).toHaveText('1');
    }

    const storedRaw = await page.evaluate(() => window.localStorage.getItem('pdc_cart_v1'));
    expect(storedRaw).toBeTruthy();
    expect(storedRaw).not.toContain('price');
    expect(storedRaw).not.toContain('3200');

    // 2. Add quantity 2 of Calendrier Botanique (CLASSIC) from product page -> mixed preorder cart
    await page.goto('/produits/calendrier-2027-botanique');
    await page.getByRole('button', { name: 'Augmenter la quantité' }).click();
    await expect(page.locator('[data-quantity-value="true"]')).toHaveText('2');
    await page.getByRole('button', { name: 'Ajouter au panier' }).click();

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-cart-line="calendrier-2027-botanique"]')).toBeVisible();
    await expect(dialog.locator('[data-cart-line-qty="calendrier-2027-botanique"]')).toHaveText('2');
    await expect(dialog.locator('[data-cart-preorder-notice="true"]')).toContainText('consolidée');
    // Subtotal: 32,00 + 2 * 24,00 = 80,00 €
    await expect(dialog.locator('[data-cart-subtotal="true"]')).toContainText('80,00');

    // 3. Invalid promo code keeps typed input and shows inline #B91C1C error without altering subtotal
    const promoInput = dialog.locator('#cart-promo-code');
    await promoInput.fill('CODEINCONNU');
    await dialog.getByRole('button', { name: 'Appliquer' }).click();
    const promoError = dialog.locator('[data-cart-promo-error="true"]');
    await expect(promoError).toBeVisible();
    await expect(promoInput).toHaveValue('CODEINCONNU');
    await expect(dialog.locator('[data-cart-subtotal="true"]')).toContainText('80,00');

    // 4. Valid promo code PARFUM10 (-10 % => -8,00 €, total = 72,00 €)
    await promoInput.fill('parfum10');
    await dialog.getByRole('button', { name: 'Appliquer' }).click();
    await expect(dialog.locator('[data-cart-applied-promo="PARFUM10"]')).toBeVisible();
    await expect(dialog.locator('[data-cart-promo-discount="true"]')).toContainText('8,00');
    await expect(dialog.locator('[data-cart-total-ttc="true"]')).toContainText('72,00');
    await expect(dialog).toContainText('Total net à payer');
    await expect(dialog).toContainText('art. 293 B du CGI');

    // Verify no horizontal overflow while drawer is open across 320px/375px/1280px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // 5. Reload page -> server rehydrates items & PARFUM10 from pdc_cart_v1
    await page.reload();
    if (testInfo.project.name.startsWith('mobile')) {
      await expect(page.locator('[data-cart-badge="mobile"]')).toHaveText('3');
      await page
        .getByRole('navigation', { name: 'Navigation rapide mobile' })
        .getByRole('button', { name: /Panier, 3 articles/i })
        .click();
    } else {
      await expect(page.locator('[data-cart-badge="header"]')).toHaveText('3');
      await page
        .locator('header')
        .getByRole('button', { name: /Panier, 3 articles/i })
        .click();
    }

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-cart-applied-promo="PARFUM10"]')).toBeVisible();
    await expect(dialog.locator('[data-cart-total-ttc="true"]')).toContainText('72,00');

    // 6. Adjust line quantity via drawer +/- stepper, remove promo code, and clear all lines
    await dialog.getByRole('button', { name: /Augmenter la quantité de Calendrier 2027/i }).click();
    await expect(dialog.locator('[data-cart-line-qty="calendrier-2027-botanique"]')).toHaveText('3');
    await expect(dialog.locator('[data-cart-subtotal="true"]')).toContainText('104,00');

    await dialog.getByRole('button', { name: /Diminuer la quantité de Calendrier 2027/i }).click();
    await expect(dialog.locator('[data-cart-line-qty="calendrier-2027-botanique"]')).toHaveText('2');
    await expect(dialog.locator('[data-cart-subtotal="true"]')).toContainText('80,00');

    const removePromoBtn = dialog.getByRole('button', { name: 'Retirer le code promo PARFUM10' });
    const removePromoBox = await removePromoBtn.boundingBox();
    expect(removePromoBox?.width).toBeGreaterThanOrEqual(44);
    expect(removePromoBox?.height).toBeGreaterThanOrEqual(44);
    await removePromoBtn.click();
    await expect(dialog.locator('[data-cart-total-ttc="true"]')).toContainText('80,00');

    await dialog.getByRole('button', { name: /Supprimer Agenda 2027/i }).click();
    await expect(dialog.locator('[data-cart-line="agenda-2027-essentiel"]')).toHaveCount(0);

    await dialog.getByRole('button', { name: /Supprimer Calendrier 2027/i }).click();
    await expect(dialog.locator('[data-cart-empty-state="true"]')).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Découvrir la collection' })).toHaveAttribute(
      'href',
      '/collections/toutes',
    );
    await expect(page.locator('[data-cart-badge]')).toHaveCount(0);
  });
});
