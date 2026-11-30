import Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';
import { createStripePaymentProvider, type StripeClientLike } from '@/infra/stripe';

function makeMockStripeClient(
  overrides: Partial<StripeClientLike> = {},
): StripeClientLike {
  return {
    paymentIntents: {
      create: vi.fn(async () => ({
        id: 'pi_test_123',
        client_secret: 'pi_test_123_secret_abc',
        status: 'requires_payment_method',
      })),
      retrieve: vi.fn(async () => ({
        latest_charge: { receipt_url: 'https://pay.stripe.com/receipts/abc' },
      })),
      cancel: vi.fn(async () => ({
        id: 'pi_test_123',
        status: 'canceled',
      })),
      ...overrides.paymentIntents,
    },
    refunds: {
      create: vi.fn(async () => ({
        id: 're_test_456',
      })),
      ...overrides.refunds,
    },
    ...(overrides.webhooks ? { webhooks: overrides.webhooks } : {}),
  };
}

describe('StripePaymentProvider (AD-1 / AD-4)', () => {
  it('does not throw eagerly when STRIPE_SECRET_KEY is absent and fails closed only on API call', async () => {
    const provider = createStripePaymentProvider({ secretKey: '' });
    await expect(
      provider.createIntent({
        amountCents: 3200,
        currency: 'eur',
        checkoutSessionTokenHash: 'hash-123',
        idempotencyKey: 'intent-1',
      }),
    ).rejects.toThrow(/STRIPE_SECRET_KEY/);
  });

  it('creates an EUR PaymentIntent with automatic_payment_methods and idempotencyKey', async () => {
    const mockClient = makeMockStripeClient();
    const provider = createStripePaymentProvider({ client: mockClient });

    const result = await provider.createIntent({
      amountCents: 4490,
      currency: 'eur',
      checkoutSessionTokenHash: 'session-hash-xyz',
      idempotencyKey: 'checkout-intent-uuid-1',
      metadata: {
        checkout_intent_id: 'checkout-intent-uuid-1',
        order_type: 'PREORDER',
      },
    });

    expect(mockClient.paymentIntents.create).toHaveBeenCalledWith(
      {
        amount: 4490,
        currency: 'eur',
        automatic_payment_methods: { enabled: true },
        metadata: {
          checkout_session_token_hash: 'session-hash-xyz',
          checkout_intent_id: 'checkout-intent-uuid-1',
          order_type: 'PREORDER',
        },
      },
      { idempotencyKey: 'checkout-intent-uuid-1' },
    );
    expect(result).toEqual({
      paymentIntentId: 'pi_test_123',
      clientSecret: 'pi_test_123_secret_abc',
      status: 'requires_payment_method',
    });
  });

  it('throws if Stripe returns a PaymentIntent without client_secret', async () => {
    const mockClient = makeMockStripeClient({
      paymentIntents: {
        create: vi.fn(async () => ({
          id: 'pi_missing_secret',
          client_secret: null,
          status: 'requires_payment_method',
        })),
        retrieve: vi.fn(),
        cancel: vi.fn(),
      },
    });
    const provider = createStripePaymentProvider({ client: mockClient });

    await expect(
      provider.createIntent({
        amountCents: 3200,
        currency: 'eur',
        checkoutSessionTokenHash: 'hash',
        idempotencyKey: 'idemp-1',
      }),
    ).rejects.toThrow(/client_secret/);
  });

  it('cancelIntent tolerates already succeeded and already canceled errors, while rethrowing unexpected errors', async () => {
    const cancelMock = vi
      .fn()
      .mockResolvedValueOnce({ id: 'pi_1', status: 'canceled' })
      .mockRejectedValueOnce(
        Object.assign(
          new Error('You cannot cancel this PaymentIntent because it has a status of succeeded (already succeeded).'),
          {
            code: 'payment_intent_unexpected_state',
            payment_intent: { status: 'succeeded' },
          },
        ),
      )
      .mockRejectedValueOnce(
        Object.assign(new Error('PaymentIntent already succeeded'), {
          code: 'payment_intent_unexpected_state',
        }),
      )
      .mockRejectedValueOnce(
        Object.assign(new Error('PaymentIntent already canceled'), {
          code: 'payment_intent_unexpected_state',
          payment_intent: { status: 'canceled' },
        }),
      )
      .mockRejectedValueOnce(new Error('Stripe upstream timeout'));

    const mockClient = makeMockStripeClient({
      paymentIntents: {
        create: vi.fn(),
        retrieve: vi.fn(),
        cancel: cancelMock,
      },
    });
    const provider = createStripePaymentProvider({ client: mockClient });

    await expect(provider.cancelIntent('pi_1')).resolves.toBeUndefined();
    await expect(provider.cancelIntent('pi_2')).resolves.toBeUndefined();
    await expect(provider.cancelIntent('pi_3')).resolves.toBeUndefined();
    await expect(provider.cancelIntent('pi_4')).resolves.toBeUndefined();
    await expect(provider.cancelIntent('pi_5')).rejects.toThrow(/upstream timeout/);
  });

  it('refundIntent forwards amountCents, idempotencyKey, and maps custom reasons to metadata', async () => {
    const mockClient = makeMockStripeClient();
    const provider = createStripePaymentProvider({ client: mockClient });

    const res1 = await provider.refundIntent({
      paymentIntentId: 'pi_test_123',
      amountCents: 1500,
      idempotencyKey: 'refund-1',
      reason: 'requested_by_customer',
    });
    expect(res1).toEqual({ refundId: 're_test_456' });
    expect(mockClient.refunds.create).toHaveBeenNthCalledWith(
      1,
      {
        payment_intent: 'pi_test_123',
        amount: 1500,
        reason: 'requested_by_customer',
      },
      { idempotencyKey: 'refund-1' },
    );

    await provider.refundIntent({
      paymentIntentId: 'pi_test_123',
      idempotencyKey: 'refund-2',
      reason: 'oversold_late_recovery',
    });
    expect(mockClient.refunds.create).toHaveBeenNthCalledWith(
      2,
      {
        payment_intent: 'pi_test_123',
        metadata: { reason: 'oversold_late_recovery' },
      },
      { idempotencyKey: 'refund-2' },
    );
  });

  it('verifyWebhook verifies raw payload signature via Stripe.webhooks and extracts paymentIntentId', async () => {
    const webhookSecret = 'whsec_test_secret_123456';
    const rawPayload = JSON.stringify({
      id: 'evt_test_1',
      object: 'event',
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_webhook_999',
          object: 'payment_intent',
          amount: 4490,
          currency: 'eur',
        },
      },
    });
    const sigHeader = Stripe.webhooks.generateTestHeaderString({
      payload: rawPayload,
      secret: webhookSecret,
    });

    const provider = createStripePaymentProvider({ webhookSecret });
    const verified = await provider.verifyWebhook(rawPayload, sigHeader);

    expect(verified.eventId).toBe('evt_test_1');
    expect(verified.type).toBe('payment_intent.succeeded');
    expect(verified.paymentIntentId).toBe('pi_webhook_999');

    await expect(
      provider.verifyWebhook(rawPayload, 't=123,v1=invalid'),
    ).rejects.toThrow();
    await expect(provider.verifyWebhook(rawPayload, '')).rejects.toThrow(
      /stripe-signature/,
    );
  });
});

