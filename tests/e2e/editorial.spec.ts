import { expect, test } from '@playwright/test';

test.describe('Story 1.2 — Vitrine éditoriale & 5 pages informatives fixes', () => {
  test('renders home without empty announcement/collections gaps when editorial_banners is empty', async ({
    page,
  }) => {
    await page.goto('/boutique');

    await expect(page.locator('[data-bandeau-annonce="true"]')).toHaveCount(0);
    await expect(page.locator('[data-encarts-promotionnels="true"]')).toHaveCount(0);
    await expect(page.locator('[data-hero-fallback="true"]')).toBeVisible();
  });

  test('renders /a-propos with /images/logo.jpeg, /faq with >=44px <details>/<summary>, /cgv and /mentions-legales', async ({
    page,
  }) => {
    // 1. /a-propos
    await page.goto('/a-propos');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/PARFUM DU CIEL/i);
    await expect(page.getByRole('heading', { level: 2, name: 'Notre vision' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Le fondement biblique' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Notre mission' })).toBeVisible();
    await expect(page.locator('main')).toContainText('Psaumes 68:11');
    await expect(page.locator('main a[href="/boutique"]').first()).toBeVisible();
    const aboutLogo = page.locator('main img[src*="logo.jpeg"]');
    await expect(aboutLogo).toBeVisible();
    const aboutLogoLoaded = await aboutLogo.evaluate(
      (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
    );
    expect(aboutLogoLoaded).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // 2. /faq
    await page.goto('/faq');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Foire aux questions/i);
    const summaries = page.locator('main details summary');
    const summaryCount = await summaries.count();
    expect(summaryCount).toBeGreaterThanOrEqual(4);

    const firstSummary = summaries.first();
    const summaryBox = await firstSummary.boundingBox();
    expect(summaryBox?.height).toBeGreaterThanOrEqual(44);
    await firstSummary.click();
    await expect(page.locator('main details').first()).toHaveAttribute('open', '');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // 3. /cgv
    await page.goto('/cgv');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /Conditions Générales de Vente/i,
    );
    await expect(page.locator('main')).toContainText('art. 293 B du CGI');
    await expect(page.locator('main')).toContainText('14 jours');

    // 4. /mentions-legales
    await page.goto('/mentions-legales');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Mentions légales/i);
    await expect(page.locator('main')).toContainText('Hetzner');
    await expect(page.locator('main')).toContainText('Union européenne');
    await expect(page.locator('main')).toContainText('cookies techniques');
    await expect(page.locator('main')).toContainText('médiateur');
    const rgpdLink = page.locator('main a[href="/contact?objet=rgpd"]');
    await expect(rgpdLink).toBeVisible();
  });

  test('/contact?objet=invitation shows the invitation sheet and submits event details', async ({
    page,
  }, testInfo) => {
    const projectIndex =
      testInfo.project.name === 'desktop-1280' ? 4 : testInfo.project.name === 'mobile-375' ? 5 : 6;
    const runSuffix = Math.floor(Math.random() * 0xfff).toString(16).padStart(3, '0');
    await page.setExtraHTTPHeaders({
      'x-real-ip': `2001:db8:e2f:${projectIndex}${runSuffix}::42`,
    });

    await page.goto('/contact?objet=invitation');
    await expect(page.locator('#contact-subject')).toHaveValue('invitation');
    await expect(page.locator('[data-contact-invitation="true"]')).toBeVisible();

    await page.fill('#contact-name', 'Claire Dupont');
    await page.fill('#contact-email', 'claire.dupont@exemple.fr');
    await page.fill('#contact-message', 'Nous souhaitons inviter la servante à notre rencontre.');
    await page.getByRole('button', { name: /Envoyer mon message/i }).click();
    await expect(page.locator('#contact-event-name-error')).toBeVisible();
    await expect(page.locator('#contact-event-date-error')).toBeVisible();
    await expect(page.locator('#contact-event-location-error')).toBeVisible();

    await page.fill('#contact-event-name', 'Rencontre des femmes');
    await page.fill('#contact-event-date', '2027-05-15');
    await page.fill('#contact-event-location', 'Lyon, France');
    await page.fill('#contact-event-attendees', '120');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.getByRole('button', { name: /Envoyer mon message/i }).click();
    await expect(page.locator('[data-contact-confirmation="true"]')).toContainText(
      'Inviter la servante Déborah Giroux',
    );

    await page.goto('/contact?objet=priere');
    await expect(page.locator('#contact-subject')).toHaveValue('priere');
    await expect(page.locator('[data-contact-invitation="true"]')).toHaveCount(0);
  });

  test('/contact?objet=rgpd pre-selects RGPD, preserves inputs on error, submits validly, and enforces 5/15min rate-limit', async ({
    page,
  }, testInfo) => {
    // Isolate rate-limit bucket per Playwright project using distinct IPv6 /64 prefixes
    const projectIndex =
      testInfo.project.name === 'desktop-1280'
        ? 1
        : testInfo.project.name === 'mobile-375'
          ? 2
          : 3;
    const runSuffix = Math.floor(Math.random() * 0xfff)
      .toString(16)
      .padStart(3, '0');
    const prefix64 = `2001:db8:e2e:${projectIndex}${runSuffix}`;
    await page.setExtraHTTPHeaders({
      'x-real-ip': `${prefix64}::42`,
    });

    await page.goto('/contact?objet=rgpd');

    const subjectSelect = page.locator('#contact-subject');
    await expect(subjectSelect).toHaveValue('rgpd');
    await expect(subjectSelect.locator('option:checked')).toContainText(
      'Demande RGPD (export / effacement)',
    );

    // Invalid submission: keeps entered values and announces error in #B91C1C alert
    await page.fill('#contact-name', 'Claire');
    await page.fill('#contact-email', 'invalide');
    await page.fill('#contact-message', 'Court');
    await page.getByRole('button', { name: /Envoyer mon message/i }).click();

    const errorAlert = page.locator('[data-contact-error="true"][role="alert"]');
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toHaveAttribute('aria-live', 'assertive');
    await expect(page.locator('#contact-name')).toHaveValue('Claire');
    await expect(page.locator('#contact-email')).toHaveValue('invalide');
    await expect(page.locator('#contact-message')).toHaveValue('Court');

    // Verify 5 valid submissions succeed and 6th is rate-limited
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await page.fill('#contact-name', 'Claire Dupont');
      await page.fill('#contact-email', 'claire.dupont@exemple.fr');
      await page.fill('#contact-order-ref', `PDC-2027-00${attempt}`);
      await page.fill(
        '#contact-message',
        `Demande RGPD numéro ${attempt} pour export de mes informations personnelles.`,
      );
      await page.getByRole('button', { name: /Envoyer mon message/i }).click();
      await expect(page.locator('[data-contact-confirmation="true"]')).toBeVisible();

      if (attempt < 5) {
        await page.getByRole('button', { name: /Envoyer un autre message/i }).click();
      }
    }

    // 6th submission from another host in the same /64 prefix hits rate limit and preserves user inputs
    await page.setExtraHTTPHeaders({
      'x-real-ip': `${prefix64}::99`,
    });
    await page.getByRole('button', { name: /Envoyer un autre message/i }).click();
    await page.fill('#contact-name', 'Claire Dupont');
    await page.fill('#contact-email', 'claire.dupont@exemple.fr');
    await page.fill(
      '#contact-message',
      'Sixième tentative devant être bloquée par la limite de 5 envois.',
    );
    await page.getByRole('button', { name: /Envoyer mon message/i }).click();

    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText('5 envois');
    await expect(page.locator('#contact-message')).toHaveValue(
      'Sixième tentative devant être bloquée par la limite de 5 envois.',
    );

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
  });
});
