// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationToastProvider } from '@/components/storefront/notification-toast';
import {
  TunnelCheckout,
  type QuoteCheckoutShippingAction,
  type RecalculateCheckoutCartAction,
} from '@/components/checkout/tunnel-checkout';
import { actionError, actionOk } from '@/lib/action-result';
import { CART_STORAGE_KEY, writeStoredCart } from '@/lib/cart-storage';
import type {
  CartEvaluationResult,
  CheckoutShippingQuote,
  ShippingOptionQuote,
} from '@/modules/pricing-shipping';
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from '@/modules/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockRouter = { replace: mockReplace, push: mockPush };

vi.mock('next/navigation', () => ({
  usePathname: () => '/commande',
  useRouter: () => mockRouter,
}));

let mountedRoot: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  window.localStorage.clear();
  mockReplace.mockReset();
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

async function renderCheckout(
  element: React.ReactElement,
): Promise<HTMLDivElement> {
  const div = document.createElement('div');
  document.body.appendChild(div);
  container = div;
  mountedRoot = createRoot(div);
  await act(async () => {
    mountedRoot?.render(
      <NotificationToastProvider>{element}</NotificationToastProvider>,
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
  return div;
}

const SAMPLE_CART: CartEvaluationResult = {
  items: [
    {
      productId: '11111111-1111-4111-8111-111111111111',
      slug: 'agenda-2027-essentiel',
      sku: 'PDC-2027-AG-001',
      title: 'Agenda 2027 — L’Essentiel',
      unitPriceCents: 3200,
      quantity: 1,
      availableForSale: 10,
      wasQuantityAdjusted: false,
      saleMode: 'PREORDER',
      shipWindow: 'Expédition estimée mi-décembre 2026',
      weightGrams: 420,
      shippingFormat: 'STANDARD',
      primaryImageUrl: null,
      primaryImageAlt: 'Agenda',
      lineSubtotalCents: 3200,
      lineAutoDiscountCents: 0,
      linePromoDiscountCents: 0,
      lineTotalCents: 3200,
    },
  ],
  totalQuantity: 1,
  totalWeightGrams: 420,
  subtotalCents: 3200,
  autoDiscountCents: 0,
  promoDiscountCents: 0,
  totalDiscountCents: 0,
  totalTtcCents: 3200,
  totalHtCents: 3200,
  vatCents: 0,
  vatEnabled: false,
  vatRateBps: 0,
  vatMention: DEFAULT_STORE_SETTINGS.vatMention,
  appliedAutoCampaigns: [],
  appliedPromo: null,
  promoRejection: null,
  hasPreorderItems: true,
  isMixedPreorderCart: false,
  orderType: 'PREORDER',
  preorderShipWindows: ['Expédition estimée mi-décembre 2026'],
  consolidatedShipWindow: 'Expédition estimée mi-décembre 2026',
  notices: [],
  evaluatedAt: '2026-11-28T10:00:00.000Z',
};

const DROM_OPTION: ShippingOptionQuote = {
  rateId: 'rate-drom-1',
  zoneId: 'zone-drom',
  zoneCode: 'DROM_971_976',
  zoneName: 'DROM',
  carrierMethod: 'HOME_TRACKED',
  label: 'Colissimo Outre-Mer Suivi',
  estimatedDaysLabel: '5 à 10 jours ouvrés',
  formatApplied: 'STANDARD',
  baseShippingCents: 1290,
  effectiveCarrierCents: 1290,
  isFreeShipping: false,
  freeShippingThresholdCents: null,
  customsMode: 'AT_ARRIVAL',
  customsSurchargeCents: 0,
  customsNotice:
    "Des droits d'octroi de mer peuvent s'appliquer à l'arrivée.",
  shippingTotalCents: 1290,
  hideCarrierAddress: false,
  pickupDistrict: null,
  pickupInstructions: null,
  requiresRelayPoint: false,
};

const RELAY_OPTION: ShippingOptionQuote = {
  rateId: 'rate-relay-1',
  zoneId: 'zone-fr',
  zoneCode: 'FR_METRO',
  zoneName: 'France métropolitaine',
  carrierMethod: 'RELAY_POINT',
  label: 'Point Relais',
  estimatedDaysLabel: '3 à 5 jours ouvrés',
  formatApplied: 'STANDARD',
  baseShippingCents: 390,
  effectiveCarrierCents: 390,
  isFreeShipping: false,
  freeShippingThresholdCents: 6000,
  customsMode: 'NONE',
  customsSurchargeCents: 0,
  customsNotice: null,
  shippingTotalCents: 390,
  hideCarrierAddress: false,
  pickupDistrict: null,
  pickupInstructions: null,
  requiresRelayPoint: true,
};

const TOULOUSE_OPTION: ShippingOptionQuote = {
  rateId: 'rate-toulouse-1',
  zoneId: 'zone-toulouse',
  zoneCode: 'LOCAL_TOULOUSE',
  zoneName: "Retrait à l'atelier — Toulouse",
  carrierMethod: 'LOCAL_PICKUP',
  label: "Retrait à l'atelier — Toulouse",
  estimatedDaysLabel: 'Disponible sous 24 à 48 h ouvrées',
  formatApplied: 'STANDARD',
  baseShippingCents: 0,
  effectiveCarrierCents: 0,
  isFreeShipping: true,
  freeShippingThresholdCents: 0,
  customsMode: 'NONE',
  customsSurchargeCents: 0,
  customsNotice: null,
  shippingTotalCents: 0,
  hideCarrierAddress: true,
  pickupDistrict: 'Quartier Saint-Cyprien, Toulouse (31300)',
  pickupInstructions:
    "L'adresse exacte et les consignes sont communiquées après confirmation.",
  requiresRelayPoint: false,
};

function makeQuote(
  options: ShippingOptionQuote[],
  selected: ShippingOptionQuote,
  overrides: Partial<CheckoutShippingQuote> = {},
): CheckoutShippingQuote {
  const totalTtcCents = SAMPLE_CART.totalTtcCents + selected.shippingTotalCents;
  return {
    cart: SAMPLE_CART,
    destinationCountryCode: 'FR',
    destinationPostalCode: '97400',
    routedZoneCode: selected.zoneCode === 'LOCAL_TOULOUSE' ? 'DROM_971_976' : selected.zoneCode,
    totalWeightGrams: 420,
    maxFormat: 'STANDARD',
    availableOptions: options,
    selectedOption: selected,
    unavailableNotices: [],
    subtotalCents: SAMPLE_CART.subtotalCents,
    totalDiscountCents: 0,
    discountedSubtotalCents: SAMPLE_CART.totalTtcCents,
    shippingCents: selected.effectiveCarrierCents,
    customsSurchargeCents: selected.customsSurchargeCents,
    shippingTotalCents: selected.shippingTotalCents,
    totalTtcCents,
    totalHtCents: totalTtcCents,
    vatCents: 0,
    vatEnabled: false,
    vatRateBps: 0,
    vatMention: DEFAULT_STORE_SETTINGS.vatMention,
    evaluatedAt: '2026-11-28T10:00:00.000Z',
    ...overrides,
  };
}

function setNativeInputValue(
  el: HTMLInputElement | HTMLSelectElement,
  value: string,
) {
  const prototype =
    el instanceof HTMLSelectElement
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Story 2.1 — Checkout UI (TunnelCheckout, SelecteurLivraison, CheckoutSummary)', () => {
  it('redirects to /collections/toutes with calm toast and zero empty tunnel when pdc_cart_v1 is empty', async () => {
    const recalculate = vi.fn<RecalculateCheckoutCartAction>();
    const quoteAction = vi.fn<QuoteCheckoutShippingAction>();

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
      />,
    );

    expect(mockReplace).toHaveBeenCalledWith('/collections/toutes');
    expect(recalculate).not.toHaveBeenCalled();
    expect(root.querySelector('[data-checkout-step]')).toBeNull();
    expect(root.textContent).toContain('Votre panier est vide');
  });

  it('redirects and clears localStorage when server returns 0 purchasable items', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });
    const recalculate = vi.fn<RecalculateCheckoutCartAction>().mockResolvedValue(
      actionOk({
        ...SAMPLE_CART,
        items: [],
        totalQuantity: 0,
        totalWeightGrams: 0,
        subtotalCents: 0,
        totalTtcCents: 0,
        totalHtCents: 0,
        notices: ['Cet article n’est plus disponible.'],
      }),
    );

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={vi.fn()}
      />,
    );

    expect(mockReplace).toHaveBeenCalledWith('/collections/toutes');
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
    expect(root.querySelector('[data-checkout-step]')).toBeNull();
  });

  it('preserves user inputs, shows inline #B91C1C error on invalid Step 1 submit, and moves focus cleanly across steps 1 -> 2 -> 3', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const recalculate = vi
      .fn<RecalculateCheckoutCartAction>()
      .mockResolvedValue(actionOk(SAMPLE_CART));

    const quoteAction = vi
      .fn<QuoteCheckoutShippingAction>()
      .mockImplementation(async (raw) => {
        const payload = raw as { selectedZoneCode?: string | null };
        if (payload.selectedZoneCode === 'LOCAL_TOULOUSE') {
          return actionOk(
            makeQuote([DROM_OPTION, TOULOUSE_OPTION], TOULOUSE_OPTION),
          );
        }
        return actionOk(
          makeQuote([DROM_OPTION, TOULOUSE_OPTION], DROM_OPTION, {
            unavailableNotices: ['Point Relais indisponible pour cette zone.'],
          }),
        );
      });

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
      />,
    );

    const emailInput = root.querySelector('#checkout-email') as HTMLInputElement;
    const firstNameInput = root.querySelector(
      '#checkout-first-name',
    ) as HTMLInputElement;
    const lastNameInput = root.querySelector(
      '#checkout-last-name',
    ) as HTMLInputElement;
    const line1Input = root.querySelector(
      '#checkout-address-line1',
    ) as HTMLInputElement;
    const postalInput = root.querySelector(
      '#checkout-postal-code',
    ) as HTMLInputElement;
    const cityInput = root.querySelector('#checkout-city') as HTMLInputElement;

    expect(emailInput.getAttribute('autocomplete')).toBe('email');
    expect(postalInput.getAttribute('autocomplete')).toBe('postal-code');

    // Fill with invalid postal code ("974") and submit -> preserves all inputs, focuses postalCode
    await act(async () => {
      setNativeInputValue(emailInput, 'claire@parfumduciel.fr');
      setNativeInputValue(firstNameInput, 'Claire');
      setNativeInputValue(lastNameInput, 'Dupont');
      setNativeInputValue(line1Input, '12 rue des Lilas');
      setNativeInputValue(postalInput, '974');
      setNativeInputValue(cityInput, 'Saint-Denis');
    });

    const form = root.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(postalInput.getAttribute('aria-invalid')).toBe('true');
    expect(postalInput.value).toBe('974');
    expect(emailInput.value).toBe('claire@parfumduciel.fr');
    expect(document.activeElement).toBe(postalInput);
    expect(root.querySelector('[data-checkout-step="1"]')).not.toBeNull();

    // Fix postal code to 97400 -> moves to step 2 and focuses step 2 <h2>
    await act(async () => {
      setNativeInputValue(postalInput, '97400');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    const step2Heading = root.querySelector('#checkout-step-2-heading');
    expect(step2Heading).not.toBeNull();
    expect(document.activeElement).toBe(step2Heading);
    expect(root.querySelector('[aria-current="step"]')?.textContent).toContain(
      '2. Livraison',
    );
    expect(root.querySelector('[data-customs-notice="true"]')?.textContent).toContain(
      'octroi de mer',
    );
    expect(
      root.querySelector('[data-shipping-live-region="true"]')?.textContent,
    ).toContain('Point Relais indisponible');

    // Switch to Retrait Toulouse -> shipping becomes 0,00 €, carrier address hidden, district displayed
    const toulouseRadio = root.querySelector(
      '[data-shipping-option="LOCAL_TOULOUSE"]',
    ) as HTMLElement;
    await act(async () => {
      toulouseRadio.click();
      await Promise.resolve();
    });

    expect(
      root.querySelector('[data-toulouse-pickup-details="true"]')?.textContent,
    ).toContain('Quartier Saint-Cyprien');
    expect(root.querySelector('[data-carrier-address-summary]')).toBeNull();
    expect(
      root.querySelector('[data-checkout-total-ttc="true"]')?.textContent,
    ).toContain('32,00');

    // Switch back to DROM and continue to Step 3 -> focus moves to <h2> step 3 and customs notice persists
    const dromRadio = root.querySelector(
      '[data-shipping-option="DROM_971_976"]',
    ) as HTMLElement;
    await act(async () => {
      dromRadio.click();
      await Promise.resolve();
    });

    const step2Continue = Array.from(root.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Continuer vers le récapitulatif'),
    )!;
    await act(async () => {
      step2Continue.click();
      await Promise.resolve();
    });

    const step3Heading = root.querySelector('#checkout-step-3-heading');
    expect(step3Heading).not.toBeNull();
    expect(document.activeElement).toBe(step3Heading);
    expect(root.querySelector('[aria-current="step"]')?.textContent).toContain(
      '3. Récapitulatif',
    );
    expect(root.querySelector('[data-customs-notice="true"]')?.textContent).toContain(
      'octroi de mer',
    );
    expect(
      root.querySelector('[data-checkout-total-ttc="true"]')?.textContent,
    ).toContain('44,90');
  });

  it('requires Point Relais field for RELAY_POINT and renders HT + TVA = TTC when vat_enabled=true', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const vatSettings: StoreSettings = {
      ...DEFAULT_STORE_SETTINGS,
      vatEnabled: true,
      vatRateBps: 2000,
      vatMention: 'TVA 20 % incluse',
    };

    const recalculate = vi.fn<RecalculateCheckoutCartAction>().mockResolvedValue(
      actionOk({
        ...SAMPLE_CART,
        vatEnabled: true,
        vatRateBps: 2000,
        totalHtCents: 2667,
        vatCents: 533,
      }),
    );

    const quoteAction = vi.fn<QuoteCheckoutShippingAction>().mockResolvedValue(
      actionOk(
        makeQuote([RELAY_OPTION], RELAY_OPTION, {
          destinationPostalCode: '75001',
          vatEnabled: true,
          vatRateBps: 2000,
          totalTtcCents: 3590,
          totalHtCents: 2992,
          vatCents: 598,
        }),
      ),
    );

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={vatSettings}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
      />,
    );

    await act(async () => {
      setNativeInputValue(
        root.querySelector('#checkout-email') as HTMLInputElement,
        'claire@exemple.fr',
      );
      setNativeInputValue(
        root.querySelector('#checkout-first-name') as HTMLInputElement,
        'Claire',
      );
      setNativeInputValue(
        root.querySelector('#checkout-last-name') as HTMLInputElement,
        'Dupont',
      );
      setNativeInputValue(
        root.querySelector('#checkout-address-line1') as HTMLInputElement,
        '10 rue de Rivoli',
      );
      setNativeInputValue(
        root.querySelector('#checkout-postal-code') as HTMLInputElement,
        '75001',
      );
      setNativeInputValue(
        root.querySelector('#checkout-city') as HTMLInputElement,
        'Paris',
      );
    });

    await act(async () => {
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    const relayInput = root.querySelector(
      '[data-relay-point-input="true"]',
    ) as HTMLInputElement;
    expect(relayInput).not.toBeNull();

    const step2Continue = Array.from(root.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Continuer vers le récapitulatif'),
    )!;
    await act(async () => {
      step2Continue.click();
    });

    expect(relayInput.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(relayInput);

    await act(async () => {
      setNativeInputValue(relayInput, 'Relais Rivoli Presse');
    });
    await act(async () => {
      step2Continue.click();
    });

    expect(root.querySelector('#checkout-step-3-heading')).not.toBeNull();
    expect(root.textContent).toContain('Relais Rivoli Presse');
    expect(root.querySelector('[data-checkout-total-ht="true"]')?.textContent).toContain(
      '29,92',
    );
    expect(root.querySelector('[data-checkout-vat="true"]')?.textContent).toContain(
      '5,98',
    );
    expect(root.querySelector('[data-checkout-total-ttc="true"]')?.textContent).toContain(
      '35,90',
    );
  });

  it('shows network alert with Réessayer button and recovers without clearing pdc_cart_v1', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const recalculate = vi
      .fn<RecalculateCheckoutCartAction>()
      .mockResolvedValueOnce(
        actionError('INTERNAL_ERROR', 'Erreur réseau simulée.'),
      )
      .mockResolvedValueOnce(actionOk(SAMPLE_CART));

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={vi.fn()}
      />,
    );

    const alert = root.querySelector('[data-checkout-network-error="true"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Erreur réseau simulée');
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).not.toBeNull();

    const retryBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Réessayer'),
    )!;
    await act(async () => {
      retryBtn.click();
      await Promise.resolve();
    });

    expect(root.querySelector('[data-checkout-step="1"]')).not.toBeNull();
  });

  it('recovers from RATE_LIMITED promo during initial hydration, renders cart.notices, and renders empty shipping options + Indisponible when selectedOption is null', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: 'PARFUM10',
    });

    const recalculate = vi
      .fn<RecalculateCheckoutCartAction>()
      .mockResolvedValueOnce(
        actionError('RATE_LIMITED', 'Trop de tentatives promo.'),
      )
      .mockResolvedValueOnce(
        actionOk({
          ...SAMPLE_CART,
          notices: ['Quantité ajustée au maximum disponible.'],
        }),
      );

    const quoteAction = vi.fn<QuoteCheckoutShippingAction>().mockResolvedValue(
      actionOk({
        ...makeQuote([], DROM_OPTION),
        availableOptions: [],
        selectedOption: null,
        unavailableNotices: ['Destination momentanément indisponible.'],
        shippingCents: 0,
        customsSurchargeCents: 0,
        shippingTotalCents: 0,
        totalTtcCents: SAMPLE_CART.totalTtcCents,
        totalHtCents: SAMPLE_CART.totalTtcCents,
      }),
    );

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
      />,
    );

    expect(recalculate).toHaveBeenCalledTimes(2);
    expect(recalculate).toHaveBeenNthCalledWith(2, {
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).not.toContain(
      'PARFUM10',
    );
    expect(
      root.querySelector('[data-checkout-cart-notices="true"]')?.textContent,
    ).toContain('Quantité ajustée au maximum disponible.');

    await act(async () => {
      setNativeInputValue(
        root.querySelector('#checkout-email') as HTMLInputElement,
        'claire@exemple.fr',
      );
      setNativeInputValue(
        root.querySelector('#checkout-first-name') as HTMLInputElement,
        'Claire',
      );
      setNativeInputValue(
        root.querySelector('#checkout-last-name') as HTMLInputElement,
        'Dupont',
      );
      setNativeInputValue(
        root.querySelector('#checkout-address-line1') as HTMLInputElement,
        '10 rue de Rivoli',
      );
      setNativeInputValue(
        root.querySelector('#checkout-postal-code') as HTMLInputElement,
        '75001',
      );
      setNativeInputValue(
        root.querySelector('#checkout-city') as HTMLInputElement,
        'Paris',
      );
    });

    await act(async () => {
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(
      root.querySelector('[data-shipping-empty-options="true"]'),
    ).not.toBeNull();
    expect(
      root.querySelector('[data-checkout-shipping-cost="true"]')?.textContent,
    ).toContain('Indisponible');
  });

  it('validates distinct billing fields with aria-describedby, renders FR_METRO franco & SURCHARGE_INCLUDED, resets selection on Step 1 resubmit, and prevents stale concurrent quote overwrites', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const francoOption: ShippingOptionQuote = {
      ...RELAY_OPTION,
      rateId: 'rate-fr-franco',
      carrierMethod: 'HOME_STANDARD',
      label: 'Colissimo Domicile',
      requiresRelayPoint: false,
      effectiveCarrierCents: 0,
      isFreeShipping: true,
      shippingTotalCents: 0,
    };

    const mauriceOption: ShippingOptionQuote = {
      rateId: 'rate-mu-1',
      zoneId: 'zone-mu',
      zoneCode: 'INTL_MAURICE_MADAGASCAR',
      zoneName: 'Île Maurice & Madagascar',
      carrierMethod: 'HOME_TRACKED',
      label: 'Colissimo International Suivi',
      estimatedDaysLabel: '7 à 14 jours ouvrés',
      formatApplied: 'STANDARD',
      baseShippingCents: 1890,
      effectiveCarrierCents: 1890,
      isFreeShipping: false,
      freeShippingThresholdCents: null,
      customsMode: 'SURCHARGE_INCLUDED',
      customsSurchargeCents: 450,
      customsNotice:
        "Un forfait de formalités douanières export de 4,50 € est inclus dans les frais d'expédition.",
      shippingTotalCents: 2340,
      hideCarrierAddress: false,
      pickupDistrict: null,
      pickupInstructions: null,
      requiresRelayPoint: false,
    };

    const recalculate = vi
      .fn<RecalculateCheckoutCartAction>()
      .mockResolvedValue(actionOk(SAMPLE_CART));

    let resolveSlowQuote: ((val: ReturnType<typeof actionOk<CheckoutShippingQuote>>) => void) | null = null;
    const quoteAction = vi
      .fn<QuoteCheckoutShippingAction>()
      // 1. Step 1 -> Step 2 (FR_METRO franco)
      .mockResolvedValueOnce(
        actionOk(makeQuote([francoOption, TOULOUSE_OPTION], francoOption)),
      )
      // 2. Step 1 retry after failure
      .mockRejectedValueOnce(new Error('Network fail'))
      // 3. Step 1 -> Step 2 after retry (maurice option)
      .mockResolvedValueOnce(
        actionOk(
          makeQuote([mauriceOption, TOULOUSE_OPTION], mauriceOption, {
            destinationCountryCode: 'MU',
            destinationPostalCode: '11201',
          }),
        ),
      )
      // 4. Slow concurrent click on Toulouse
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSlowQuote = resolve;
          }),
      )
      // 5. Newer click on Maurice
      .mockResolvedValueOnce(
        actionOk(
          makeQuote([mauriceOption, TOULOUSE_OPTION], mauriceOption, {
            destinationCountryCode: 'MU',
            destinationPostalCode: '11201',
          }),
        ),
      );

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
      />,
    );

    // Fill Step 1 and enable distinct billing
    await act(async () => {
      setNativeInputValue(
        root.querySelector('#checkout-email') as HTMLInputElement,
        'claire@exemple.fr',
      );
      setNativeInputValue(
        root.querySelector('#checkout-first-name') as HTMLInputElement,
        'Claire',
      );
      setNativeInputValue(
        root.querySelector('#checkout-last-name') as HTMLInputElement,
        'Dupont',
      );
      setNativeInputValue(
        root.querySelector('#checkout-address-line1') as HTMLInputElement,
        '10 rue de Rivoli',
      );
      setNativeInputValue(
        root.querySelector('#checkout-postal-code') as HTMLInputElement,
        '75001',
      );
      setNativeInputValue(
        root.querySelector('#checkout-city') as HTMLInputElement,
        'Paris',
      );
      (
        root.querySelector('input[type="checkbox"]') as HTMLInputElement
      ).click();
    });

    const billingName = root.querySelector(
      '#checkout-billing-fullname',
    ) as HTMLInputElement;
    expect(billingName.getAttribute('aria-required')).toBe('true');

    // Submit with empty distinct billing -> inline error + aria-describedby + focus
    await act(async () => {
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(billingName.getAttribute('aria-invalid')).toBe('true');
    expect(billingName.getAttribute('aria-describedby')).toBe(
      'checkout-billing-fullname-error',
    );
    expect(
      root.querySelector('#checkout-billing-fullname-error')?.textContent,
    ).toContain('nom de facturation');
    expect(document.activeElement).toBe(billingName);

    // Complete distinct billing and submit -> Step 2 shows 0,00 € (Franco)
    await act(async () => {
      setNativeInputValue(billingName, 'Atelier PDC SARL');
      setNativeInputValue(
        root.querySelector('#checkout-billing-line1') as HTMLInputElement,
        '5 place du Capitole',
      );
      setNativeInputValue(
        root.querySelector('#checkout-billing-postal') as HTMLInputElement,
        '31000',
      );
      setNativeInputValue(
        root.querySelector('#checkout-billing-city') as HTMLInputElement,
        'Toulouse',
      );
    });
    await act(async () => {
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(
      root.querySelector('[data-checkout-shipping-cost="true"]')?.textContent,
    ).toContain('0,00 € (Franco)');

    // Return to Step 1, change country to MU and postal to 11201 -> quote cleared, first submit fails, retry advances to Step 2
    const backStep1Btn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Modifier les coordonnées'),
    )!;
    await act(async () => {
      backStep1Btn.click();
    });

    await act(async () => {
      setNativeInputValue(
        root.querySelector('#checkout-country') as HTMLSelectElement,
        'MU',
      );
      setNativeInputValue(
        root.querySelector('#checkout-postal-code') as HTMLInputElement,
        '11201',
      );
      setNativeInputValue(
        root.querySelector('#checkout-city') as HTMLInputElement,
        'Port-Louis',
      );
    });
    // Changing destination cleared stale quote
    expect(
      root.querySelector('[data-checkout-shipping-cost="true"]')?.textContent,
    ).toContain("À calculer à l'étape 2");

    await act(async () => {
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    // Explicitly sent null overrides on Step 1 resubmit
    expect(quoteAction).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        selectedRateId: null,
        selectedZoneCode: null,
        selectedCarrierMethod: null,
      }),
    );

    const retryBtn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Réessayer'),
    )!;
    await act(async () => {
      retryBtn.click();
      await Promise.resolve();
    });

    expect(root.querySelector('[data-checkout-step="2"]')).not.toBeNull();
    expect(
      root.querySelector('[data-checkout-customs-surcharge="true"]')?.textContent,
    ).toContain('4,50');

    // Concurrent clicks: slow Toulouse then fast Maurice -> slow response ignored
    await act(async () => {
      (
        root.querySelector('[data-shipping-option="LOCAL_TOULOUSE"]') as HTMLElement
      ).click();
    });
    await act(async () => {
      (
        root.querySelector(
          '[data-shipping-option="INTL_MAURICE_MADAGASCAR"]',
        ) as HTMLElement
      ).click();
      await Promise.resolve();
    });

    await act(async () => {
      resolveSlowQuote?.(
        actionOk(makeQuote([mauriceOption, TOULOUSE_OPTION], TOULOUSE_OPTION)),
      );
      await Promise.resolve();
    });

    expect(
      root.querySelector('[data-checkout-customs-surcharge="true"]')?.textContent,
    ).toContain('4,50');

    // Advance to Step 3 -> distinct billing summary + customs notice rendered
    const step2Continue = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continuer vers le récapitulatif'),
    )!;
    await act(async () => {
      step2Continue.click();
    });
    expect(root.querySelector('[data-checkout-step="3"]')?.textContent).toContain(
      'Atelier PDC SARL',
    );
    expect(root.querySelector('[data-customs-notice="true"]')?.textContent).toContain(
      '4,50',
    );
    expect(
      root.querySelector('[data-checkout-consolidated-ship-window="true"]')?.textContent,
    ).toContain('Expédition estimée mi-décembre 2026');
  });

  it('displays consolidatedShipWindow and frames secondary preorder windows without duplicating the latest window in Step 3', async () => {
    const earlyWindow = 'Expédition estimée mi-décembre 2026';
    const lateWindow = 'Expédition estimée fin janvier 2027';
    const mixedCart: CartEvaluationResult = {
      ...SAMPLE_CART,
      isMixedPreorderCart: true,
      orderType: 'MIXED',
      preorderShipWindows: [earlyWindow, lateWindow],
      consolidatedShipWindow: lateWindow,
    };

    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const recalculateAction: RecalculateCheckoutCartAction = vi.fn(async () =>
      actionOk(mixedCart),
    );
    const quoteShippingAction: QuoteCheckoutShippingAction = vi.fn(async () =>
      actionOk<CheckoutShippingQuote>({
        cart: mixedCart,
        destinationCountryCode: 'FR',
        destinationPostalCode: '31000',
        routedZoneCode: 'FR_METRO',
        totalWeightGrams: 420,
        maxFormat: 'STANDARD',
        availableOptions: [DROM_OPTION],
        selectedOption: DROM_OPTION,
        unavailableNotices: [],
        subtotalCents: 3200,
        totalDiscountCents: 0,
        discountedSubtotalCents: 3200,
        shippingCents: 1290,
        customsSurchargeCents: 0,
        shippingTotalCents: 1290,
        totalTtcCents: 4490,
        totalHtCents: 4490,
        vatCents: 0,
        vatEnabled: false,
        vatRateBps: 0,
        vatMention: DEFAULT_STORE_SETTINGS.vatMention,
        evaluatedAt: '2026-11-28T10:00:00.000Z',
      }),
    );

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculateAction}
        quoteShippingAction={quoteShippingAction}
      />,
    );

    const setField = (selector: string, val: string) => {
      const input = root.querySelector(selector) as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, val);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    await act(async () => {
      setField('#checkout-email', 'claire@exemple.fr');
      setField('#checkout-first-name', 'Claire');
      setField('#checkout-last-name', 'Dupont');
      setField('#checkout-address-line1', '10 rue de Metz');
      setField('#checkout-postal-code', '31000');
      setField('#checkout-city', 'Toulouse');
    });

    const step1Submit = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continuer vers la livraison'),
    )!;
    await act(async () => {
      step1Submit.click();
      await Promise.resolve();
    });

    const step2Continue = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Continuer vers le récapitulatif'),
    )!;
    await act(async () => {
      step2Continue.click();
    });

    const notice = root.querySelector('[data-checkout-preorder-notice="true"]');
    expect(notice).not.toBeNull();
    const consolidatedEl = notice?.querySelector('[data-checkout-consolidated-ship-window="true"]');
    expect(consolidatedEl?.textContent).toBe(`Expédition groupée prévue : ${lateWindow}`);
    expect(notice?.textContent).toContain(`Fenêtre incluse dans l’envoi groupé : ${earlyWindow}`);
    expect(notice?.textContent?.split(lateWindow).length).toBe(2);
  });
});