describe('receipts', () => {
  it('forwards receiptEmail as receipt_email, never in metadata', async () => {
    const mockClient = makeMockStripeClient();
    const provider = createStripePaymentProvider({ client: mockClient });
    await provider.createIntent({
      amountCents: 1000,
      currency: 'eur',
      checkoutSessionTokenHash: 'h',
      idempotencyKey: 'k',
      receiptEmail: 'claire@exemple.fr',
    });
    const params = (mockClient.paymentIntents.create as ReturnType<typeof vi.fn>).mock
      .calls[0]![0] as { receipt_email?: string; metadata: Record<string, string> };
    expect(params.receipt_email).toBe('claire@exemple.fr');
    expect(JSON.stringify(params.metadata)).not.toContain('claire');
  });

  it('getReceiptUrl expands latest_charge and returns receipt_url', async () => {
    const mockClient = makeMockStripeClient();
    const provider = createStripePaymentProvider({ client: mockClient });
    expect(await provider.getReceiptUrl('pi_1')).toBe('https://pay.stripe.com/receipts/abc');
    expect(mockClient.paymentIntents.retrieve).toHaveBeenCalledWith('pi_1', {
      expand: ['latest_charge'],
    });
  });

  it('getReceiptUrl returns null when no charge is expanded', async () => {
    const mockClient = makeMockStripeClient({
      paymentIntents: {
        retrieve: vi.fn(async () => ({ latest_charge: 'ch_1' })),
      } as unknown as StripeClientLike['paymentIntents'],
    });
    const provider = createStripePaymentProvider({ client: mockClient });
    expect(await provider.getReceiptUrl('pi_1')).toBeNull();
  });
});
