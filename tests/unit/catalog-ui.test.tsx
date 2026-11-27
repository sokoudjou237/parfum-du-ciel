// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadgeEtatProduit } from '@/components/storefront/badge-etat-produit';
import { BarreCategoriesPilules } from '@/components/storefront/barre-categories-pilules';
import { CarteProduit } from '@/components/storefront/carte-produit';
import { GalerieFicheProduit } from '@/components/storefront/galerie-fiche-produit';
import { NotificationToastProvider } from '@/components/storefront/notification-toast';
import { StorefrontShellProvider } from '@/components/storefront/storefront-shell-provider';
import { TiroirPanierVide } from '@/components/storefront/tiroir-panier-vide';
import type { CatalogProductDetail, CatalogProductSummary } from '@/modules/catalog';
import { computeProductAvailability } from '@/modules/inventory';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({
  usePathname: () => '/collections/toutes',
}));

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

function makeSummary(overrides: Partial<CatalogProductSummary> = {}): CatalogProductSummary {
  return {
    id: 'prod-1',
    slug: 'agenda-2027-essentiel',
    sku: 'PDC-2027-AG-001',
    title: 'Agenda 2027 — L’Essentiel',
    subtitle: 'Semainier illustré',
    priceCents: 3200,
    compareAtPriceCents: 3800,
    weightGrams: 420,
    shippingFormat: 'STANDARD',
    saleMode: 'PREORDER',
    primaryImage: {
      id: 'img-1',
      url: '/images/demo/agenda-essentiel-1.png',
      altText: 'Couverture agenda 2027',
      isDecorative: false,
      isPrimary: true,
      isHoverAlt: false,
      sortOrder: 0,
    },
    hoverImage: {
      id: 'img-2',
      url: '/images/demo/agenda-essentiel-2.png',
      altText: 'Vue intérieure agenda 2027',
      isDecorative: false,
      isPrimary: false,
      isHoverAlt: true,
      sortOrder: 1,
    },
    categories: [
      {
        id: 'cat-1',
        slug: 'agendas-2027',
        name: 'Agendas 2027',
        description: null,
        sortOrder: 1,
      },
    ],
    availability: computeProductAvailability({
      saleMode: 'PREORDER',
      stockQuantity: 0,
      preorderQuota: 80,
      preorderSoldCount: 18,
      preorderShipWindow: 'Expédition estimée mi-décembre 2026',
      activeReservedQuantity: 0,
    }),
    ...overrides,
  };
}

function makeDetail(overrides: Partial<CatalogProductDetail> = {}): CatalogProductDetail {
  const summary = makeSummary();
  return {
    ...summary,
    description: 'Un agenda illustré à la main pour toute l’année 2027.',
    images: [summary.primaryImage!, summary.hoverImage!],
    ...overrides,
  };
}

function withShell(element: React.ReactElement) {
  return React.createElement(
    NotificationToastProvider,
    null,
    React.createElement(
      StorefrontShellProvider,
      null,
      element,
      React.createElement(TiroirPanierVide, { storeSettings: DEFAULT_STORE_SETTINGS }),
    ),
  );
}

