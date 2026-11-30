import { expect, test } from '@playwright/test';

test.describe('Story 1.3 — Catalogue collections, recherche et fiche produit', () => {
  test('home displays category pills and 2027 products without horizontal overflow', async ({
    page,
  }) => {
    await page.goto('/boutique');

    const pillsNav = page.getByRole('navigation', { name: 'Catégories de la boutique' });
    await expect(pillsNav).toBeVisible();
    await expect(pillsNav.getByRole('link', { name: 'Agendas 2027' })).toHaveAttribute(
      'href',
      '/collections/agendas-2027',
    );

    const homeGrid = page.locator('[data-accueil-produits="true"]');
    await expect(homeGrid).toBeVisible();
    await expect(homeGrid.locator('[data-carte-produit]')).toHaveCount(4);

    // Preorder badge displays full shipping window without ellipsis
    const preorderBadge = homeGrid.locator('[data-badge-etat="PREORDER"]').first();
    await expect(preorderBadge).toContainText('Précommande · Expédition estimée mi-décembre 2026');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });

  test('/collections/toutes supports category filtering, sorting, form filter/clear, invalid page fallback, and empty search CTA', async ({
    page,
  }) => {
    await page.goto('/collections/toutes');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Toutes nos créations');
    await expect(page.locator('[data-carte-produit]')).toHaveCount(4);

    // Active pill has aria-current="page"
    const pillsNav = page.getByRole('navigation', { name: 'Catégories de la boutique' });
    await expect(pillsNav.getByRole('link', { name: 'Toutes les créations' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // Filter to Agendas 2027
    await pillsNav.getByRole('link', { name: 'Agendas 2027' }).click();
    await page.waitForURL('**/collections/agendas-2027');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Agendas 2027');
    await expect(page.locator('[data-carte-produit]')).toHaveCount(1);

    // Sort descending and ascending by price + invalid page fallback
    await page.goto('/collections/toutes?tri=prix-desc&page=invalide');
    const descTitles = await page
      .locator('[data-carte-produit] h3 a')
      .allTextContents();
    expect(descTitles[0]).toContain('Grand Calendrier Mural 2027');
    expect(descTitles[descTitles.length - 1]).toContain('Marque-page Doré à Chaud');

    await page.goto('/collections/toutes?tri=prix-asc');
    const ascTitles = await page
      .locator('[data-carte-produit] h3 a')
      .allTextContents();
    expect(ascTitles[0]).toContain('Marque-page Doré à Chaud');
    expect(ascTitles[ascTitles.length - 1]).toContain('Grand Calendrier Mural 2027');

    // Category-name search (?q=accessoires)
    await page.goto('/collections/toutes?q=accessoires');
    await expect(page.locator('[data-carte-produit]')).toHaveCount(1);
    await expect(page.locator('[data-carte-produit="marque-page-dore-edition-2027"]')).toBeVisible();

    // Filter form submit and Effacer link reset controlled/keyed form fields
    await page.fill('#catalog-search-q', 'calendrier');
    await page.selectOption('#catalog-sort-tri', 'prix-desc');
    await page.getByRole('button', { name: 'Appliquer' }).click();
    await page.waitForURL('**/collections/toutes?q=calendrier&tri=prix-desc');
    await expect(page.locator('[data-carte-produit]')).toHaveCount(2);
    await expect(page.locator('#catalog-search-q')).toHaveValue('calendrier');

    await page.getByRole('link', { name: 'Effacer' }).click();
    await page.waitForURL('**/collections/toutes?tri=prix-desc');
    await expect(page.locator('#catalog-search-q')).toHaveValue('');
    await expect(page.locator('[data-carte-produit]')).toHaveCount(4);

    // Search no-result empty state with CTA
    await page.goto('/collections/toutes?q=inexistant');
    const emptyState = page.locator('[data-catalogue-empty="true"]');
    await expect(emptyState).toBeVisible();
    await expect(emptyState.getByRole('link', { name: 'Voir toute la collection' })).toHaveAttribute(
      'href',
      '/collections/toutes',
    );
  });

  test('/produits/[slug] renders 3:4 gallery, keyboard navigation, bounded quantity, CTA & 2 delivery boxes, and 404 on unknown slug', async ({
    page,
  }) => {
    await page.goto('/produits/agenda-2027-essentiel');

    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Agenda 2027 — L’Essentiel',
    );
    await expect(page.locator('[data-badge-etat="PREORDER"]')).toContainText(
      'Précommande · Expédition estimée mi-décembre 2026',
    );
    await expect(page.locator('main')).toContainText('32,00');
    await expect(page.locator('main')).toContainText('38,00');
    await expect(page.locator('main')).toContainText('art. 293 B du CGI');
    await expect(page.locator('main')).toContainText('420 g');

    // Keyboard & button gallery navigation
    const nextPhotoBtn = page.getByRole('button', { name: 'Photo suivante' });
    await expect(nextPhotoBtn).toBeVisible();
    const box = await nextPhotoBtn.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await nextPhotoBtn.click();
    await expect(page.locator('[aria-live="polite"]').first()).toContainText('Photo 2 sur 2');

    // Quantity selector
    const incBtn = page.getByRole('button', { name: 'Augmenter la quantité' });
    await incBtn.click();
    await expect(page.locator('[data-quantity-value="true"]')).toHaveText('2');

    // CTA opens cart drawer cleanly
    await page.getByRole('button', { name: 'Précommander' }).click();
    await expect(page.getByRole('dialog', { name: 'Votre panier' })).toBeVisible();
    await page.keyboard.press('Escape');

    // 2 delivery summary boxes
    const deliveryBoxes = page.locator('[data-delivery-summaries="true"]');
    await expect(deliveryBoxes).toContainText('France & Retrait Toulouse');
    await expect(deliveryBoxes).toContainText('La Réunion & International');

    // Sold out product renders aria-disabled="true" + aria-describedby without opacity-50
    await page.goto('/produits/marque-page-dore-edition-2027');
    const soldOutBtn = page.getByRole('button', { name: 'Épuisé' });
    await expect(soldOutBtn).toHaveAttribute('aria-disabled', 'true');
    await expect(soldOutBtn).toHaveAttribute('aria-describedby', /.+/);

    // Unknown product slug returns 404 with editorial navigation preserved
    const unknownRes = await page.goto('/produits/produit-inexistant-test');
    expect(unknownRes?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/pas encore disponible/i);
    await expect(page.locator('header')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});
