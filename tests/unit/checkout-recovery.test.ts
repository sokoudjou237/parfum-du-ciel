import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { CheckoutCustomerSnapshot, CheckoutIntentStatus } from '@/db/schema';
import { createCheckoutOrdersModule, sha256Hex } from '@/modules/checkout-orders';
import type { RecoveryIntentRecord } from '@/modules/checkout-orders';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

const TOKEN = 'a'.repeat(64);
const CUSTOMER: CheckoutCustomerSnapshot = {
  email: 'claire@exemple.fr',
  firstName: 'Claire',
  lastName: 'Dupont',
  phone: null,
  addressLine1: '10 rue de Metz',
  addressLine2: null,
  postalCode: '31000',
  city: 'Toulouse',
  countryCode: 'FR',
  billingSameAsShipping: true,
  billingFullName: null,
  billingAddressLine1: null,
  billingPostalCode: null,
  billingCity: null,
  billingCountryCode: null,
};

function record(status: CheckoutIntentStatus): RecoveryIntentRecord {
  return {
    status,
    promoCode: 'BIENVENUE',
    customerSnapshot: CUSTOMER,
    itemsSnapshot: [
      {
        productId: randomUUID(),
        slug: 's',
        sku: 'SKU',
        title: 'Bougie',
        unitPriceCents: 100,
        quantity: 2,
        reservedPool: 'CLASSIC',
        shipWindow: null,
        weightGrams: 10,
        shippingFormat: 'STANDARD',
        lineSubtotalCents: 200,
        lineAutoDiscountCents: 0,
        linePromoDiscountCents: 0,
        lineTotalCents: 200,
      },
    ],
  };
}

function build(found: RecoveryIntentRecord | null, allowed = true) {
  const find = vi.fn(async () => found);
  const consume = vi.fn(async () => ({ allowed }) as never);
  const mod = createCheckoutOrdersModule({
    repository: {
      withTransaction: vi.fn(),
      releaseDraftBySessionTokenHash: vi.fn(),
      findRecoveryIntentByTokenHash: find,
    },
    getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    rateLimitStore: { consume },
  });
  return { mod, find, consume };
}

describe('getRecoveryIntent', () => {
  it.each(['INITIATED', 'PAYMENT_CREATED', 'EXPIRED', 'RELEASED', 'EXPIRED_REFUNDED', 'OVERSOLD_REFUNDED'] as const)(
    'is resumable for %s and looks up by sha256(token)',
    async (status) => {
      const { mod, find } = build(record(status));
      const res = await mod.getRecoveryIntent(TOKEN, { clientIpKey: '1.1.1.1' });
      expect(res.kind).toBe('resumable');
      expect(find).toHaveBeenCalledWith(sha256Hex(TOKEN));
    },
  );

  it.each(['CONFIRMED', 'EXPIRED_RECOVERY_CONFIRMED'] as const)(
    'returns confirmed without items for %s',
    async (status) => {
      const { mod } = build(record(status));
      expect(await mod.getRecoveryIntent(TOKEN, { clientIpKey: 'ip' })).toEqual({
        kind: 'confirmed',
      });
    },
  );

  it('returns identical invalid for unknown and malformed tokens', async () => {
    const unknown = build(null);
    expect(await unknown.mod.getRecoveryIntent(TOKEN, { clientIpKey: 'ip' })).toEqual({
      kind: 'invalid',
    });
    const malformed = build(record('EXPIRED'));
    expect(await malformed.mod.getRecoveryIntent('zz', { clientIpKey: 'ip' })).toEqual({
      kind: 'invalid',
    });
    expect(malformed.find).not.toHaveBeenCalled();
  });

  it('rate limits without reading the intent', async () => {
    const { mod, find } = build(record('EXPIRED'), false);
    expect(await mod.getRecoveryIntent(TOKEN, { clientIpKey: 'ip' })).toEqual({
      kind: 'rate_limited',
    });
    expect(find).not.toHaveBeenCalled();
  });

  it('consumes the IP quota with limit 15 / 900 s and an IP-bound key', async () => {
    const { mod, consume } = build(record('EXPIRED'));
    await mod.getRecoveryIntent(TOKEN, { clientIpKey: '9.9.9.9' });
    expect(consume).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 15, windowSeconds: 900, key: expect.stringContaining('9.9.9.9') }),
    );
  });

  it('returns error (not invalid) on rate-limit store or repository failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = build(record('EXPIRED'));
    a.consume.mockRejectedValueOnce(new Error('db'));
    expect(await a.mod.getRecoveryIntent(TOKEN, { clientIpKey: 'ip' })).toEqual({ kind: 'error' });
    const b = build(null);
    b.find.mockRejectedValueOnce(new Error('db'));
    expect(await b.mod.getRecoveryIntent(TOKEN, { clientIpKey: 'ip' })).toEqual({ kind: 'error' });
  });

  it('never logs the token on failure', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { mod, find } = build(null);
    find.mockRejectedValueOnce(new Error(TOKEN));
    expect(await mod.getRecoveryIntent(TOKEN, { clientIpKey: 'ip' })).toEqual({
      kind: 'error',
    });
    expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN);
  });
});
