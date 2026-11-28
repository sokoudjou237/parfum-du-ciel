// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BarreNavigationMobileBasse } from '@/components/storefront/barre-navigation-mobile-basse';
import { BarreNavigationVitrine } from '@/components/storefront/barre-navigation-vitrine';
import { CarteProduit } from '@/components/storefront/carte-produit';
import { GalerieFicheProduit } from '@/components/storefront/galerie-fiche-produit';
import { NotificationToastProvider } from '@/components/storefront/notification-toast';
import {
  StorefrontShellProvider,
  type CartApplyPromoAction,
  type CartRecalculateAction,
} from '@/components/storefront/storefront-shell-provider';
import { TiroirPanier } from '@/components/storefront/tiroir-panier';
import { TiroirPanierVide } from '@/components/storefront/tiroir-panier-vide';
import { actionError, actionOk } from '@/lib/action-result';
import {
  CART_STORAGE_KEY,
  parseStoredCartJson,
  readStoredCart,
  writeStoredCart,
} from '@/lib/cart-storage';
import type { CatalogProductDetail, CatalogProductSummary } from '@/modules/catalog';
import { computeProductAvailability } from '@/modules/inventory';
import type { CartEvaluatedLine, CartEvaluationResult } from '@/modules/pricing-shipping';
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from '@/modules/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn() }),
}));

let mountedRoot: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (mountedRoot) {
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
  }
  container?.remove();
  container = null;
  window.localStorage.clear();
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

const AGENDA_PRODUCT: CatalogProductSummary = {
  id: '11111111-1111-4111-8111-111111111111',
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
  hoverImage: null,
  categories: [],
  availability: computeProductAvailability({
    saleMode: 'PREORDER',
    stockQuantity: 0,
    preorderQuota: 10,
    preorderSoldCount: 8,
    preorderShipWindow: 'Expédition estimée mi-décembre 2026',
    activeReservedQuantity: 0,
  }),
};

const CALENDRIER_DETAIL: CatalogProductDetail = {
  id: '22222222-2222-4222-8222-222222222222',
  slug: 'calendrier-2027-botanique',
  sku: 'PDC-2027-CAL-001',
  title: 'Calendrier 2027 — Botanique & Lumière',
  subtitle: '12 planches mensuelles',
  description: 'Douze illustrations botaniques.',
  priceCents: 2400,
  compareAtPriceCents: null,
  weightGrams: 280,
  shippingFormat: 'STANDARD',
  saleMode: 'CLASSIC',
  primaryImage: {
    id: 'img-2',
    url: '/images/demo/calendrier-botanique-1.png',
    altText: 'Couverture calendrier 2027',
    isDecorative: false,
    isPrimary: true,
    isHoverAlt: false,
    sortOrder: 0,
  },
  hoverImage: null,
  images: [],
  categories: [],
  availability: computeProductAvailability({
    saleMode: 'CLASSIC',
    stockQuantity: 3,
    preorderQuota: 0,
    preorderSoldCount: 0,
    preorderShipWindow: null,
    activeReservedQuantity: 0,
  }),
};

