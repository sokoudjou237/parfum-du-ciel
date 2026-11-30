// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RepriseCommande, type RepriseLine } from '@/components/checkout/reprise-commande';
import { CART_STORAGE_KEY } from '@/lib/cart-storage';
import {
  CHECKOUT_RESUME_STORAGE_KEY,
  parseResumeBuyerJson,
  type ResumeBuyerFormState,
} from '@/lib/checkout-resume';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const BUYER: ResumeBuyerFormState = {
  email: 'claire@exemple.fr',
  firstName: 'Claire',
  lastName: 'Dupont',
  phone: '',
  countryCode: 'FR',
  addressLine1: '10 rue de Metz',
  addressLine2: '',
  postalCode: '31000',
  city: 'Toulouse',
  billingSameAsShipping: true,
  billingFullName: '',
  billingAddressLine1: '',
  billingPostalCode: '',
  billingCity: '',
  billingCountryCode: 'FR',
};

let container: HTMLDivElement;
let root: Root;

function render(lines: RepriseLine[], promoCode: string | null = 'BIENVENUE') {
  act(() => {
    root.render(
      <RepriseCommande
        firstName="Claire"
        lines={lines}
        totalTtcCents={4200}
        promoCode={promoCode}
        promoRejectedMessage={null}
        buyer={BUYER}
      />,
    );
  });
}

beforeEach(() => {
  push.mockClear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('RepriseCommande', () => {
  it('writes cart (available lines only) and buyer data then navigates to /commande', () => {
    render([
      { productId: 'p1', title: 'A', quantity: 1, status: 'REDUCED', lineTotalCents: 2000 },
      { productId: 'p2', title: 'B', quantity: 0, status: 'SOLD_OUT', lineTotalCents: 0 },
    ]);
    expect(container.textContent).toContain('Épuisé');
    expect(container.textContent).toContain('Quantité réduite');
    expect(container.textContent).not.toContain('claire@exemple.fr');
    act(() => container.querySelector<HTMLButtonElement>('[data-reprise-cta]')!.click());
    const cart = JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)!);
    expect(cart).toEqual({ items: [{ productId: 'p1', quantity: 1 }], promoCode: 'BIENVENUE' });
    const resume = parseResumeBuyerJson(window.sessionStorage.getItem(CHECKOUT_RESUME_STORAGE_KEY));
    expect(resume?.email).toBe('claire@exemple.fr');
    expect(push).toHaveBeenCalledWith('/commande');
  });

  it('keeps the CTA aria-disabled and inert when everything is sold out', () => {
    render([{ productId: 'p2', title: 'B', quantity: 0, status: 'SOLD_OUT', lineTotalCents: 0 }]);
    const cta = container.querySelector<HTMLButtonElement>('[data-reprise-cta]')!;
    expect(cta.getAttribute('aria-disabled')).toBe('true');
    expect(cta.disabled).toBe(false);
    expect(cta.className).not.toContain('opacity-50');
    act(() => cta.click());
    expect(push).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
    expect(container.querySelector('a[href="/collections/toutes"]')).not.toBeNull();
  });
});

describe('parseResumeBuyerJson', () => {
  it('rejects malformed payloads', () => {
    expect(parseResumeBuyerJson(null)).toBeNull();
    expect(parseResumeBuyerJson('not json')).toBeNull();
    expect(parseResumeBuyerJson('"x"')).toBeNull();
  });
});
