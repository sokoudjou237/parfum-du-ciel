import { describe, expect, it, vi } from 'vitest';
import {
  createCheckoutOrdersModule,
  normalizeTrackingOrderNumber,
  sha256Hex,
  signTrackingProofCookie,
  verifyTrackingProofCookie,
  type TrackingOrderRecord,
} from '@/modules/checkout-orders';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

const SECRET = 'test-secret';
const TOKEN = 'b'.repeat(64);
const NOW = new Date('2026-06-01T10:00:00Z');

function order(over: Partial<TrackingOrderRecord> = {}): TrackingOrderRecord {
  return {
    orderId: 'o-1',
    orderNumber: 'CMD-2026-ABCDEFGHJK',
    status: 'PAID',
    orderType: 'CLASSIC',
    consolidatedShipWindow: null,
    guestEmail: 'claire@exemple.fr',
    customerEmail: 'claire@exemple.fr',
    firstName: 'Claire',
    lastName: 'Dupont',
    addressLine1: '10 rue de Metz',
    addressLine2: null,
    postalCode: '31000',
    city: 'Toulouse',
    countryCode: 'FR',
    carrierMethod: 'LOCAL_PICKUP',
    shippingLabel: 'Retrait Toulouse',
    paymentIntentId: 'pi_1',
    receiptUrl: null,
    totalTtcCents: 5000,
    paidAt: NOW,
    lines: [
      { title: 'Bougie', quantity: 1, lineTotalCents: 5000, reservedPool: 'CLASSIC', shipWindow: null },
    ],
    ...over,
  };
}

function build(found: TrackingOrderRecord | null, opts: { allowed?: boolean; receipt?: string | null } = {}) {
  const find = vi.fn(async () => found);
  const consume = vi.fn(async () => ({ allowed: opts.allowed ?? true }) as never);
  const getReceiptUrl = vi.fn(async () => opts.receipt ?? null);
  const setOrderReceiptUrl = vi.fn(async () => true);
  const mod = createCheckoutOrdersModule({
    repository: {
      withTransaction: vi.fn(),
      releaseDraftBySessionTokenHash: vi.fn(),
      findOrderForTracking: find,
      setOrderReceiptUrl,
    },
    getStoreSettings: async () => ({
      ...DEFAULT_STORE_SETTINGS,
      pickupAddress: '1 place du Capitole, Toulouse',
      pickupInstructions: 'Sonnez deux fois.',
    }),
    getHmacSecret: () => SECRET,
    rateLimitStore: { consume },
    paymentProvider: { getReceiptUrl } as never,
  });
  return { mod, find, consume, getReceiptUrl, setOrderReceiptUrl };
}

const CTX = { clientIpKey: '1.1.1.1', now: NOW };

describe('normalizeTrackingOrderNumber', () => {
  it('tolerates case, spaces and dashes', () => {
    expect(normalizeTrackingOrderNumber(' cmd 2026 abcdefghjk ')).toBe('CMD-2026-ABCDEFGHJK');
    expect(normalizeTrackingOrderNumber('CMD-2026-ABCDEFGHJK')).toBe('CMD-2026-ABCDEFGHJK');
  });
  it('rejects malformed numbers', () => {
    expect(normalizeTrackingOrderNumber('CMD-2026-ABC')).toBeNull();
    expect(normalizeTrackingOrderNumber('XYZ')).toBeNull();
  });
});

describe('tracking proof cookie', () => {
  it('round-trips, and rejects tamper, expiry and other order', () => {
    const v = signTrackingProofCookie({ orderId: 'o-1', issuedAt: NOW.getTime() }, SECRET);
    expect(verifyTrackingProofCookie(v, SECRET, 'o-1', NOW.getTime() + 1000)).not.toBeNull();
    expect(verifyTrackingProofCookie(v, SECRET, 'o-2', NOW.getTime())).toBeNull();
    expect(verifyTrackingProofCookie(v, 'other', 'o-1', NOW.getTime())).toBeNull();
    expect(verifyTrackingProofCookie(v + '0', SECRET, 'o-1', NOW.getTime())).toBeNull();
    expect(verifyTrackingProofCookie(v, SECRET, 'o-1', NOW.getTime() + 15 * 60_000 + 1)).toBeNull();
    expect(verifyTrackingProofCookie(null, SECRET, 'o-1')).toBeNull();
  });
});

