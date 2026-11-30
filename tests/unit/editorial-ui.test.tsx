// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BandeauAnnonce } from '@/components/storefront/bandeau-annonce';
import { BanniereHero } from '@/components/storefront/banniere-hero';
import { EncartsPromotionnels } from '@/components/storefront/encarts-promotionnels';
import { FormulaireContact } from '@/components/storefront/formulaire-contact';
import type { StorefrontBanner } from '@/modules/editorial';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  vi.restoreAllMocks();
  vi.resetModules();
  if (mountedRoot) {
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
  }
  container?.remove();
  container = null;
});

async function renderIntoDom(element: React.ReactElement): Promise<HTMLDivElement> {
  const div = document.createElement('div');
  document.body.appendChild(div);
  container = div;
  mountedRoot = createRoot(div);
  await act(async () => {
    mountedRoot?.render(element);
  });
  return div;
}

function makeStorefrontBanner(overrides: Partial<StorefrontBanner> = {}): StorefrontBanner {
  return {
    id: 'b-1',
    placement: 'HERO',
    title: 'Agendas 2027',
    subtitle: 'Illustrations originales',
    ctaLabel: 'Voir la collection',
    ctaHref: '/collections/toutes',
    desktopImageUrl: '/images/logo.jpeg',
    mobileImageUrl: '/images/logo-mobile.jpeg',
    altText: 'Agenda 2027',
    isDecorative: false,
    sortOrder: 0,
    ...overrides,
  };
}

