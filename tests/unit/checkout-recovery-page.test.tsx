// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getRecoveryIntent = vi.fn();
const evaluateCart = vi.fn();

vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-real-ip': '1.2.3.4' }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/container', () => ({
  getContainer: () => ({
    checkoutOrders: { getRecoveryIntent },
    pricingShipping: { evaluateCart },
  }),
}));

import ReprisePage from '../../src/app/(checkout)/commande/reprise/[token]/page';

const CUSTOMER = {
  email: 'claire@exemple.fr', firstName: 'Claire', lastName: 'D', phone: null,
  addressLine1: '1 rue', addressLine2: null, postalCode: '31000', city: 'Toulouse',
  countryCode: 'FR', billingSameAsShipping: true, billingFullName: null,
  billingAddressLine1: null, billingPostalCode: null, billingCity: null, billingCountryCode: null,
};

function resumable(promoCode: string | null = null) {
  return {
    kind: 'resumable',
    firstName: 'Claire',
    items: [
      { productId: 'p1', quantity: 3, title: 'Bougie' },
      { productId: 'p2', quantity: 1, title: 'Savon' },
    ],
    promoCode,
    customer: CUSTOMER,
  };
}

function cart(items: Array<{ productId: string; title: string; quantity: number }>, extra = {}) {
  return {
    ok: true,
    data: {
      items: items.map((i) => ({ ...i, lineTotalCents: i.quantity * 1000 })),
      totalTtcCents: 1000,
      appliedPromo: null,
      promoRejection: null,
      ...extra,
    },
  };
}

async function html() {
  const el = await ReprisePage({ params: Promise.resolve({ token: 'a'.repeat(64) }) });
  return renderToStaticMarkup(el);
}

beforeEach(() => {
  getRecoveryIntent.mockReset();
  evaluateCart.mockReset();
});

describe('reprise page', () => {
  it('shows Quantité réduite with the available quantity', async () => {
    getRecoveryIntent.mockResolvedValue(resumable());
    evaluateCart.mockResolvedValue(
      cart([{ productId: 'p1', title: 'Bougie', quantity: 1 }, { productId: 'p2', title: 'Savon', quantity: 1 }]),
    );
    const out = await html();
    expect(out).toContain('Quantité réduite');
    expect(out).toContain('Bougie × 1');
  });

  it('shows the promo rejection and passes no promo code to the panel', async () => {
    getRecoveryIntent.mockResolvedValue(resumable('BIENVENUE'));
    evaluateCart.mockResolvedValue(
      cart([{ productId: 'p1', title: 'Bougie', quantity: 3 }, { productId: 'p2', title: 'Savon', quantity: 1 }], {
        promoRejection: { code: 'X', reason: 'EXPIRED', message: 'Code expiré test' },
      }),
    );
    const el = await ReprisePage({ params: Promise.resolve({ token: 'a'.repeat(64) }) });
    expect((el as React.ReactElement<{ promoCode: string | null }>).props.promoCode).toBeNull();
    expect(renderToStaticMarkup(el)).toContain('Code expiré test');
  });

  it.each([
    ['ok:false', () => evaluateCart.mockResolvedValue({ ok: false, code: 'INTERNAL_ERROR', message: 'x' })],
    ['throw', () => evaluateCart.mockRejectedValue(new Error('x'))],
  ])('renders the unavailable page when evaluateCart fails (%s)', async (_n, setup) => {
    getRecoveryIntent.mockResolvedValue(resumable());
    setup();
    const out = await html();
    expect(out).toContain('Service momentanément indisponible');
    expect(out).not.toContain('Bougie');
    expect(out).not.toContain('Épuisé');
  });

  it('renders the unavailable page for an infrastructure error result', async () => {
    getRecoveryIntent.mockResolvedValue({ kind: 'error' });
    expect(await html()).toContain('Service momentanément indisponible');
    expect(evaluateCart).not.toHaveBeenCalled();
  });

  it('treats a zero-quantity evaluated line as Épuisé', async () => {
    getRecoveryIntent.mockResolvedValue(resumable());
    evaluateCart.mockResolvedValue(
      cart([{ productId: 'p1', title: 'Bougie', quantity: 0 }, { productId: 'p2', title: 'Savon', quantity: 1 }]),
    );
    const out = await html();
    expect(out).toContain('data-reprise-line-status="SOLD_OUT"');
  });
});
