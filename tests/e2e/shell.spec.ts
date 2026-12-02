import { expect, test } from '@playwright/test';
import { MINISTRY_HOME_DESCRIPTION, MINISTRY_HOME_TITLE } from '../../src/lib/ministry-content';

test.describe('Story 1.1 — Enveloppe vitrine PARFUM DU CIEL & /api/health', () => {
  test('GET /api/health returns 200 ok with no-store and security headers on /', async ({
    request,
  }) => {
    const healthResponse = await request.get('/api/health');
    expect(healthResponse.status()).toBe(200);
    expect(healthResponse.headers()['cache-control']).toBe('no-store');
    expect(await healthResponse.json()).toEqual({ status: 'ok' });

    const homeResponse = await request.get('/');
    expect(homeResponse.status()).toBe(200);
    expect(homeResponse.headers()['x-content-type-options']).toBe('nosniff');
    expect(homeResponse.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
    const csp = homeResponse.headers()['content-security-policy'];
    expect(csp).toContain("font-src 'self'");
    expect(csp).toContain('https://js.stripe.com');
  });

  test('renders the ministry home on / without overflow, with a single h1 and no third party', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(MINISTRY_HOME_TITLE);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      MINISTRY_HOME_DESCRIPTION,
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('blockquote')).toContainText('Psaumes 68:11');
    await expect(page.locator('[data-accueil-produits="true"]')).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(page.locator('main a[href="/boutique"]').first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });

  test('renders editorial home shell without horizontal overflow or missing logo', async ({
    page,
  }, testInfo) => {
    await page.goto('/boutique');

    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /Agendas & calendriers 2027/i,
    );

    const logo = page.locator('header img').first();
    await expect(logo).toBeVisible();
    const logoLoaded = await logo.evaluate(
      (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
    );
    expect(logoLoaded).toBe(true);

    const cta = page.getByRole('link', { name: 'Découvrir la collection' });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', '/collections/toutes');
    const ctaRadius = await cta.evaluate((el) => getComputedStyle(el).borderRadius);
    expect(parseFloat(ctaRadius)).toBeGreaterThanOrEqual(999);

    const trackingLink = page.getByRole('link', { name: 'Suivre ma commande' }).first();
    await expect(trackingLink).toHaveAttribute('href', '/suivi');

    // No Instagram link while instagram_url is null in store_settings seed
    await expect(page.locator('a[href*="instagram"]')).toHaveCount(0);

    // Zero horizontal overflow across 320px, 375px and 1280px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Responsive mobile bottom bar vs desktop footer
    const bottomNav = page.getByRole('navigation', { name: 'Navigation rapide mobile' });
    const footer = page.locator('footer[aria-label="Pied de page boutique"]');

    if (testInfo.project.name.startsWith('mobile')) {
      await expect(bottomNav).toBeVisible();
      await expect(footer).toBeHidden();

      const navBox = await bottomNav.boundingBox();
      expect(navBox?.height).toBeGreaterThanOrEqual(56);

      const tabLinks = bottomNav.locator('a, button');
      await expect(tabLinks).toHaveCount(5);
      for (let i = 0; i < 5; i += 1) {
        const box = await tabLinks.nth(i).boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }

      const mainPaddingBottom = await page
        .locator('main#main-content')
        .evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
      expect(mainPaddingBottom).toBeGreaterThanOrEqual(72);

      // Mobile header burger button opens Menu Sheet with legal/info links
      await page.locator('header').getByRole('button', { name: 'Ouvrir le menu' }).click();
      const headerMenuDialog = page.getByRole('dialog', { name: /PARFUM DU CIEL/i });
      await expect(headerMenuDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(headerMenuDialog).toBeHidden();

      // Mobile bottom bar Menu button also opens Menu Sheet
      await bottomNav.getByRole('button', { name: 'Menu principal' }).click();
      const menuDialog = page.getByRole('dialog', { name: /PARFUM DU CIEL/i });
      await expect(menuDialog).toBeVisible();
      await expect(menuDialog.getByRole('link', { name: 'À propos' })).toHaveAttribute(
        'href',
        '/a-propos',
      );
      await expect(menuDialog.getByRole('link', { name: /CGV/i })).toHaveAttribute('href', '/cgv');
      await expect(
        menuDialog.getByRole('link', { name: /Mentions légales/i }),
      ).toHaveAttribute('href', '/mentions-legales');
      await expect(menuDialog).toContainText('contact@parfumduciel.fr');
      await expect(menuDialog).toContainText('art. 293 B du CGI');
      await expect(menuDialog.locator('a[href*="instagram"]')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(menuDialog).toBeHidden();
    } else {
      await expect(bottomNav).toBeHidden();
      await expect(footer).toBeVisible();
      await expect(footer).toContainText('contact@parfumduciel.fr');
      await expect(footer).toContainText('art. 293 B du CGI');
    }
  });

  test('header search handles empty submit, Escape focus restore, and query submit with storefront chrome on 404', async ({
    page,
  }) => {
    await page.goto('/boutique');

    const loupe = page.getByRole('button', { name: 'Rechercher dans la boutique' });
    await expect(loupe).toHaveAttribute('aria-expanded', 'false');

    await loupe.click();
    await expect(loupe).toHaveAttribute('aria-expanded', 'true');

    const input = page.getByRole('searchbox', { name: 'Rechercher dans la boutique' });
    await expect(input).toBeFocused();

    // Empty search remains open on current URL
    await input.press('Enter');
    await expect(loupe).toHaveAttribute('aria-expanded', 'true');
    expect(new URL(page.url()).pathname).toBe('/boutique');

    // Escape closes and returns focus to Loupe
    await input.press('Escape');
    await expect(loupe).toHaveAttribute('aria-expanded', 'false');
    await expect(loupe).toBeFocused();

    // Non-empty search navigates to /collections/toutes?q=agenda and shows real results
    await loupe.click();
    await input.fill('agenda');
    await input.press('Enter');
    await page.waitForURL('**/collections/toutes?q=agenda');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /Toutes nos créations/i,
    );
    await expect(page.locator('[data-carte-produit="agenda-2027-essentiel"]')).toBeVisible();
    await expect(page.locator('header')).toBeVisible();

    // Unknown collection slug returns editorial 404 preserving storefront chrome
    const unknownCollectionRes = await page.goto('/collections/slug-inexistant-test');
    expect(unknownCollectionRes?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /pas encore disponible/i,
    );
    await expect(page.locator('header')).toBeVisible();
  });

  test('empty cart drawer opens from header or mobile bottom bar and closes via Escape', async ({
    page,
  }, testInfo) => {
    await page.goto('/boutique');

    if (testInfo.project.name.startsWith('mobile')) {
      const bottomCart = page
        .getByRole('navigation', { name: 'Navigation rapide mobile' })
        .getByRole('button', { name: /Panier, 0 article/i });
      await bottomCart.click();
    } else {
      const headerCart = page
        .locator('header')
        .getByRole('button', { name: /Panier, 0 article/i });
      await headerCart.click();
    }

    const dialog = page.getByRole('dialog', { name: 'Votre panier' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Votre panier est encore vide');
    await expect(dialog).toContainText('ne réserve pas le stock');
    await expect(dialog).toContainText('Toulouse');
    await expect(dialog).toContainText('art. 293 B du CGI');

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('proxy redirects unauthenticated /admin requests to /admin/connexion without loop', async ({
    request,
  }) => {
    const adminResponse = await request.get('/admin', { maxRedirects: 0 });
    expect(adminResponse.status()).toBe(307);
    expect(adminResponse.headers()['location']).toMatch(/\/admin\/connexion$/);

    const loginResponse = await request.get('/admin/connexion', { maxRedirects: 0 });
    expect(loginResponse.status()).toBe(200);
  });

  test('respects prefers-reduced-motion: reduce', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/boutique');

    const transitionDuration = await page
      .getByRole('link', { name: 'Découvrir la collection' })
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(parseFloat(transitionDuration)).toBeLessThanOrEqual(0.001);
  });
});