describe('lookupTrackingByOrderNumber', () => {
  it('verifies with the exact email and issues a cookie', async () => {
    const { mod } = build(order());
    const res = await mod.lookupTrackingByOrderNumber(
      { orderNumber: 'cmd-2026-abcdefghjk', secondary: '  Claire@Exemple.fr ' },
      CTX,
    );
    expect(res.kind).toBe('verified');
    if (res.kind === 'verified') {
      expect(res.proofCookie.maxAgeSeconds).toBe(900);
      expect(res.detail.address.line1).toBe('10 rue de Metz');
      expect(res.detail.pickup?.instructions).toBe('Sonnez deux fois.');
      expect(
        verifyTrackingProofCookie(res.proofCookie.value, SECRET, 'o-1', NOW.getTime()),
      ).not.toBeNull();
    }
  });

  it('verifies with the postal code ignoring spaces and case', async () => {
    const { mod } = build(order({ postalCode: 'ab 12' }));
    const res = await mod.lookupTrackingByOrderNumber(
      { orderNumber: 'CMD-2026-ABCDEFGHJK', secondary: 'AB12' },
      CTX,
    );
    expect(res.kind).toBe('verified');
  });

  it.each([
    ['wrong email', 'CMD-2026-ABCDEFGHJK', 'autre@exemple.fr', true],
    ['wrong postal code', 'CMD-2026-ABCDEFGHJK', '75001', true],
    ['unknown order', 'CMD-2026-ZZZZZZZZZZ', 'claire@exemple.fr', false],
    ['malformed number', 'nope', 'claire@exemple.fr', true],
  ])('returns the same neutral answer for %s', async (_label, orderNumber, secondary, exists) => {
    const { mod } = build(exists ? order() : null);
    const res = await mod.lookupTrackingByOrderNumber({ orderNumber, secondary }, CTX);
    expect(res).toEqual({ kind: 'neutral' });
  });

  it('returns neutral for invalid payloads', async () => {
    const { mod } = build(order());
    expect(await mod.lookupTrackingByOrderNumber({}, CTX)).toEqual({ kind: 'neutral' });
    expect(await mod.lookupTrackingByOrderNumber(null, CTX)).toEqual({ kind: 'neutral' });
  });

  it('rate limits without reading any order', async () => {
    const { mod, find, consume } = build(order(), { allowed: false });
    const res = await mod.lookupTrackingByOrderNumber(
      { orderNumber: 'CMD-2026-ABCDEFGHJK', secondary: 'claire@exemple.fr' },
      CTX,
    );
    expect(res).toEqual({ kind: 'rate_limited' });
    expect(find).not.toHaveBeenCalled();
    expect(consume).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'order-tracking:1.1.1.1', limit: 10, windowSeconds: 900 }),
    );
  });

  it('fetches and stores the receipt on demand; shows detail without it on failure', async () => {
    const ok = build(order(), { receipt: 'https://pay.stripe.com/receipts/x' });
    const res = await ok.mod.lookupTrackingByOrderNumber(
      { orderNumber: 'CMD-2026-ABCDEFGHJK', secondary: '31000' },
      CTX,
    );
    expect(res.kind === 'verified' && res.detail.receiptUrl).toBe('https://pay.stripe.com/receipts/x');
    expect(ok.setOrderReceiptUrl).toHaveBeenCalledWith({
      orderId: 'o-1',
      receiptUrl: 'https://pay.stripe.com/receipts/x',
    });

    const ko = build(order());
    ko.getReceiptUrl.mockRejectedValueOnce(new Error('boom'));
    const res2 = await ko.mod.lookupTrackingByOrderNumber(
      { orderNumber: 'CMD-2026-ABCDEFGHJK', secondary: '31000' },
      CTX,
    );
    expect(res2.kind === 'verified' && res2.detail.receiptUrl).toBeNull();
  });
});

