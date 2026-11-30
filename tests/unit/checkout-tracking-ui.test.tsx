// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import {
  SuiviDetail,
  SuiviNeutre,
  SuiviResume,
} from '../../src/components/tracking/suivi-detail';
import { SuiviRecherche, SuiviVerification } from '../../src/components/tracking/suivi-recherche';
import { trackingStatusLabel } from '../../src/modules/checkout-orders';

const summary = {
  orderNumber: 'CMD-2026-ABCDEFGHJK',
  status: 'PREORDER_PAID',
  statusLabel: "En attente d'arrivage",
  isPreorder: true,
  consolidatedShipWindow: 'Octobre 2026',
  lines: [{ title: 'Bougie', quantity: 1, lineTotalCents: 5000, shipWindow: null }],
};

describe('tracking UI', () => {
  it('centralizes French status labels', () => {
    expect(trackingStatusLabel('PAID')).toBe('Confirmée');
    expect(trackingStatusLabel('READY_FOR_PICKUP')).toBe('Prête au retrait');
    expect(trackingStatusLabel('SHIPPED')).toBe('Expédiée');
    expect(trackingStatusLabel('CANCELED')).toBe('Annulée');
    expect(trackingStatusLabel('REFUNDED')).toBe('Remboursée');
  });

  it('renders a neutral aria-live message with a contact link', () => {
    const html = renderToStaticMarkup(<SuiviNeutre />);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('href="/contact"');
  });

  it('shows summary with preorder window and no address', () => {
    const html = renderToStaticMarkup(<SuiviResume summary={summary} />);
    expect(html).toContain("En attente d&#x27;arrivage");
    expect(html).toContain('Octobre 2026');
    expect(html).not.toContain('Livraison');
  });

  it('shows address, pickup instructions, receipt and RGPD link in detail', () => {
    const html = renderToStaticMarkup(
      <SuiviDetail
        detail={{
          ...summary,
          totalTtcCents: 5000,
          paidAt: '2026-06-01T10:00:00.000Z',
          address: { fullName: 'Claire Dupont', line1: '10 rue de Metz', line2: null, postalCode: '31000', city: 'Toulouse', countryCode: 'FR' },
          shippingLabel: 'Retrait Toulouse',
          pickup: { address: '1 place du Capitole', instructions: 'Sonnez deux fois.' },
          receiptUrl: 'https://pay.stripe.com/receipts/x',
        }}
      />,
    );
    expect(html).toContain('10 rue de Metz');
    expect(html).toContain('Sonnez deux fois.');
    expect(html).toContain('https://pay.stripe.com/receipts/x');
    expect(html).toContain('/contact?objet=rgpd');
  });

  it('labels the forms and never writes the token in data attributes', () => {
    const search = renderToStaticMarkup(<SuiviRecherche submitAction={vi.fn()} />);
    expect(search).toContain('for="suivi-order-number"');
    expect(search).toContain('for="suivi-secondary"');
    const verify = renderToStaticMarkup(<SuiviVerification token={'c'.repeat(64)} submitAction={vi.fn()} />);
    expect(verify).toContain('for="suivi-verify-secondary"');
    expect(verify).not.toMatch(/data-[a-z-]+="c{64}"/);
  });
});
