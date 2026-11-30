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

const mockElementsUpdate = vi.fn();
const mockElementsSubmit = vi.fn(async () => ({ selectedPaymentMethod: 'card' }));
const mockConfirmPayment = vi.fn(async () => ({
  paymentIntent: { id: 'pi_test_1', status: 'succeeded' },
}));
const mockLoadStripe = vi.fn(async () => ({
  confirmPayment: mockConfirmPayment,
}));
let mockReturnNullStripeAndElements = false;
let lastExpressProps: {
  options?: Record<string, unknown>;
  onReady?: (event: { availablePaymentMethods: Record<string, boolean> | undefined }) => void;
  onClick?: (event: { resolve: () => void; reject: () => void }) => void;
  onConfirm?: (event: { paymentFailed: (payload?: unknown) => void }) => void;
} = {};

vi.mock('@stripe/stripe-js', () => ({
  loadStripe: () => mockLoadStripe(),
}));

vi.mock('@stripe/react-stripe-js', () => ({
  Elements: ({
    children,
    options,
  }: {
    children: React.ReactNode;
    options?: Record<string, unknown>;
  }) => (
    <div
      data-mock-stripe-elements="true"
      data-stripe-options={JSON.stringify(options ?? {})}
    >
      {children}
    </div>
  ),
  PaymentElement: () => (
    <div data-mock-payment-element="true">
      <iframe src="https://js.stripe.com/v3/elements-inner-card" />
    </div>
  ),
  ExpressCheckoutElement: (props: {
    options?: Record<string, unknown>;
    onReady?: (event: { availablePaymentMethods: Record<string, boolean> | undefined }) => void;
    onClick?: (event: { resolve: () => void; reject: () => void }) => void;
    onConfirm?: (event: { paymentFailed: (payload?: unknown) => void }) => void;
  }) => {
    lastExpressProps = props;
    return (
      <div data-mock-express-checkout="true">
        <button type="button">Apple Pay</button>
      </div>
    );
  },
  useElements: () =>
    mockReturnNullStripeAndElements
      ? null
      : {
          update: mockElementsUpdate,
          submit: mockElementsSubmit,
        },
  useStripe: () =>
    mockReturnNullStripeAndElements
      ? null
      : {
          confirmPayment: mockConfirmPayment,
        },
}));

let mountedRoot: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  mockReplace.mockReset();
  mockElementsUpdate.mockReset();
  mockElementsSubmit.mockReset().mockResolvedValue({ selectedPaymentMethod: 'card' });
  mockConfirmPayment.mockReset().mockResolvedValue({
    paymentIntent: { id: 'pi_test_1', status: 'succeeded' },
  });
  mockLoadStripe.mockClear();
  mockReturnNullStripeAndElements = false;
  lastExpressProps = {};
  vi.stubGlobal(
    'requestAnimationFrame',
    (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    },
  );
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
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