function makeFakeEvaluation(
  rawItems: Array<{ productId: string; quantity: number }>,
  promoCode: string | null,
  storeSettings: StoreSettings = DEFAULT_STORE_SETTINGS,
): CartEvaluationResult {
  const catalogMap = new Map<string, CatalogProductSummary>([
    [AGENDA_PRODUCT.id, AGENDA_PRODUCT],
    [CALENDRIER_DETAIL.id, CALENDRIER_DETAIL],
  ]);

  const lines: CartEvaluatedLine[] = [];
  for (const req of rawItems) {
    const p = catalogMap.get(req.productId);
    if (!p) continue;
    const cappedQty = Math.min(req.quantity, p.availability.availableForSale);
    const lineSubtotalCents = p.priceCents * cappedQty;
    const linePromoDiscountCents =
      promoCode === 'PARFUM10' ? Math.round((lineSubtotalCents * 1000) / 10000) : 0;
    lines.push({
      productId: p.id,
      slug: p.slug,
      sku: p.sku,
      title: p.title,
      unitPriceCents: p.priceCents,
      quantity: cappedQty,
      availableForSale: p.availability.availableForSale,
      wasQuantityAdjusted: cappedQty < req.quantity,
      saleMode: p.saleMode,
      shipWindow: p.availability.shipWindow,
      weightGrams: p.weightGrams,
      shippingFormat: p.shippingFormat,
      primaryImageUrl: p.primaryImage?.url ?? null,
      primaryImageAlt: p.title,
      lineSubtotalCents,
      lineAutoDiscountCents: 0,
      linePromoDiscountCents,
      lineTotalCents: lineSubtotalCents - linePromoDiscountCents,
    });
  }

  const subtotalCents = lines.reduce((s, l) => s + l.lineSubtotalCents, 0);
  const promoDiscountCents = lines.reduce((s, l) => s + l.linePromoDiscountCents, 0);
  const totalTtcCents = Math.max(0, subtotalCents - promoDiscountCents);
  const totalHtCents = storeSettings.vatEnabled
    ? Math.round((totalTtcCents * 10000) / (10000 + storeSettings.vatRateBps))
    : totalTtcCents;
  const vatCents = storeSettings.vatEnabled ? totalTtcCents - totalHtCents : 0;

  return {
    items: lines,
    totalQuantity: lines.reduce((s, l) => s + l.quantity, 0),
    totalWeightGrams: lines.reduce((s, l) => s + l.weightGrams * l.quantity, 0),
    subtotalCents,
    autoDiscountCents: 0,
    promoDiscountCents,
    totalDiscountCents: promoDiscountCents,
    totalTtcCents,
    totalHtCents,
    vatCents,
    vatEnabled: storeSettings.vatEnabled,
    vatRateBps: storeSettings.vatRateBps,
    vatMention: storeSettings.vatMention,
    appliedAutoCampaigns: [],
    appliedPromo:
      promoCode === 'PARFUM10' && lines.length > 0
        ? {
            id: 'promo-1',
            name: 'Bienvenue — 10 %',
            code: 'PARFUM10',
            scope: 'CART',
            discountType: 'PERCENT',
            discountValue: 1000,
            discountCents: promoDiscountCents,
          }
        : null,
    promoRejection: null,
    hasPreorderItems: lines.some((l) => l.saleMode === 'PREORDER'),
    isMixedPreorderCart:
      lines.some((l) => l.saleMode === 'PREORDER') &&
      lines.some((l) => l.saleMode === 'CLASSIC'),
    orderType: lines.some((l) => l.saleMode === 'PREORDER')
      ? lines.some((l) => l.saleMode === 'CLASSIC')
        ? 'MIXED'
        : 'PREORDER'
      : 'CLASSIC',
    preorderShipWindows: lines
      .map((l) => l.shipWindow)
      .filter((w): w is string => Boolean(w)),
    consolidatedShipWindow:
      lines
        .map((l) => l.shipWindow)
        .filter((w): w is string => Boolean(w))[0] ?? null,
    notices: [],
    evaluatedAt: '2026-11-27T12:00:00.000Z',
  };
}

