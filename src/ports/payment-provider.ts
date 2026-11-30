export type PaymentIntentStatus =
  | 'requires_payment_method'
  | 'requires_confirmation'
  | 'requires_action'
  | 'processing'
  | 'succeeded'
  | 'canceled';

export interface CreatePaymentIntentInput {
  amountCents: number;
  currency: 'eur';
  checkoutSessionTokenHash: string;
  idempotencyKey: string;
  /** Normalized buyer email; forwarded as Stripe `receipt_email` only (never metadata, never logged). */
  receiptEmail?: string;
  metadata?: Record<string, string>;
}

export interface PaymentIntentResult {
  paymentIntentId: string;
  clientSecret: string;
  status: PaymentIntentStatus;
}

export interface RefundPaymentInput {
  paymentIntentId: string;
  amountCents?: number;
  idempotencyKey: string;
  reason?: string;
}

export interface VerifiedWebhookEvent {
  eventId: string;
  type: string;
  paymentIntentId?: string;
  payload: Record<string, unknown>;
}

/**
 * Payment gateway abstraction (Stripe Deferred Intent / SAQ A in V1).
 */
export interface PaymentProvider {
  createIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult>;
  cancelIntent(paymentIntentId: string): Promise<void>;
  /** Best-effort Stripe hosted receipt URL of the succeeded charge, or null. */
  getReceiptUrl(paymentIntentId: string): Promise<string | null>;
  refundIntent(input: RefundPaymentInput): Promise<{ refundId: string }>;
  verifyWebhook(rawBody: string, signatureHeader: string): Promise<VerifiedWebhookEvent>;
}