describe('Story 2.3 — ModulePaiementCb (Deferred Elements, Garde CGV, TTL, 409, Sonde 25s, release-draft)', () => {
  async function navigateToStep3(
    root: HTMLDivElement,
  ): Promise<void> {
    await act(async () => {
      setNativeInputValue(
        root.querySelector('#checkout-email') as HTMLInputElement,
        'claire@parfumduciel.fr',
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
        '18 rue de Bourbon',
      );
      setNativeInputValue(
        root.querySelector('#checkout-postal-code') as HTMLInputElement,
        '97400',
      );
      setNativeInputValue(
        root.querySelector('#checkout-city') as HTMLInputElement,
        'Saint-Denis',
      );
    });

    await act(async () => {
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    const step2Continue = Array.from(root.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Continuer vers le récapitulatif'),
    )!;
    await act(async () => {
      step2Continue.click();
      await Promise.resolve();
    });
  }

  it('blocks payment and ExpressCheckout when CGV unchecked, preserves inputs, displays preorder immediate debit & fiscal mention, handles 409 PRICE_CHANGED, TTL banner, and 25s status polling timeout + manual refresh', async () => {
    // Start the Date clock at 13:26Z (it keeps ticking) so the fixed 14:35 TTL (13:35Z) stays in the future; timers stay real.
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-11-28T13:26:00.000Z'));
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const recalculate = vi
      .fn<RecalculateCheckoutCartAction>()
      .mockResolvedValue(actionOk(SAMPLE_CART));

    const updatedDromOption: ShippingOptionQuote = {
      ...DROM_OPTION,
      effectiveCarrierCents: 1790,
      shippingTotalCents: 1790,
    };

    const quoteAction = vi
      .fn<QuoteCheckoutShippingAction>()
      .mockResolvedValueOnce(actionOk(makeQuote([DROM_OPTION, TOULOUSE_OPTION], DROM_OPTION)))
      .mockResolvedValueOnce(
        actionOk(makeQuote([updatedDromOption, TOULOUSE_OPTION], updatedDromOption)),
      );

    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
        pollIntervalMs={10}
        maxPollDurationMs={35}
      />,
    );

    await navigateToStep3(root);

    // Above CGV: preorder immediate debit, fiscal mention, customs notice
    expect(root.querySelector('[data-preorder-immediate-debit="true"]')?.textContent).toContain(
      'Débit immédiat',
    );
    expect(root.querySelector('[data-checkout-fiscal-recap="true"]')?.textContent).toContain(
      'art. 293 B du CGI',
    );
    expect(root.querySelector('[data-customs-notice="true"]')?.textContent).toContain(
      'octroi de mer',
    );

    const cgvCheckbox = root.querySelector('[data-cgv-checkbox="true"]') as HTMLInputElement;
    expect(cgvCheckbox.checked).toBe(false);
    const cgvLink = root.querySelector('[data-cgv-link="true"]') as HTMLAnchorElement;
    expect(cgvLink.getAttribute('href')).toBe('/cgv');
    expect(cgvLink.getAttribute('target')).toBe('_blank');
    expect(cgvLink.textContent).toContain('(nouvel onglet)');

    const payCta = root.querySelector('[data-pay-cta="true"]') as HTMLButtonElement;
    expect(payCta.textContent).toContain('Payer');
    expect(payCta.textContent).toContain('44,90');
    expect(payCta.textContent).toContain('commande avec obligation de paiement');
    expect(payCta.className).not.toContain('opacity-50');

    // Click Pay without checking CGV -> 0 fetch calls, focus on CGV, #B91C1C assertive alert
    await act(async () => {
      payCta.click();
      await Promise.resolve();
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(cgvCheckbox);
    const cgvAlert = root.querySelector('[data-cgv-error="true"]');
    expect(cgvAlert?.getAttribute('aria-live')).toBe('assertive');
    expect(cgvAlert?.textContent).toContain('Veuillez accepter les CGV pour continuer');

    // Check CGV and submit -> mock 409 PRICE_CHANGED
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          code: 'CONFLICT',
          reason: 'PRICE_CHANGED',
          message: 'Le montant de votre commande a évolué depuis votre dernier calcul.',
          details: { expectedTotalTtcCents: 4490, serverTotalTtcCents: 4990 },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      ),
    );

    await act(async () => {
      cgvCheckbox.click();
    });
    await act(async () => {
      payCta.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[data-payment-error="true"]')?.textContent).toContain(
      'montant de votre commande a évolué',
    );
    expect(payCta.textContent).toContain('49,90');

    // Retry Pay -> 200 initiate-payment, TTL banner (14:35 Europe/Paris), polling timeout -> Actualiser le statut + /contact -> manual refresh CONFIRMED
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-1',
              paymentIntentId: 'pi_1',
              clientSecret: 'cs_test_1',
              amountCents: 4990,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: 'Expédition estimée mi-décembre 2026',
              reservationTtlMinutes: 10,
              expiresAt: '2026-11-28T13:35:00.000Z', // 14:35 Europe/Paris
              quote: makeQuote([updatedDromOption], updatedDromOption),
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/api/checkout/status')) {
          return new Response(
            JSON.stringify({
              ok: true,
              data: {
                checkoutIntentId: 'intent-1',
                status: 'PAYMENT_CREATED',
                isConfirmed: false,
                isTerminalFailure: false,
                totalTtcCents: 4990,
                currency: 'eur',
                orderType: 'PREORDER',
                consolidatedShipWindow: null,
                expiresAt: '2026-11-28T13:35:00.000Z',
                confirmedAt: null,
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 404 });
      });

    await act(async () => {
      payCta.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    const ttlBanner = root.querySelector('[data-ttl-banner="true"]');
    expect(ttlBanner?.getAttribute('aria-live')).toBe('polite');
    expect(ttlBanner?.textContent).toContain('Vos articles sont réservés jusqu’à');
    expect(root.querySelector('[data-ttl-time="true"]')?.textContent).toBe('14:35');
    expect(root.querySelector('[data-ttl-time="true"]')?.className).toContain('tabular-nums');

    // Wait for fast test polling timeout
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 90));
    });

    expect(root.querySelector('[data-payment-polling-timeout="true"]')).not.toBeNull();
    const refreshBtn = root.querySelector('[data-refresh-payment-status="true"]') as HTMLButtonElement;
    const contactLink = root.querySelector('[data-payment-contact-link="true"]') as HTMLAnchorElement;
    expect(refreshBtn.textContent).toContain('Actualiser le statut');
    expect(contactLink.getAttribute('href')).toBe('/contact');

    // Manual refresh returns CONFIRMED -> clears localStorage cart
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            checkoutIntentId: 'intent-1',
            status: 'CONFIRMED',
            isConfirmed: true,
            isTerminalFailure: false,
            totalTtcCents: 4990,
            currency: 'eur',
            orderType: 'PREORDER',
            consolidatedShipWindow: null,
            expiresAt: '2026-11-28T13:35:00.000Z',
            confirmedAt: '2026-11-28T13:26:00.000Z',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    await act(async () => {
      refreshBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(root.querySelector('[data-payment-confirmed="true"]')).not.toBeNull();
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
  });

  it('mounts Deferred Elements only at Step 3, sets title on Stripe iframes, updates elements on Step 2 total change, focuses #B91C1C alert on 3DS2 failure, and calls release-draft when returning to Step 2', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const recalculate = vi
      .fn<RecalculateCheckoutCartAction>()
      .mockResolvedValue(actionOk(SAMPLE_CART));

    const quoteAction = vi
      .fn<QuoteCheckoutShippingAction>()
      .mockResolvedValueOnce(actionOk(makeQuote([DROM_OPTION, TOULOUSE_OPTION], DROM_OPTION)))
      .mockResolvedValueOnce(actionOk(makeQuote([DROM_OPTION, TOULOUSE_OPTION], TOULOUSE_OPTION)));

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/checkout/initiate-payment')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-stripe-1',
              paymentIntentId: 'pi_stripe_1',
              clientSecret: 'cs_stripe_1',
              amountCents: 4490,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: null,
              reservationTtlMinutes: 10,
              expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
              quote: makeQuote([DROM_OPTION, TOULOUSE_OPTION], DROM_OPTION),
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/checkout/release-draft')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              releasedIntentsCount: 1,
              releasedReservationsCount: 1,
              releasedRedemptionsCount: 0,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
        stripePublishableKey="pk_test_mock_123"
      />,
    );

    // Step 1: Elements not mounted
    expect(root.querySelector('[data-mock-stripe-elements="true"]')).toBeNull();

    await navigateToStep3(root);

    // Step 3: Deferred Elements mounted with mode=payment, eur, fr and zero initiate-payment before submit
    const elementsHost = root.querySelector('[data-mock-stripe-elements="true"]');
    expect(elementsHost).not.toBeNull();
    expect(elementsHost?.getAttribute('data-stripe-options')).toContain('"mode":"payment"');
    expect(elementsHost?.getAttribute('data-stripe-options')).toContain('"currency":"eur"');
    expect(elementsHost?.getAttribute('data-stripe-options')).toContain('"amount":4490');
    expect(fetchMock).not.toHaveBeenCalled();

    // MutationObserver added `title` to Stripe iframe
    const stripeIframe = root.querySelector('iframe');
    expect(stripeIframe?.getAttribute('title')).toBe(
      'Formulaire sécurisé de paiement par carte bancaire',
    );

    // ExpressCheckout blocked until CGV checked, but the Apple Pay / Google Pay section is already prominent
    expect(root.querySelector('[data-mock-express-checkout="true"]')).toBeNull();
    expect(root.querySelector('[data-express-heading="true"]')?.textContent).toContain(
      'Apple Pay et Google Pay',
    );
    expect(root.querySelector('[data-express-checkout-locked="true"]')).not.toBeNull();
    expect(root.querySelector('[data-express-separator="true"]')).not.toBeNull();
    await act(async () => {
      (root.querySelector('[data-cgv-checkbox="true"]') as HTMLInputElement).click();
    });
    expect(root.querySelector('[data-mock-express-checkout="true"]')).not.toBeNull();

    // Wallets are stacked full width, Apple Pay first, with an explicit payment-obligation caption once available
    const expressOptions = lastExpressProps.options as {
      layout?: { maxColumns?: number };
      paymentMethodOrder?: string[];
      buttonHeight?: number;
    };
    expect(expressOptions.layout?.maxColumns).toBe(1);
    expect(expressOptions.paymentMethodOrder).toEqual(['apple_pay', 'google_pay']);
    expect(expressOptions.buttonHeight).toBeGreaterThanOrEqual(44);
    await act(async () => {
      lastExpressProps.onReady?.({ availablePaymentMethods: { applePay: true, googlePay: false } });
    });
    expect(root.querySelector('[data-express-heading="true"]')).not.toBeNull();
    expect(root.querySelector('[data-express-caption="true"]')?.textContent).toContain(
      'obligation de paiement',
    );
    expect(root.querySelector('[data-express-separator="true"]')).not.toBeNull();

    // No wallet on this device -> section hidden (element stays mounted for elements.submit()) and separator removed
    await act(async () => {
      lastExpressProps.onReady?.({ availablePaymentMethods: undefined });
    });
    expect(root.querySelector('[data-express-section="true"]')?.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector('[data-mock-express-checkout="true"]')).not.toBeNull();
    expect(root.querySelector('[data-express-separator="true"]')).toBeNull();
    expect(root.querySelector('[data-mock-payment-element="true"]')).not.toBeNull();
    await act(async () => {
      lastExpressProps.onReady?.({ availablePaymentMethods: { applePay: false, googlePay: true } });
    });
    expect(root.querySelector('[data-express-section="true"]')?.hasAttribute('hidden')).toBe(false);

    // 3DS2 failure focuses #B91C1C payment error alert
    mockConfirmPayment.mockResolvedValueOnce({
      error: { message: 'Authentification 3D Secure refusée.' },
    } as never);

    await act(async () => {
      (root.querySelector('[data-pay-cta="true"]') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });

    const paymentErrorEl = root.querySelector('[data-payment-error="true"]') as HTMLElement;
    expect(paymentErrorEl?.textContent).toContain('Authentification 3D Secure refusée.');
    expect(document.activeElement).toBe(paymentErrorEl);

    // Return Step 3 -> Step 2 after active reservation -> calls /api/checkout/release-draft
    const backStep2Btn = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retour à la livraison'),
    )!;
    await act(async () => {
      backStep2Btn.click();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/checkout/release-draft',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(root.querySelector('[data-checkout-step="2"]')).not.toBeNull();

    // Changing shipping rate on Step 2 calls elements.update({ amount: 3200 })
    await act(async () => {
      (root.querySelector('[data-shipping-option="LOCAL_TOULOUSE"]') as HTMLElement).click();
      await Promise.resolve();
    });
    expect(mockElementsUpdate).toHaveBeenCalledWith({ amount: 3200 });
  });

  it('guards ExpressCheckout onClick/onConfirm (calling paymentFailed & omitting billing_details), guards Stripe loading and double-submit during polling, and releases in-flight initiation on Step 3 -> Step 2', async () => {
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });

    const recalculate = vi
      .fn<RecalculateCheckoutCartAction>()
      .mockResolvedValue(actionOk(SAMPLE_CART));
    const quoteAction = vi
      .fn<QuoteCheckoutShippingAction>()
      .mockResolvedValue(actionOk(makeQuote([DROM_OPTION], DROM_OPTION)));

    let resolveInFlightInit: ((res: Response) => void) | null = null;
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/checkout/initiate-payment')) {
        return new Promise<Response>((resolve) => {
          resolveInFlightInit = resolve;
        });
      }
      if (url.includes('/api/checkout/release-draft')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: { releasedIntentsCount: 1, releasedReservationsCount: 1, releasedRedemptionsCount: 0 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/checkout/status')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-1',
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
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. Stripe still loading (null) -> Pay CTA shows calm loading message without calling fetch
    mockReturnNullStripeAndElements = true;
    const root = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
        stripePublishableKey="pk_test_mock_123"
        pollIntervalMs={40}
        maxPollDurationMs={120}
      />,
    );
    await navigateToStep3(root);

    await act(async () => {
      (root.querySelector('[data-cgv-checkbox="true"]') as HTMLInputElement).click();
    });
    await act(async () => {
      (root.querySelector('[data-pay-cta="true"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(root.querySelector('[data-payment-error="true"]')?.textContent).toContain(
      'en cours de chargement',
    );

    // 2. Stripe ready -> ExpressCheckout onClick & onConfirm failure triggers paymentFailed and omits billing_details
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    root.remove();
    container = null;

    mockReturnNullStripeAndElements = false;
    const rootReady = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
        stripePublishableKey="pk_test_mock_123"
        pollIntervalMs={40}
        maxPollDurationMs={120}
      />,
    );
    await navigateToStep3(rootReady);
    await act(async () => {
      (rootReady.querySelector('[data-cgv-checkbox="true"]') as HTMLInputElement).click();
    });

    const resolveFn = vi.fn();
    const rejectFn = vi.fn();
    lastExpressProps.onClick?.({ resolve: resolveFn, reject: rejectFn });
    expect(resolveFn).toHaveBeenCalledTimes(1);

    mockConfirmPayment.mockResolvedValueOnce({
      error: { message: 'Wallet annulé.' },
    } as never);
    const paymentFailedFn = vi.fn();
    await act(async () => {
      const expressConfirmPromise = lastExpressProps.onConfirm?.({
        paymentFailed: paymentFailedFn,
      });
      await Promise.resolve();
      await Promise.resolve();
      resolveInFlightInit?.(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-express-1',
              paymentIntentId: 'pi_express_1',
              clientSecret: 'cs_express_1',
              amountCents: 4490,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: null,
              reservationTtlMinutes: 10,
              expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
              quote: makeQuote([DROM_OPTION], DROM_OPTION),
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
      await expressConfirmPromise;
    });
    expect(paymentFailedFn).toHaveBeenCalledWith({ reason: 'fail' });
    expect(mockConfirmPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        confirmParams: expect.not.objectContaining({
          payment_method_data: expect.anything(),
        }),
      }),
    );

    // 3. Double-submit guard during phase === 'polling' + calm checking CTA label
    const initCountBeforeSuccess = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes('/api/checkout/initiate-payment'),
    ).length;

    await act(async () => {
      (rootReady.querySelector('[data-pay-cta="true"]') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
      resolveInFlightInit?.(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-poll-1',
              paymentIntentId: 'pi_poll_1',
              clientSecret: 'cs_poll_1',
              amountCents: 4490,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: null,
              reservationTtlMinutes: 10,
              expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
              quote: makeQuote([DROM_OPTION], DROM_OPTION),
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const payCta = rootReady.querySelector('[data-pay-cta="true"]') as HTMLButtonElement;
    expect(payCta.textContent).toContain('Vérification du paiement en cours');
    await act(async () => {
      payCta.click();
      await Promise.resolve();
    });
    const initCountAfterPollingClick = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes('/api/checkout/initiate-payment'),
    ).length;
    expect(initCountAfterPollingClick).toBe(initCountBeforeSuccess + 1);

    // 4. Leaving Step 3 while initiate-payment is in flight triggers release-draft
    // First unmount/reset into fresh checkout without external Elements
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    rootReady.remove();
    container = null;
    fetchMock.mockClear();
    resolveInFlightInit = null;

    const root2 = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={recalculate}
        quoteShippingAction={quoteAction}
      />,
    );
    await navigateToStep3(root2);
    await act(async () => {
      (root2.querySelector('[data-cgv-checkbox="true"]') as HTMLInputElement).click();
    });
    await act(async () => {
      (root2.querySelector('[data-pay-cta="true"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    const backBtn = Array.from(root2.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retour à la livraison'),
    )!;
    await act(async () => {
      backBtn.click();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/checkout/release-draft',
      expect.objectContaining({ method: 'POST' }),
    );
    await act(async () => {
      resolveInFlightInit?.(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-late-1',
              paymentIntentId: 'pi_late_1',
              clientSecret: 'cs_late_1',
              amountCents: 4490,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: null,
              reservationTtlMinutes: 10,
              expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
              quote: makeQuote([DROM_OPTION], DROM_OPTION),
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
      await Promise.resolve();
    });
  });

  it('handles 3DS2 redirect return (?payment_return=1 / ?redirect_status=failed): suppresses empty-cart redirect, strips query params, focuses error, handles 404 & EXPIRED_REFUNDED & confirmed', async () => {
    // 1. redirect_status=failed with empty cart -> no /collections/toutes redirect, strips URL, focuses error
    window.history.replaceState(
      null,
      '',
      '/commande?payment_return=1&redirect_status=failed&payment_intent_client_secret=secret_abc',
    );
    const root1 = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={vi.fn()}
        quoteShippingAction={vi.fn()}
      />,
    );
    expect(mockReplace).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
    const errEl = root1.querySelector('[data-payment-error="true"]') as HTMLElement;
    expect(errEl?.textContent).toContain('3D Secure');
    expect(document.activeElement).toBe(errEl);

    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    root1.remove();
    container = null;

    // 2. ?payment_return=1 -> 404 stops immediately with focused error
    window.history.replaceState(null, '', '/commande?payment_return=1');
    const fetch404 = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({ ok: false, message: 'Aucune tentative de paiement trouvée.' }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetch404);
    const root2 = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={vi.fn()}
        quoteShippingAction={vi.fn()}
        pollIntervalMs={10}
        maxPollDurationMs={100}
      />,
    );
    expect(fetch404).toHaveBeenCalledTimes(1);
    expect(root2.querySelector('[data-payment-error="true"]')?.textContent).toContain(
      'Aucune tentative',
    );

    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    root2.remove();
    container = null;

    // 3. ?payment_return=1 -> timeout -> Actualiser le statut -> EXPIRED_REFUNDED message, and confirmed clears cart
    window.history.replaceState(null, '', '/commande?payment_return=1');
    const fetchTimeoutThenRefund = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-ret-1',
              status: 'PAYMENT_CREATED',
              isConfirmed: false,
              isTerminalFailure: false,
              totalTtcCents: 4490,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: null,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
              confirmedAt: null,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-ret-1',
              status: 'EXPIRED_REFUNDED',
              isConfirmed: false,
              isTerminalFailure: true,
              totalTtcCents: 4490,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: null,
              expiresAt: new Date(Date.now() - 60_000).toISOString(),
              confirmedAt: null,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchTimeoutThenRefund);

    const root3 = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={vi.fn()}
        quoteShippingAction={vi.fn()}
        pollIntervalMs={30}
        maxPollDurationMs={20}
      />,
    );

    const refreshBtn = root3.querySelector('[data-refresh-payment-status="true"]') as HTMLButtonElement;
    expect(refreshBtn).not.toBeNull();
    await act(async () => {
      refreshBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(root3.querySelector('[data-payment-error="true"]')?.textContent).toContain(
      'remboursé automatiquement',
    );

    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    root3.remove();
    container = null;

    // 4. ?payment_return=1 -> CONFIRMED clears localStorage cart
    writeStoredCart({
      items: [{ productId: SAMPLE_CART.items[0]!.productId, quantity: 1 }],
      promoCode: null,
    });
    window.history.replaceState(null, '', '/commande?payment_return=1');
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              checkoutIntentId: 'intent-ret-2',
              status: 'CONFIRMED',
              isConfirmed: true,
              isTerminalFailure: false,
              totalTtcCents: 4490,
              currency: 'eur',
              orderType: 'PREORDER',
              consolidatedShipWindow: null,
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
              confirmedAt: new Date().toISOString(),
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    const root4 = await renderCheckout(
      <TunnelCheckout
        storeSettings={DEFAULT_STORE_SETTINGS}
        recalculateCartAction={vi.fn()}
        quoteShippingAction={vi.fn()}
      />,
    );
    expect(root4.querySelector('[data-payment-confirmed="true"]')).not.toBeNull();
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
  });
});
