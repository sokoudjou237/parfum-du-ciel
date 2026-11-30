import Stripe from 'stripe';
import type {
  CreatePaymentIntentInput,
  PaymentIntentResult,
  PaymentIntentStatus,
  PaymentProvider,
  RefundPaymentInput,
  VerifiedWebhookEvent,
} from '@/ports';

export interface StripeClientLike {
  paymentIntents: {
    create(
      params: Stripe.PaymentIntentCreateParams,
      options?: Stripe.RequestOptions,
    ): Promise<Pick<Stripe.PaymentIntent, 'id' | 'client_secret' | 'status'>>;
    retrieve(
      id: string,
      params?: Stripe.PaymentIntentRetrieveParams,
      options?: Stripe.RequestOptions,
    ): Promise<{ latest_charge?: unknown }>;
    cancel(
      id: string,
      params?: Stripe.PaymentIntentCancelParams,
      options?: Stripe.RequestOptions,
    ): Promise<Pick<Stripe.PaymentIntent, 'id' | 'status'>>;
  };
  refunds: {
    create(
      params: Stripe.RefundCreateParams,
      options?: Stripe.RequestOptions,
    ): Promise<Pick<Stripe.Refund, 'id'>>;
  };
  webhooks?: {
    constructEvent(
      payload: string | Buffer,
      header: string | string[],
      secret: string,
    ): Stripe.Event;
  };
}

export interface StripePaymentProviderOptions {
  secretKey?: string;
  webhookSecret?: string;
  client?: StripeClientLike;
  timeoutMs?: number;
}

const VALID_INTENT_STATUSES = new Set<PaymentIntentStatus>([
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
  'processing',
  'succeeded',
  'canceled',
]);

const VALID_STRIPE_REFUND_REASONS = new Set<Stripe.RefundCreateParams.Reason>([
  'duplicate',
  'fraudulent',
  'requested_by_customer',
]);

function mapPaymentIntentStatus(status: string): PaymentIntentStatus {
  if (VALID_INTENT_STATUSES.has(status as PaymentIntentStatus)) {
    return status as PaymentIntentStatus;
  }
  return 'requires_payment_method';
}

function isCancelToleratedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as {
    code?: unknown;
    message?: unknown;
    payment_intent?: { status?: unknown };
  };
  const message = typeof err.message === 'string' ? err.message : '';
  const code = typeof err.code === 'string' ? err.code : '';
  const piStatus =
    err.payment_intent && typeof err.payment_intent.status === 'string'
      ? err.payment_intent.status
      : '';

  if (piStatus === 'succeeded' || piStatus === 'canceled') {
    return true;
  }
  if (/already succeeded|status of succeeded|already been canceled|status of canceled/i.test(message)) {
    return true;
  }
  if (
    code === 'payment_intent_unexpected_state' &&
    /succeeded|canceled/i.test(message)
  ) {
    return true;
  }
  return false;
}

function extractPaymentIntentId(obj: unknown): string | undefined {
  if (!obj || typeof obj !== 'object') {
    return undefined;
  }
  const record = obj as Record<string, unknown>;
  if (record.object === 'payment_intent' && typeof record.id === 'string') {
    return record.id;
  }
  if (typeof record.payment_intent === 'string' && record.payment_intent.length > 0) {
    return record.payment_intent;
  }
  if (
    record.payment_intent &&
    typeof record.payment_intent === 'object' &&
    typeof (record.payment_intent as Record<string, unknown>).id === 'string'
  ) {
    return (record.payment_intent as Record<string, unknown>).id as string;
  }
  return undefined;
}

/**
 * Stripe implementation of `PaymentProvider` (AD-1 / AD-4).
 * Never instantiated eagerly with missing keys so dev/CI builds without Stripe keys succeed.
 */