describe('lookupTrackingByToken / verifyTrackingSecondary', () => {
  it('looks up by sha256(token) and exposes summary only before verification', async () => {
    const { mod, find } = build(order());
    const res = await mod.lookupTrackingByToken(TOKEN, { now: NOW });
    expect(find).toHaveBeenCalledWith({ trackingTokenHash: sha256Hex(TOKEN) });
    expect(res.kind).toBe('unverified');
    expect(JSON.stringify(res)).not.toContain('rue de Metz');
    expect(JSON.stringify(res)).not.toContain('claire@exemple.fr');
  });

  it('returns neutral for malformed and unknown tokens', async () => {
    const { mod, find } = build(null);
    expect(await mod.lookupTrackingByToken('xyz', { now: NOW })).toEqual({ kind: 'neutral' });
    expect(find).not.toHaveBeenCalled();
    expect(await mod.lookupTrackingByToken(TOKEN, { now: NOW })).toEqual({ kind: 'neutral' });
  });

  it('shows detail with a valid cookie, requires verification when tampered or expired', async () => {
    const { mod } = build(order());
    const cookie = signTrackingProofCookie({ orderId: 'o-1', issuedAt: NOW.getTime() }, SECRET);
    expect((await mod.lookupTrackingByToken(TOKEN, { proofCookie: cookie, now: NOW })).kind).toBe('verified');
    expect((await mod.lookupTrackingByToken(TOKEN, { proofCookie: cookie + 'a', now: NOW })).kind).toBe('unverified');
    const later = new Date(NOW.getTime() + 16 * 60_000);
    expect((await mod.lookupTrackingByToken(TOKEN, { proofCookie: cookie, now: later })).kind).toBe('unverified');
    const other = signTrackingProofCookie({ orderId: 'o-2', issuedAt: NOW.getTime() }, SECRET);
    expect((await mod.lookupTrackingByToken(TOKEN, { proofCookie: other, now: NOW })).kind).toBe('unverified');
  });

  it('verifies the secondary factor and answers neutrally otherwise', async () => {
    const { mod } = build(order());
    expect((await mod.verifyTrackingSecondary(TOKEN, 'claire@exemple.fr', CTX)).kind).toBe('verified');
    expect((await mod.verifyTrackingSecondary(TOKEN, '31000', CTX)).kind).toBe('verified');
    expect(await mod.verifyTrackingSecondary(TOKEN, 'x@y.fr', CTX)).toEqual({ kind: 'neutral' });
    expect(await mod.verifyTrackingSecondary('bad', '31000', CTX)).toEqual({ kind: 'neutral' });
    const gone = build(null);
    expect(await gone.mod.verifyTrackingSecondary(TOKEN, '31000', CTX)).toEqual({ kind: 'neutral' });
  });

  it('rate limits secondary verification', async () => {
    const { mod, find } = build(order(), { allowed: false });
    expect(await mod.verifyTrackingSecondary(TOKEN, '31000', CTX)).toEqual({ kind: 'rate_limited' });
    expect(find).not.toHaveBeenCalled();
  });

  it('labels preorders as awaiting arrival', async () => {
    const { mod } = build(order({ status: 'PREORDER_PAID', consolidatedShipWindow: 'Octobre 2026' }));
    const res = await mod.lookupTrackingByToken(TOKEN, { now: NOW });
    expect(res.kind === 'unverified' && res.summary.statusLabel).toBe("En attente d'arrivage");
  });
});

describe('tracking hardening', () => {
  it('verifies both snapshot emails and rejects others', async () => {
    const { mod } = build(order({ guestEmail: 'a@x.fr', customerEmail: 'b@x.fr' }));
    expect((await mod.verifyTrackingSecondary(TOKEN, 'a@x.fr', CTX)).kind).toBe('verified');
    expect((await mod.verifyTrackingSecondary(TOKEN, 'b@x.fr', CTX)).kind).toBe('verified');
    expect(await mod.verifyTrackingSecondary(TOKEN, 'c@x.fr', CTX)).toEqual({ kind: 'neutral' });
  });

  it.each(['https://evil.example/x', 'http://pay.stripe.com/x'])(
    'rejects receipt URL %s',
    async (url) => {
      const { mod, setOrderReceiptUrl } = build(order(), { receipt: url });
      const res = await mod.verifyTrackingSecondary(TOKEN, '31000', CTX);
      expect(res.kind === 'verified' && res.detail.receiptUrl).toBeNull();
      expect(setOrderReceiptUrl).not.toHaveBeenCalled();
    },
  );

  it('rate limits per order identity across IPs, identically for unknown orders', async () => {
    for (const found of [order(), null]) {
      const counts = new Map<string, number>();
      const find = vi.fn(async () => found);
      const consume = vi.fn(async ({ key, limit }: { key: string; limit: number }) => {
        const n = (counts.get(key) ?? 0) + 1;
        counts.set(key, n);
        return { allowed: n <= limit } as never;
      });
      const mod = createCheckoutOrdersModule({
        repository: {
          withTransaction: vi.fn(),
          releaseDraftBySessionTokenHash: vi.fn(),
          findOrderForTracking: find,
        },
        getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
        getHmacSecret: () => SECRET,
        rateLimitStore: { consume },
      });
      const input = { orderNumber: 'CMD-2026-ABCDEFGHJK', secondary: '99999' };
      for (let i = 1; i <= 10; i += 1) {
        const r = await mod.lookupTrackingByOrderNumber(input, { clientIpKey: `10.0.0.${i}`, now: NOW });
        expect(r.kind).toBe('neutral');
      }
      find.mockClear();
      const r11 = await mod.lookupTrackingByOrderNumber(input, { clientIpKey: '10.0.0.99', now: NOW });
      expect(r11).toEqual({ kind: 'rate_limited' });
      expect(find).not.toHaveBeenCalled();
    }
  });

  it('keeps total and date out of the unverified summary', async () => {
    const { mod } = build(order());
    const res = await mod.lookupTrackingByToken(TOKEN, { now: NOW });
    expect(res.kind).toBe('unverified');
    const json = JSON.stringify(res);
    expect(json).not.toContain('totalTtcCents');
    expect(json).not.toContain('paidAt');
  });
});