describe('editorial storefront UI components', () => {
  it('BandeauAnnonce omits completely when null and renders #FBF0F2/#6B3541 min-h-[44px] + uppercase HTTPS target', async () => {
    const emptyRoot = await renderIntoDom(
      React.createElement(BandeauAnnonce, { banner: null }),
    );
    expect(emptyRoot.firstChild).toBeNull();

    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    container?.remove();
    container = null;

    const activeRoot = await renderIntoDom(
      React.createElement(BandeauAnnonce, {
        banner: makeStorefrontBanner({
          placement: 'ANNOUNCEMENT',
          title: 'Précommandes 2027 ouvertes',
          ctaLabel: 'Découvrir',
          ctaHref: 'HTTPS://parfumduciel.fr/nouveautes',
        }),
      }),
    );

    const region = activeRoot.querySelector('[data-bandeau-annonce="true"]');
    expect(region?.className).toContain('bg-[#FBF0F2]');
    expect(region?.className).toContain('text-[#6B3541]');
    const link = activeRoot.querySelector('a');
    expect(link?.className).toContain('min-h-[44px]');
    expect(link?.className).toContain('underline');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('BanniereHero supports 1-3 slides, ArrowLeft/ArrowRight, gradient 0.72 scrim, focus-ring-dark, aria-live, and image fallback', async () => {
    const slides: StorefrontBanner[] = [
      makeStorefrontBanner({
        id: 'h-1',
        title: 'Première vitrine',
        ctaHref: 'HTTPS://parfumduciel.fr/hero',
      }),
      makeStorefrontBanner({ id: 'h-2', title: 'Seconde vitrine' }),
    ];

    const rootEl = await renderIntoDom(
      React.createElement(BanniereHero, {
        slides,
        storeSettings: DEFAULT_STORE_SETTINGS,
      }),
    );

    const section = rootEl.querySelector('[data-hero-carousel="true"]') as HTMLElement;
    expect(section).not.toBeNull();
    expect(section.className).toContain('focus-ring-dark');
    expect(rootEl.querySelector('[aria-live="polite"]')?.textContent).toContain(
      'Diapositive 1 sur 2',
    );
    expect(rootEl.querySelector('[aria-roledescription="slide"]')).not.toBeNull();

    const scrim = rootEl.querySelector('[data-hero-scrim="0.72"]');
    expect(scrim?.className).toContain('bg-gradient-to-t');
    expect(scrim?.className).toContain('from-[#18181B]/[0.72]');

    const h1 = rootEl.querySelector('h1');
    expect(h1?.textContent).toBe('Première vitrine');
    expect(h1?.className).toContain('text-[1.25rem]');
    expect(h1?.className).toContain('sm:text-[1.75rem]');

    const ctaLink = rootEl.querySelector('a');
    expect(ctaLink?.getAttribute('target')).toBe('_blank');
    expect(ctaLink?.getAttribute('rel')).toBe('noopener noreferrer');

    await act(async () => {
      section.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(rootEl.querySelector('h1')?.textContent).toBe('Seconde vitrine');

    await act(async () => {
      section.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(rootEl.querySelector('h1')?.textContent).toBe('Première vitrine');

    // Error image falls back to #FAF9F7 and focus-ring-light
    const img = rootEl.querySelector('img') as HTMLImageElement;
    await act(async () => {
      img.dispatchEvent(new Event('error'));
    });
    expect(section.className).toContain('bg-[#FAF9F7]');
    expect(section.className).toContain('focus-ring-light');
  });

  it('EncartsPromotionnels renders <picture>, gradient 0.65 scrim, uppercase label-ui title, 1 <a>/card, unsafe null link, and error fallback', async () => {
    const cards: StorefrontBanner[] = [
      makeStorefrontBanner({
        id: 'c-1',
        placement: 'COLLECTION_CARD',
        title: 'Agendas 2027',
        ctaHref: '/collections/agendas-2027',
      }),
      makeStorefrontBanner({
        id: 'c-2',
        placement: 'COLLECTION_CARD',
        title: 'Calendriers 2027',
        ctaHref: 'HTTPS://parfumduciel.fr/calendriers',
      }),
      makeStorefrontBanner({
        id: 'c-3',
        placement: 'COLLECTION_CARD',
        title: 'Sans lien sûr',
        ctaHref: null,
      }),
    ];

    const rootEl = await renderIntoDom(
      React.createElement(EncartsPromotionnels, { cards }),
    );

    const section = rootEl.querySelector('[data-encarts-promotionnels="true"]');
    expect(section).not.toBeNull();
    const links = rootEl.querySelectorAll('a');
    expect(links).toHaveLength(2);
    expect(links[0]?.className).toContain('aspect-[3/4]');
    expect(links[1]?.getAttribute('target')).toBe('_blank');

    const scrim = links[0]?.querySelector('[data-collection-scrim="0.65"]');
    expect(scrim?.className).toContain('bg-gradient-to-t');
    expect(scrim?.className).toContain('from-[#18181B]/[0.65]');

    expect(links[0]?.querySelector('picture source')?.getAttribute('srcset')).toBe(
      '/images/logo-mobile.jpeg',
    );
    expect(links[0]?.querySelector('h3')?.className).toContain('uppercase');
    expect(links[0]?.querySelector('h3')?.className).toContain('tracking-[0.08em]');
    expect(links[0]?.querySelector('img')?.className).toContain(
      'motion-reduce:group-hover:scale-100',
    );
    expect(rootEl.querySelectorAll('article')).toHaveLength(1);

    // Image error falls back cleanly without breaking card
    const firstImg = links[0]?.querySelector('img') as HTMLImageElement;
    await act(async () => {
      firstImg.dispatchEvent(new Event('error'));
    });
    expect(links[0]?.querySelector('img')).toBeNull();
  });

  it('FormulaireContact renders variant="card", required select, fieldErrors, focus management, retry after rejection, and double-submit guard', async () => {
    let resolveDeferred!: (
      val: { ok: false; code: 'VALIDATION_ERROR'; message: string; fieldErrors?: Record<string, string> },
    ) => void;
    const submitAction = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDeferred = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        ok: true,
        data: {
          requestId: 'req-999',
          submittedAt: '2026-11-27T18:00:00Z',
          subjectLabel: 'Demande RGPD (export / effacement)',
        },
      });

    const rootEl = await renderIntoDom(
      React.createElement(FormulaireContact, {
        initialSubject: 'rgpd',
        submitAction,
      }),
    );

    expect(rootEl.textContent).toContain('* Champs obligatoires');
    const select = rootEl.querySelector('#contact-subject') as HTMLSelectElement;
    expect(select.value).toBe('rgpd');
    expect(select.required).toBe(true);

    const submitBtn = rootEl.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.className).toContain('rounded-[8px]');
    expect(submitBtn.className).not.toContain('rounded-full');

    const nameInput = rootEl.querySelector('#contact-name') as HTMLInputElement;
    const emailInput = rootEl.querySelector('#contact-email') as HTMLInputElement;
    const messageInput = rootEl.querySelector('#contact-message') as HTMLTextAreaElement;
    const form = rootEl.querySelector('form') as HTMLFormElement;

    const setNativeValue = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      descriptor?.set?.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    await act(async () => {
      setNativeValue(nameInput, 'Claire Dupont');
      setNativeValue(emailInput, 'claire@exemple.fr');
      setNativeValue(messageInput, 'Merci de supprimer mes données.');
    });

    // Double submit while pending calls submitAction once
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(submitAction).toHaveBeenCalledTimes(1);

    // Resolve with fieldErrors -> renders field error, preserves inputs, moves focus to alert
    await act(async () => {
      resolveDeferred({
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Erreur de validation simulée',
        fieldErrors: { name: 'Nom trop court' },
      });
    });

    const alert = rootEl.querySelector('[role="alert"]') as HTMLDivElement;
    expect(alert.getAttribute('aria-live')).toBe('assertive');
    expect(alert.getAttribute('tabindex')).toBe('-1');
    expect(rootEl.querySelector('#contact-name-error')?.textContent).toBe('Nom trop court');
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    expect(nameInput.value).toBe('Claire Dupont');

    // Rejected promise preserves inputs and shows network error
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(rootEl.querySelector('[role="alert"]')?.textContent).toContain('erreur réseau');
    expect(messageInput.value).toBe('Merci de supprimer mes données.');

    // Retry succeeds and renders confirmation with focusable heading
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    const confirmation = rootEl.querySelector('[data-contact-confirmation="true"]');
    expect(confirmation).not.toBeNull();
    expect(confirmation?.querySelector('h2')?.getAttribute('tabindex')).toBe('-1');
  });

  it('StorefrontHomePage renders active banners and collection cards from container', async () => {
    vi.doMock('@/lib/container', () => ({
      getContainer: () => ({
        settings: {
          getStoreSettings: vi.fn().mockResolvedValue(DEFAULT_STORE_SETTINGS),
        },
        editorial: {
          getHomeShowcase: vi.fn().mockResolvedValue({
            announcement: null,
            heroSlides: [
              makeStorefrontBanner({ id: 'h-home', title: 'Édition Limitée 2027' }),
            ],
            collectionCards: [
              makeStorefrontBanner({
                id: 'c-home',
                placement: 'COLLECTION_CARD',
                title: 'Agendas 2027',
                ctaHref: '/collections/agendas-2027',
              }),
            ],
          }),
        },
        catalog: {
          getHomeCatalog: vi.fn().mockResolvedValue({
            categories: [],
            products: [],
          }),
        },
      }),
    }));

    const { BoutiqueAccueil } = await import('@/components/storefront/boutique-accueil');
    const element = await BoutiqueAccueil();
    const rootEl = await renderIntoDom(element);

    expect(rootEl.querySelector('[data-hero-carousel="true"] h1')?.textContent).toBe(
      'Édition Limitée 2027',
    );
    expect(rootEl.querySelector('[data-encarts-promotionnels="true"] h3')?.textContent).toBe(
      'Agendas 2027',
    );
  });

  it('BanniereHero fallback defaults to the boutique hero and switches to the ministry hero', async () => {
    const shop = await renderIntoDom(
      React.createElement(BanniereHero, { slides: [], storeSettings: DEFAULT_STORE_SETTINGS }),
    );
    expect(shop.querySelector('h1')?.textContent).toMatch(/Agendas/);
    expect(shop.querySelector('[data-hero-variant]')).toBeNull();
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    container?.remove();
    container = null;

    const ministry = await renderIntoDom(
      React.createElement(BanniereHero, {
        slides: [],
        storeSettings: DEFAULT_STORE_SETTINGS,
        fallback: 'ministere',
      }),
    );
    expect(ministry.querySelector('[data-hero-variant="ministere"] h1')).not.toBeNull();
    expect(ministry.textContent).toContain('Ministère des Femmes');
  });
});