export function createStripePaymentProvider(
  options: StripePaymentProviderOptions = {},
): PaymentProvider {
  let cachedClient: StripeClientLike | null = options.client ?? null;
  let cachedSecretKey: string | null = null;

  function resolveClient(): StripeClientLike {
    if (options.client) {
      return options.client;
    }
    const secretKey = (options.secretKey ?? process.env.STRIPE_SECRET_KEY ?? '').trim();
    if (!secretKey) {
      throw new Error('STRIPE_SECRET_KEY is not configured');
    }
    if (!cachedClient || cachedSecretKey !== secretKey) {
      cachedClient = new Stripe(secretKey, {
        typescript: true,
        maxNetworkRetries: 1,
        timeout: options.timeoutMs ?? 15_000,
      });
      cachedSecretKey = secretKey;
    }
    return cachedClient;
  }

  return {
    async createIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult> {
      const client = resolveClient();
      const intent = await client.paymentIntents.create(
        {
          amount: input.amountCents,
          currency: input.currency,
          automatic_payment_methods: {
            enabled: true,
          },
          ...(input.receiptEmail ? { receipt_email: input.receiptEmail } : {}),
          metadata: {
            checkout_session_token_hash: input.checkoutSessionTokenHash,
            ...(input.metadata ?? {}),
          },
        },
        {
          idempotencyKey: input.idempotencyKey,
        },
      );

      if (!intent.client_secret || typeof intent.client_secret !== 'string') {
        throw new Error('Stripe PaymentIntent did not return a client_secret');
      }

      return {
        paymentIntentId: intent.id,
        clientSecret: intent.client_secret,
        status: mapPaymentIntentStatus(intent.status),
      };
    },

    async getReceiptUrl(paymentIntentId: string): Promise<string | null> {
      const trimmedId = paymentIntentId.trim();
      if (!trimmedId) {
        return null;
      }
      const client = resolveClient();
      const intent = await client.paymentIntents.retrieve(trimmedId, {
        expand: ['latest_charge'],
      });
      const charge = intent.latest_charge;
      if (charge && typeof charge === 'object') {
        const url = (charge as { receipt_url?: unknown }).receipt_url;
        if (typeof url === 'string' && url.length > 0) {
          return url;
        }
      }
      return null;
    },

    async cancelIntent(paymentIntentId: string): Promise<void> {
      const trimmedId = paymentIntentId.trim();
      if (!trimmedId) {
        return;
      }
      const client = resolveClient();
      try {
        await client.paymentIntents.cancel(trimmedId);
      } catch (error) {
        if (isCancelToleratedError(error)) {
          return;
        }
        throw error;
      }
    },

    async refundIntent(input: RefundPaymentInput): Promise<{ refundId: string }> {
      const client = resolveClient();
      const reason = input.reason?.trim();
      const stripeReason =
        reason && VALID_STRIPE_REFUND_REASONS.has(reason as Stripe.RefundCreateParams.Reason)
          ? (reason as Stripe.RefundCreateParams.Reason)
          : undefined;

      const refund = await client.refunds.create(
        {
          payment_intent: input.paymentIntentId,
          ...(input.amountCents !== undefined ? { amount: input.amountCents } : {}),
          ...(stripeReason ? { reason: stripeReason } : {}),
          ...(reason && !stripeReason ? { metadata: { reason } } : {}),
        },
        {
          idempotencyKey: input.idempotencyKey,
        },
      );

      return { refundId: refund.id };
    },

    async verifyWebhook(
      rawBody: string,
      signatureHeader: string,
    ): Promise<VerifiedWebhookEvent> {
      const webhookSecret = (
        options.webhookSecret ??
        process.env.STRIPE_WEBHOOK_SECRET ??
        ''
      ).trim();

      if (!webhookSecret) {
        throw new Error('STRIPE_WEBHOOK_SECRET is not configured');
      }
      if (!signatureHeader || signatureHeader.trim().length === 0) {
        throw new Error('Missing stripe-signature header');
      }

      const webhooksHelper = options.client?.webhooks ?? Stripe.webhooks;
      const event = webhooksHelper.constructEvent(
        rawBody,
        signatureHeader,
        webhookSecret,
      );

      const paymentIntentId = extractPaymentIntentId(event.data?.object);

      return {
        eventId: event.id,
        type: event.type,
        ...(paymentIntentId ? { paymentIntentId } : {}),
        payload:
          event.data?.object && typeof event.data.object === 'object'
            ? (event.data.object as unknown as Record<string, unknown>)
            : {},
      };
    },
  };
}