describe('catalog storefront UI components (WCAG 2.2 AA & DESIGN.md)', () => {
  it('BadgeEtatProduit renders all 4 mutually exclusive states without truncating preorder window', async () => {
    const rootEl = await renderIntoDom(
      React.createElement(
        'div',
        null,
        React.createElement(BadgeEtatProduit, {
          availability: computeProductAvailability({
            saleMode: 'CLASSIC',
            stockQuantity: 5,
            preorderQuota: 0,
            preorderSoldCount: 0,
            preorderShipWindow: null,
            activeReservedQuantity: 0,
          }),
        }),
        React.createElement(BadgeEtatProduit, {
          availability: computeProductAvailability({
            saleMode: 'PREORDER',
            stockQuantity: 0,
            preorderQuota: 10,
            preorderSoldCount: 2,
            preorderShipWindow: 'Expédition estimée mi-décembre 2026',
            activeReservedQuantity: 0,
          }),
        }),
        React.createElement(BadgeEtatProduit, {
          availability: computeProductAvailability({
            saleMode: 'CLASSIC',
            stockQuantity: 2,
            preorderQuota: 0,
            preorderSoldCount: 0,
            preorderShipWindow: null,
            activeReservedQuantity: 2,
          }),
        }),
        React.createElement(BadgeEtatProduit, {
          availability: computeProductAvailability({
            saleMode: 'CLASSIC',
            stockQuantity: 0,
            preorderQuota: 0,
            preorderSoldCount: 0,
            preorderShipWindow: null,
            activeReservedQuantity: 0,
          }),
        }),
      ),
    );

    const badges = rootEl.querySelectorAll('[data-badge-etat]');
    expect(badges).toHaveLength(4);
    expect(badges[0]?.textContent).toBe('En stock');
    expect(badges[1]?.textContent).toBe('Précommande · Expédition estimée mi-décembre 2026');
    expect(badges[1]?.className).toContain('whitespace-normal');
    expect(badges[2]?.textContent).toBe('Temporairement indisponible');
    expect(badges[3]?.textContent).toBe('Épuisé');
  });

  it('BarreCategoriesPilules marks active pill with aria-current="page", preserves q and tri, and keeps >=44px links', async () => {
    const rootEl = await renderIntoDom(
      React.createElement(BarreCategoriesPilules, {
        categories: [
          {
            id: 'cat-1',
            slug: 'agendas-2027',
            name: 'Agendas 2027',
            description: null,
            sortOrder: 1,
          },
          {
            id: 'cat-2',
            slug: 'calendriers-2027',
            name: 'Calendriers 2027',
            description: null,
            sortOrder: 2,
          },
        ],
        activeSlug: 'agendas-2027',
        query: 'lin',
        sort: 'prix-asc',
      }),
    );

    const links = rootEl.querySelectorAll('a');
    expect(links).toHaveLength(3);
    expect(links[0]?.getAttribute('href')).toBe('/collections/toutes?q=lin&tri=prix-asc');
    expect(links[1]?.getAttribute('href')).toBe('/collections/agendas-2027?q=lin&tri=prix-asc');
    expect(links[1]?.getAttribute('aria-current')).toBe('page');
    expect(links[1]?.className).toContain('bg-[#18181B]');
    expect(links[1]?.className).toContain('min-h-[44px]');
    expect(links[2]?.getAttribute('aria-current')).toBeNull();
  });

  it('CarteProduit has 1 single link on title, motion-safe hover image, whitespace-normal CTA, and opens cart without toast', async () => {
    const rootEl = await renderIntoDom(
      withShell(React.createElement(CarteProduit, { product: makeSummary() })),
    );

    const links = rootEl.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/produits/agenda-2027-essentiel');

    const imgs = rootEl.querySelectorAll('img');
    expect(imgs).toHaveLength(2);
    expect(imgs[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(imgs[1]?.getAttribute('aria-hidden')).toBe('true');
    expect(imgs[1]?.className).toContain('motion-safe:md:group-hover:opacity-100');
    expect(imgs[1]?.className).toContain('motion-reduce:opacity-0');
    expect(imgs[1]?.className).toContain('motion-reduce:transition-none');

    expect(rootEl.textContent).toContain('Prix actuel :');
    expect(rootEl.textContent).toContain('Prix initial :');

    const cta = rootEl.querySelector('[data-carte-produit] button') as HTMLButtonElement;
    expect(cta.textContent).toContain('Précommander');
    expect(cta.className).toContain('min-h-[44px]');
    expect(cta.className).toContain('whitespace-normal');

    await act(async () => {
      cta.click();
    });

    // Cart drawer opens without simultaneous toast behind modal
    expect(document.body.textContent).toContain('Votre panier');
    expect(document.querySelectorAll('[data-toast-viewport="true"] [role="status"]')).toHaveLength(0);
  });

  it('CarteProduit renders TEMPORARILY_UNAVAILABLE with Indisponible CTA, aria-disabled="true", aria-describedby, and zero disabled:opacity-50', async () => {
    const tempUnavailable = makeSummary({
      slug: 'marque-page-collector',
      title: 'Marque-page Collector',
      compareAtPriceCents: null,
      availability: computeProductAvailability({
        saleMode: 'CLASSIC',
        stockQuantity: 2,
        preorderQuota: 0,
        preorderSoldCount: 0,
        preorderShipWindow: null,
        activeReservedQuantity: 2,
      }),
    });

    const rootEl = await renderIntoDom(
      withShell(React.createElement(CarteProduit, { product: tempUnavailable })),
    );

    const cta = rootEl.querySelector('[data-carte-produit] button') as HTMLButtonElement;
    expect(cta.textContent).toContain('Indisponible');
    expect(cta.getAttribute('aria-disabled')).toBe('true');
    const describedById = cta.getAttribute('aria-describedby');
    expect(describedById).toBeTruthy();
    expect(rootEl.querySelector(`#${describedById}`)?.textContent).toContain('réservées');
    expect(cta.className).not.toContain('disabled:opacity-50');
  });

  it('GalerieFicheProduit navigates photos via keyboard/carousel, bounds quantity with live limit notice, and renders 2 delivery boxes', async () => {
    const detail = makeDetail({
      availability: computeProductAvailability({
        saleMode: 'CLASSIC',
        stockQuantity: 2,
        preorderQuota: 0,
        preorderSoldCount: 0,
        preorderShipWindow: null,
        activeReservedQuantity: 0,
      }),
    });

    const rootEl = await renderIntoDom(
      withShell(
        React.createElement(GalerieFicheProduit, {
          product: detail,
          storeSettings: DEFAULT_STORE_SETTINGS,
        }),
      ),
    );

    expect(rootEl.querySelector('h1')?.textContent).toBe('Agenda 2027 — L’Essentiel');
    expect(rootEl.querySelector('nav[aria-label="Fil d’Ariane"] [aria-current="page"]')?.textContent).toBe(
      'Agenda 2027 — L’Essentiel',
    );
    expect(rootEl.textContent).toContain('art. 293 B du CGI');
    expect(rootEl.textContent).toContain('420 g');
    expect(rootEl.textContent).toContain('Format standard');

    // Keyboard gallery navigation with carousel roledescription
    const gallerySection = rootEl.querySelector(
      'section[aria-label*="Galerie photos"]',
    ) as HTMLElement;
    expect(gallerySection.getAttribute('aria-roledescription')).toBe('carousel');
    expect(rootEl.querySelector('[aria-live="polite"]')?.textContent).toContain('Photo 1 sur 2');

    await act(async () => {
      gallerySection.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(rootEl.querySelector('[aria-live="polite"]')?.textContent).toContain('Photo 2 sur 2');

    // Quantity bounded by availableForSale = 2 with separate aria-live limit notice
    const incBtn = rootEl.querySelector('button[aria-label="Augmenter la quantité"]') as HTMLButtonElement;
    const qtyEl = rootEl.querySelector('[data-quantity-value="true"]') as HTMLElement;
    const limitNotice = rootEl.querySelector('[data-quantity-limit-notice="true"]') as HTMLElement;
    expect(qtyEl.textContent).toBe('1');
    expect(limitNotice.textContent).toBe('');

    await act(async () => {
      incBtn.click();
    });
    expect(qtyEl.textContent).toBe('2');
    expect(limitNotice.textContent).toContain('Quantité maximale disponible atteinte (2)');

    await act(async () => {
      incBtn.click();
    });
    expect(qtyEl.textContent).toBe('2');

    // 2 delivery boxes present
    const deliverySection = rootEl.querySelector('[data-delivery-summaries="true"]');
    expect(deliverySection?.querySelectorAll('h2')).toHaveLength(2);
    expect(deliverySection?.textContent).toContain('France & Retrait Toulouse');
    expect(deliverySection?.textContent).toContain('La Réunion & International');
  });

  it('CollectionPage renders multi-page server pagination links preserving q and tri', async () => {
    vi.doMock('@/lib/container', () => ({
      getContainer: () => ({
        catalog: {
          getCollectionCatalog: vi.fn().mockResolvedValue({
            categories: [
              {
                id: 'cat-1',
                slug: 'agendas-2027',
                name: 'Agendas 2027',
                description: 'Agendas illustrés 2027',
                sortOrder: 1,
              },
            ],
            activeCategory: null,
            activeCategorySlug: 'toutes',
            query: 'agenda',
            sort: 'prix-desc',
            page: 2,
            pageSize: 1,
            totalItems: 3,
            totalPages: 3,
            items: [makeSummary()],
          }),
        },
      }),
    }));

    const [
      { default: CollectionPage },
      { StorefrontShellProvider: DynamicShellProvider },
      { TiroirPanierVide: DynamicTiroir },
      { NotificationToastProvider: DynamicToastProvider },
    ] = await Promise.all([
      import('@/app/(storefront)/collections/[slug]/page'),
      import('@/components/storefront/storefront-shell-provider'),
      import('@/components/storefront/tiroir-panier-vide'),
      import('@/components/storefront/notification-toast'),
    ]);

    const element = await CollectionPage({
      params: Promise.resolve({ slug: 'toutes' }),
      searchParams: Promise.resolve({ q: 'agenda', tri: 'prix-desc', page: '2' }),
    });
    const rootEl = await renderIntoDom(
      React.createElement(
        DynamicToastProvider,
        null,
        React.createElement(
          DynamicShellProvider,
          null,
          element,
          React.createElement(DynamicTiroir, { storeSettings: DEFAULT_STORE_SETTINGS }),
        ),
      ),
    );

    const pagination = rootEl.querySelector('[data-catalogue-pagination="true"]');
    expect(pagination).not.toBeNull();

    const prevLink = pagination?.querySelector('a') as HTMLAnchorElement;
    expect(prevLink.textContent).toBe('Précédent');
    expect(prevLink.getAttribute('href')).toBe('/collections/toutes?q=agenda&tri=prix-desc');

    const page2Link = pagination?.querySelector('a[aria-current="page"]') as HTMLAnchorElement;
    expect(page2Link.textContent).toBe('2');
    expect(page2Link.getAttribute('href')).toBe('/collections/toutes?q=agenda&tri=prix-desc&page=2');

    const links = Array.from(pagination?.querySelectorAll('a') ?? []);
    const nextLink = links.find((a) => a.textContent === 'Suivant');
    expect(nextLink?.getAttribute('href')).toBe('/collections/toutes?q=agenda&tri=prix-desc&page=3');
  });
});