describe('cart storage (pdc_cart_v1) & storefront cart UI (UX-DR21 / WCAG 2.2 AA)', () => {
  it('stores strictly { productId, quantity, promoCode? } in pdc_cart_v1 and ignores corrupted JSON', () => {
    expect(parseStoredCartJson('not-json')).toEqual({ items: [], promoCode: null });
    expect(parseStoredCartJson('{"items":[{"productId":"","quantity":2},{"productId":"a","quantity":0}]}')).toEqual({
      items: [],
      promoCode: null,
    });

    writeStoredCart({
      items: [{ productId: AGENDA_PRODUCT.id, quantity: 2 }],
      promoCode: ' parfum10 ',
    });
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(raw).not.toContain('price');
    expect(raw).not.toContain('3200');
    expect(readStoredCart()).toEqual({
      items: [{ productId: AGENDA_PRODUCT.id, quantity: 2 }],
      promoCode: 'PARFUM10',
    });
  });

  it('hides nav counter badges at 0, updates aria-label dynamically, and adds items from CarteProduit & GalerieFicheProduit', async () => {
    const recalculateAction: CartRecalculateAction = vi.fn(async (payload) => {
      const p = payload as { items: Array<{ productId: string; quantity: number }>; promoCode?: string | null };
      return actionOk(makeFakeEvaluation(p.items, p.promoCode ?? null));
    });

    const rootEl = await renderIntoDom(
      React.createElement(
        NotificationToastProvider,
        null,
        React.createElement(
          StorefrontShellProvider,
          { recalculateAction },
          React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
          React.createElement(BarreNavigationMobileBasse),
          React.createElement(CarteProduit, { product: AGENDA_PRODUCT }),
          React.createElement(GalerieFicheProduit, {
            product: CALENDRIER_DETAIL,
            storeSettings: DEFAULT_STORE_SETTINGS,
          }),
          React.createElement(TiroirPanier, { storeSettings: DEFAULT_STORE_SETTINGS }),
        ),
      ),
    );

    // At 0 items: badges hidden & aria-label = "Panier, 0 article"
    expect(rootEl.querySelectorAll('[data-cart-badge]')).toHaveLength(0);
    expect(rootEl.querySelector('header button[aria-label="Panier, 0 article"]')).not.toBeNull();
    expect(rootEl.querySelector('nav[aria-label="Navigation rapide mobile"] button[aria-label="Panier, 0 article"]')).not.toBeNull();

    // Click +1 on CarteProduit (PREORDER maxAvailable=2)
    const cardCta = rootEl.querySelector('[data-carte-produit] button') as HTMLButtonElement;
    await act(async () => {
      cardCta.click();
    });

    expect(document.body.textContent).toContain('Votre panier');
    expect(document.querySelectorAll('[data-toast-viewport="true"] [role="status"]')).toHaveLength(0);
    expect(rootEl.querySelector('[data-cart-badge="header"]')?.textContent).toBe('1');
    expect(rootEl.querySelector('[data-cart-badge="mobile"]')?.textContent).toBe('1');

    // Add 2 from GalerieFicheProduit -> mixed cart (PREORDER + CLASSIC)
    const incDetail = rootEl.querySelector('button[aria-label="Augmenter la quantité"]') as HTMLButtonElement;
    await act(async () => {
      incDetail.click();
    });
    const detailCta = rootEl.querySelector('[data-galerie-fiche-produit] button.rounded-full.w-full') as HTMLButtonElement;
    await act(async () => {
      detailCta.click();
    });

    expect(rootEl.querySelector('[data-cart-badge="header"]')?.textContent).toBe('3');
    expect(rootEl.querySelector('header button[aria-label="Panier, 3 articles"]')).not.toBeNull();

    // Mixed preorder notice renders full shipping window & consolidated shipping text
    const preorderNotice = document.querySelector('[data-cart-preorder-notice="true"]');
    expect(preorderNotice).not.toBeNull();
    expect(preorderNotice?.className).toContain('bg-[#FAF3E1]');
    expect(preorderNotice?.className).toContain('text-[#6E4F0E]');
    expect(preorderNotice?.textContent).toContain('Expédition estimée mi-décembre 2026');
    expect(preorderNotice?.textContent).toContain('consolidée');
    expect(
      document.querySelector('[data-cart-consolidated-ship-window="true"]')?.textContent,
    ).toContain('Expédition estimée mi-décembre 2026');
  });

  it('handles promo code apply/error/remove, VAT display, and keyboard focus transfer on removal & decrement to 0', async () => {
    writeStoredCart({
      items: [
        { productId: AGENDA_PRODUCT.id, quantity: 1 },
        { productId: CALENDRIER_DETAIL.id, quantity: 1 },
      ],
      promoCode: null,
    });

    const recalculateAction: CartRecalculateAction = vi.fn(async (payload) => {
      const p = payload as { items: Array<{ productId: string; quantity: number }>; promoCode?: string | null };
      return actionOk(makeFakeEvaluation(p.items, p.promoCode ?? null));
    });
    const applyPromoAction: CartApplyPromoAction = vi.fn(async (payload) => {
      const p = payload as { items: Array<{ productId: string; quantity: number }>; promoCode: string };
      if (p.promoCode === 'PARFUM10') {
        return actionOk(makeFakeEvaluation(p.items, 'PARFUM10'));
      }
      if (p.promoCode === 'QUOTA') {
        return actionError('RATE_LIMITED', 'Trop de tentatives. Merci de patienter.', { field: 'promoCode' });
      }
      return actionError('VALIDATION_ERROR', 'Ce code promotionnel est introuvable.', { field: 'promoCode' });
    });

    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        { recalculateAction, applyPromoAction },
        React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
        React.createElement(TiroirPanierVide, { storeSettings: DEFAULT_STORE_SETTINGS }),
      ),
    );

    // Wait for async mount hydration
    await act(async () => {
      await Promise.resolve();
    });

    // Open cart drawer
    const headerCart = rootEl.querySelector('header button[aria-label*="Panier"]') as HTMLButtonElement;
    await act(async () => {
      headerCart.click();
    });

    expect(document.querySelectorAll('[data-cart-line]')).toHaveLength(2);
    expect(document.body.textContent).toContain('Total net à payer');
    expect(document.body.textContent).toContain('TVA non applicable, art. 293 B du CGI');

    // Submit invalid promo code -> keeps typed value, shows #B91C1C error, subtotal unchanged
    const promoInput = document.querySelector('#cart-promo-code') as HTMLInputElement;
    const applyBtn = Array.from(document.querySelectorAll('button[type="submit"]')).find(
      (btn) => btn.textContent?.includes('Appliquer'),
    ) as HTMLButtonElement;

    const nativeInputSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set;
    await act(async () => {
      nativeInputSetter?.call(promoInput, 'INVALIDE');
      promoInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      applyBtn.click();
    });

    const errorEl = document.querySelector('[data-cart-promo-error="true"]');
    expect(errorEl?.textContent).toContain('introuvable');
    expect(errorEl?.className).toContain('text-[#B91C1C]');
    expect(promoInput.value).toBe('INVALIDE');
    expect(document.querySelector('[data-cart-subtotal="true"]')?.textContent).toContain('56,00');

    // Apply PARFUM10 -> shows discount row & Retirer button >= 44px
    await act(async () => {
      nativeInputSetter?.call(promoInput, 'parfum10');
      promoInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      applyBtn.click();
    });

    expect(document.querySelector('[data-cart-applied-promo="PARFUM10"]')).not.toBeNull();
    expect(document.querySelector('[data-cart-total-ttc="true"]')?.textContent).toContain('50,40');
    const removePromoBtn = document.querySelector(
      'button[aria-label="Retirer le code promo PARFUM10"]',
    ) as HTMLButtonElement;
    expect(removePromoBtn.className).toContain('min-h-[44px]');
    expect(removePromoBtn.className).toContain('min-w-[44px]');

    // Remove first item -> focus moves to next item's link
    const removeFirstBtn = document.querySelector(
      `button[aria-label="Supprimer ${AGENDA_PRODUCT.title} du panier"]`,
    ) as HTMLButtonElement;
    expect(removeFirstBtn.className).toContain('min-h-[44px]');
    expect(removeFirstBtn.className).toContain('min-w-[44px]');
    await act(async () => {
      removeFirstBtn.click();
    });

    expect(document.querySelectorAll('[data-cart-line]')).toHaveLength(1);
    const remainingLink = document.querySelector(
      `[data-cart-line="${CALENDRIER_DETAIL.slug}"] a`,
    ) as HTMLAnchorElement;
    expect(document.activeElement).toBe(remainingLink);

    // Decrement remaining item from 1 -> 0 -> focus moves to empty state CTA
    const decRemainingBtn = document.querySelector(
      `button[aria-label="Retirer ${CALENDRIER_DETAIL.title} du panier"]`,
    ) as HTMLButtonElement;
    await act(async () => {
      decRemainingBtn.click();
    });

    expect(document.querySelector('[data-cart-empty-state="true"]')).not.toBeNull();
    const emptyCta = document.querySelector(
      '#storefront-cart-drawer a[href="/collections/toutes"]',
    ) as HTMLAnchorElement;
    expect(document.activeElement).toBe(emptyCta);
  });

  it('renders HT + TVA = TTC breakdown when vatEnabled is true', async () => {
    const vatSettings: StoreSettings = {
      ...DEFAULT_STORE_SETTINGS,
      vatEnabled: true,
      vatRateBps: 2000,
      vatMention: 'TVA 20 % incluse',
    };

    writeStoredCart({
      items: [{ productId: AGENDA_PRODUCT.id, quantity: 1 }],
      promoCode: null,
    });

    const recalculateAction: CartRecalculateAction = vi.fn(async (payload) => {
      const p = payload as { items: Array<{ productId: string; quantity: number }>; promoCode?: string | null };
      return actionOk(makeFakeEvaluation(p.items, p.promoCode ?? null, vatSettings));
    });

    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        { recalculateAction },
        React.createElement(BarreNavigationVitrine, { storeSettings: vatSettings }),
        React.createElement(TiroirPanier, { storeSettings: vatSettings }),
      ),
    );

    await act(async () => {
      await Promise.resolve();
    });

    const headerCart = rootEl.querySelector('header button[aria-label*="Panier"]') as HTMLButtonElement;
    await act(async () => {
      headerCart.click();
    });

    expect(document.querySelector('[data-cart-total-ht="true"]')?.textContent).toContain('26,67');
    expect(document.querySelector('[data-cart-vat="true"]')?.textContent).toContain('5,33');
    expect(document.querySelector('[data-cart-total-ttc="true"]')?.textContent).toContain('32,00');
  });

  it('preserves local pdc_cart_v1 and shows calm retry alert on network failure', async () => {
    writeStoredCart({
      items: [{ productId: AGENDA_PRODUCT.id, quantity: 1 }],
      promoCode: null,
    });

    const failingAction: CartRecalculateAction = vi
      .fn()
      .mockRejectedValue(new Error('Network down'));

    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        { recalculateAction: failingAction },
        React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
        React.createElement(TiroirPanier, { storeSettings: DEFAULT_STORE_SETTINGS }),
      ),
    );

    await act(async () => {
      await Promise.resolve();
    });

    const headerCart = rootEl.querySelector('header button[aria-label*="Panier"]') as HTMLButtonElement;
    await act(async () => {
      headerCart.click();
    });

    expect(document.querySelector('[data-cart-network-error="true"]')).not.toBeNull();
    expect(readStoredCart().items).toEqual([{ productId: AGENDA_PRODUCT.id, quantity: 1 }]);
  });

  it('filters >128-char productIds and caps >50 items in parseStoredCartJson and writeStoredCart', () => {
    const longId = 'a'.repeat(129);
    const items60 = Array.from({ length: 60 }, (_, idx) => ({
      productId: `prod-${idx}`,
      quantity: 1,
    }));

    const parsed = parseStoredCartJson(
      JSON.stringify({
        items: [{ productId: longId, quantity: 2 }, ...items60],
        promoCode: 'parfum10',
      }),
    );
    expect(parsed.items).toHaveLength(50);
    expect(parsed.items.some((i) => i.productId === longId)).toBe(false);

    writeStoredCart({
      items: [{ productId: longId, quantity: 2 }, ...items60],
      promoCode: 'parfum10',
    });
    const stored = readStoredCart();
    expect(stored.items).toHaveLength(50);
    expect(stored.items.some((i) => i.productId === longId)).toBe(false);
  });

  it('covers drawer +/- stepper, stock ceiling no-op, QUOTA error, RATE_LIMITED reload recovery, removePromoCode, thumbnail onError, and Réessayer fallback', async () => {
    writeStoredCart({
      items: [{ productId: AGENDA_PRODUCT.id, quantity: 1 }],
      promoCode: 'OLD_CODE',
    });

    let failFirstRetry = false;
    const recalculateAction: CartRecalculateAction = vi.fn(async (payload) => {
      const p = payload as { items: Array<{ productId: string; quantity: number }>; promoCode?: string | null };
      if (p.promoCode === 'OLD_CODE') {
        return actionError('RATE_LIMITED', 'Quota promo atteint.');
      }
      if (failFirstRetry) {
        failFirstRetry = false;
        return actionError('INTERNAL_ERROR', 'Erreur temporaire.');
      }
      return actionOk(makeFakeEvaluation(p.items, p.promoCode ?? null));
    });

    const applyPromoAction: CartApplyPromoAction = vi.fn(async (payload) => {
      const p = payload as { items: Array<{ productId: string; quantity: number }>; promoCode: string };
      if (p.promoCode === 'QUOTA') {
        return actionError('RATE_LIMITED', 'Trop de tentatives. Merci de patienter.', {
          field: 'promoCode',
        });
      }
      return actionOk(makeFakeEvaluation(p.items, p.promoCode));
    });

    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        { recalculateAction, applyPromoAction },
        React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
        React.createElement(TiroirPanier, { storeSettings: DEFAULT_STORE_SETTINGS }),
      ),
    );

    // Mount hydration hits RATE_LIMITED for OLD_CODE, then immediately recovers cart without promo while keeping error & input
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const headerCart = rootEl.querySelector('header button[aria-label*="Panier"]') as HTMLButtonElement;
    await act(async () => {
      headerCart.click();
    });

    expect(document.querySelector('[data-cart-line="agenda-2027-essentiel"]')).not.toBeNull();
    expect(document.querySelector('[data-cart-promo-error="true"]')?.textContent).toContain('Quota promo atteint');
    expect((document.querySelector('#cart-promo-code') as HTMLInputElement).value).toBe('OLD_CODE');

    // Thumbnail onError falls back to PDC placeholder
    const thumbImg = document.querySelector('[data-cart-line="agenda-2027-essentiel"] img') as HTMLImageElement;
    await act(async () => {
      thumbImg.dispatchEvent(new Event('error'));
    });
    expect(document.querySelector('[data-cart-line="agenda-2027-essentiel"] img')).toBeNull();
    expect(document.querySelector('[data-cart-line="agenda-2027-essentiel"]')?.textContent).toContain('PDC');

    // Stepper + increments to 2 (maxAvailable=2), second + at ceiling does NOT trigger extra recalculateAction
    const incBtn = document.querySelector(
      `button[aria-label="Augmenter la quantité de ${AGENDA_PRODUCT.title}"]`,
    ) as HTMLButtonElement;
    await act(async () => {
      incBtn.click();
    });
    expect(document.querySelector('[data-cart-line-qty="agenda-2027-essentiel"]')?.textContent).toBe('2');

    const callCountBeforeCeiling = (recalculateAction as ReturnType<typeof vi.fn>).mock.calls.length;
    await act(async () => {
      incBtn.click();
    });
    expect((recalculateAction as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callCountBeforeCeiling);
    expect(document.querySelector('[data-cart-stock-notice="true"]')?.textContent).toContain('Quantité maximale');

    // Stepper - decrements from 2 to 1 and clears stockLimitNotice
    const decBtn = document.querySelector(
      `button[aria-label="Diminuer la quantité de ${AGENDA_PRODUCT.title}"]`,
    ) as HTMLButtonElement;
    await act(async () => {
      decBtn.click();
    });
    expect(document.querySelector('[data-cart-line-qty="agenda-2027-essentiel"]')?.textContent).toBe('1');
    expect(document.querySelector('[data-cart-stock-notice="true"]')?.textContent).toBe('');

    // QUOTA code shows RATE_LIMITED error inline
    const promoInput = document.querySelector('#cart-promo-code') as HTMLInputElement;
    const nativeInputSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set;
    const applyBtn = Array.from(document.querySelectorAll('button[type="submit"]')).find(
      (btn) => btn.textContent?.includes('Appliquer'),
    ) as HTMLButtonElement;

    await act(async () => {
      nativeInputSetter?.call(promoInput, 'QUOTA');
      promoInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      applyBtn.click();
    });
    expect(document.querySelector('[data-cart-promo-error="true"]')?.textContent).toContain('Trop de tentatives');

    // Apply PARFUM10 then removePromoCode
    await act(async () => {
      nativeInputSetter?.call(promoInput, 'PARFUM10');
      promoInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      applyBtn.click();
    });
    expect(document.querySelector('[data-cart-applied-promo="PARFUM10"]')).not.toBeNull();

    const removePromoBtn = document.querySelector(
      'button[aria-label="Retirer le code promo PARFUM10"]',
    ) as HTMLButtonElement;
    await act(async () => {
      removePromoBtn.click();
    });
    expect(document.querySelector('[data-cart-applied-promo="PARFUM10"]')).toBeNull();

    // Unhydrated fallback + Réessayer recovery when initial recalculate fails
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    container?.remove();
    container = null;

    writeStoredCart({ items: [{ productId: AGENDA_PRODUCT.id, quantity: 1 }], promoCode: null });
    failFirstRetry = true;
    const root2 = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        { recalculateAction },
        React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
        React.createElement(TiroirPanier, { storeSettings: DEFAULT_STORE_SETTINGS }),
      ),
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      (root2.querySelector('header button[aria-label*="Panier"]') as HTMLButtonElement).click();
    });
    expect(document.querySelector('[data-cart-unhydrated-fallback="true"]')).not.toBeNull();
    const retryBtn = document.querySelector('[data-cart-network-error="true"] button') as HTMLButtonElement;
    await act(async () => {
      retryBtn.click();
    });
    expect(document.querySelector('[data-cart-line="agenda-2027-essentiel"]')).not.toBeNull();
  });

  it('displays consolidatedShipWindow and frames earlier secondary windows without duplicating the latest window on a multi-window MIXED cart', async () => {
    const earlyWindow = 'Expédition estimée mi-décembre 2026';
    const lateWindow = 'Expédition estimée fin janvier 2027';
    writeStoredCart({
      items: [
        { productId: AGENDA_PRODUCT.id, quantity: 1 },
        { productId: CALENDRIER_DETAIL.id, quantity: 1 },
      ],
      promoCode: null,
    });

    const baseEval = makeFakeEvaluation(
      [
        { productId: AGENDA_PRODUCT.id, quantity: 1 },
        { productId: CALENDRIER_DETAIL.id, quantity: 1 },
      ],
      null,
    );
    const multiWindowEval: CartEvaluationResult = {
      ...baseEval,
      isMixedPreorderCart: true,
      orderType: 'MIXED',
      preorderShipWindows: [earlyWindow, lateWindow],
      consolidatedShipWindow: lateWindow,
    };

    const recalculateAction: CartRecalculateAction = vi.fn(async () =>
      actionOk(multiWindowEval),
    );

    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        { recalculateAction },
        React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
        React.createElement(TiroirPanier, { storeSettings: DEFAULT_STORE_SETTINGS }),
      ),
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      (rootEl.querySelector('header button[aria-label*="Panier"]') as HTMLButtonElement).click();
    });

    const notice = document.querySelector('[data-cart-preorder-notice="true"]');
    expect(notice).not.toBeNull();
    const consolidatedEl = notice?.querySelector('[data-cart-consolidated-ship-window="true"]');
    expect(consolidatedEl?.textContent).toBe(`Expédition groupée prévue : ${lateWindow}`);
    expect(notice?.textContent).toContain(`Fenêtre incluse dans l’envoi groupé : ${earlyWindow}`);
    expect(notice?.textContent?.split(lateWindow).length).toBe(2);
  });
});
