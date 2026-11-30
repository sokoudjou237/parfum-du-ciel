import { createElement, type ReactElement } from 'react';
import { render } from 'react-email';
import type { EmailLogType } from '@/db/schema';
import {
  AUTO_REFUND_SUBJECT,
  AutoRefundEmail,
} from '@/emails/auto-refund';
import {
  LowStockAlertEmail,
  lowStockAlertSubject,
  type LowStockAlertItem,
} from '@/emails/low-stock-alert';
import {
  NewOrderAlertEmail,
  newOrderAlertSubject,
  type NewOrderAlertKind,
  type NewOrderAlertLine,
} from '@/emails/new-order-alert';
import {
  OrderConfirmationEmail,
  orderConfirmationSubject,
  type OrderConfirmationLine,
} from '@/emails/order-confirmation';
import { PASSWORD_RESET_SUBJECT, PasswordResetEmail } from '@/emails/password-reset';
import { PAYMENT_FAILED_SUBJECT, PaymentFailedEmail } from '@/emails/payment-failed';
import type { EmailSender } from '@/ports';
import type { EmailLogRepository } from './repository';

export type { EmailLogRepository, ClaimEmailLogInput } from './repository';
export type { OrderConfirmationLine, LowStockAlertItem, NewOrderAlertKind, NewOrderAlertLine };

export interface OrderConfirmationNotification {
  orderId: string;
  orderNumber: string;
  to: string;
  firstName: string;
  lines: OrderConfirmationLine[];
  discountCents: number;
  shippingLabel: string;
  shippingTotalCents: number;
  totalTtcCents: number;
  vatEnabled: boolean;
  vatCents: number;
  vatMention: string;
  isPreorder: boolean;
  hasPreorderLines: boolean;
  consolidatedShipWindow: string | null;
  isLocalPickup: boolean;
  trackingUrl: string;
  receiptUrl: string | null;
}

export interface PaymentFailedNotification {
  checkoutIntentId: string;
  to: string;
  firstName: string;
  totalTtcCents: number;
  resumeUrl: string;
  reason: 'FAILED' | 'EXPIRED';
}

export interface AutoRefundNotification {
  checkoutIntentId: string;
  to: string;
  firstName: string;
  refundedCents: number;
}

export interface NewOrderAlertNotification {
  orderId: string;
  orderNumber: string;
  to: string;
  kind: NewOrderAlertKind;
  lines: NewOrderAlertLine[];
  totalTtcCents: number;
  shippingZoneLabel: string;
}

export interface LowStockAlertNotification {
  orderId: string;
  orderNumber: string;
  to: string;
  items: LowStockAlertItem[];
}

export interface PasswordResetNotification {
  /** Id of the `verifications` row backing the reset token (journal key). */
  verificationId: string;
  to: string;
  firstName: string;
  resetUrl: string;
}

export interface NotificationsModule {
  sendPasswordReset(input: PasswordResetNotification, now?: Date): Promise<void>;
  sendNewOrderAlert(input: NewOrderAlertNotification, now?: Date): Promise<void>;
  sendLowStockAlert(input: LowStockAlertNotification, now?: Date): Promise<void>;
  sendOrderConfirmation(input: OrderConfirmationNotification, now?: Date): Promise<void>;
  sendPaymentFailedOrExpired(input: PaymentFailedNotification, now?: Date): Promise<void>;
  sendAutoRefund(input: AutoRefundNotification, now?: Date): Promise<void>;
}

export interface NotificationsModuleDeps {
  repository: EmailLogRepository;
  emailSender: EmailSender;
}

interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

async function renderEmail(subject: string, element: ReactElement): Promise<RenderedEmail> {
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  return { subject, html, text };
}

/**
 * Transactional customer emails (idempotent per `(type, relatedId)`).
 * Every send is best-effort: methods never throw and never log recipients or content.
 */
export function createNotificationsModule(deps: NotificationsModuleDeps): NotificationsModule {
  async function sendOnce(params: {
    type: EmailLogType;
    relatedId: string;
    to: string;
    now: Date;
    build: () => Promise<RenderedEmail>;
    tag: string;
  }): Promise<void> {
    const { type, relatedId, now } = params;
    let claimed = false;
    try {
      claimed = await deps.repository.claim({
        type,
        relatedId,
        recipientEmail: params.to,
        now,
      });
    } catch {
      console.error(`[notifications] ${type} journal unavailable (${relatedId})`);
      return;
    }
    if (!claimed) {
      return;
    }

    let messageId: string;
    try {
      const rendered = await params.build();
      const result = await deps.emailSender.send({
        to: params.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: [params.tag],
      });
      messageId = result.messageId;
    } catch {
      console.error(`[notifications] ${type} delivery failed (${relatedId})`);
      try {
        await deps.repository.markFailed({
          type,
          relatedId,
          errorCode: 'SEND_FAILED',
          now,
        });
      } catch {
        console.error(`[notifications] ${type} failure not journaled (${relatedId})`);
      }
      return;
    }

    // The email left: a journal failure must never turn into FAILED (would allow a duplicate).
    try {
      await deps.repository.markSent({ type, relatedId, providerMessageId: messageId, now });
    } catch {
      console.error(`[notifications] ${type} sent but not journaled (${relatedId})`);
    }
  }

  return {
    async sendPasswordReset(input, now = new Date()) {
      await sendOnce({
        type: 'PASSWORD_RESET',
        relatedId: input.verificationId,
        to: input.to,
        now,
        tag: 'password_reset',
        build: () =>
          renderEmail(
            PASSWORD_RESET_SUBJECT,
            createElement(PasswordResetEmail, {
              firstName: input.firstName,
              resetUrl: input.resetUrl,
            }),
          ),
      });
    },

    async sendOrderConfirmation(input, now = new Date()) {
      await sendOnce({
        type: 'ORDER_CONFIRMATION',
        relatedId: input.orderId,
        to: input.to,
        now,
        tag: 'order_confirmation',
        build: () =>
          renderEmail(
            orderConfirmationSubject(input.orderNumber, input.isPreorder),
            createElement(OrderConfirmationEmail, {
              firstName: input.firstName,
              orderNumber: input.orderNumber,
              lines: input.lines,
              discountCents: input.discountCents,
              shippingLabel: input.shippingLabel,
              shippingTotalCents: input.shippingTotalCents,
              totalTtcCents: input.totalTtcCents,
              vatEnabled: input.vatEnabled,
              vatCents: input.vatCents,
              vatMention: input.vatMention,
              isPreorder: input.isPreorder,
              hasPreorderLines: input.hasPreorderLines,
              consolidatedShipWindow: input.consolidatedShipWindow,
              isLocalPickup: input.isLocalPickup,
              trackingUrl: input.trackingUrl,
              receiptUrl: input.receiptUrl,
            }),
          ),
      });
    },

    async sendPaymentFailedOrExpired(input, now = new Date()) {
      await sendOnce({
        type: 'PAYMENT_FAILED_OR_EXPIRED',
        relatedId: input.checkoutIntentId,
        to: input.to,
        now,
        tag: 'payment_failed',
        build: () =>
          renderEmail(
            PAYMENT_FAILED_SUBJECT,
            createElement(PaymentFailedEmail, {
              firstName: input.firstName,
              totalTtcCents: input.totalTtcCents,
              resumeUrl: input.resumeUrl,
              reason: input.reason,
            }),
          ),
      });
    },

    async sendAutoRefund(input, now = new Date()) {
      await sendOnce({
        type: 'AUTO_REFUND',
        relatedId: input.checkoutIntentId,
        to: input.to,
        now,
        tag: 'auto_refund',
        build: () =>
          renderEmail(
            AUTO_REFUND_SUBJECT,
            createElement(AutoRefundEmail, {
              firstName: input.firstName,
              refundedCents: input.refundedCents,
            }),
          ),
      });
    },

    async sendNewOrderAlert(input, now = new Date()) {
      await sendOnce({
        type: 'NEW_ORDER_ALERT',
        relatedId: input.orderId,
        to: input.to,
        now,
        tag: 'new_order_alert',
        build: () =>
          renderEmail(
            newOrderAlertSubject(input.orderNumber),
            createElement(NewOrderAlertEmail, {
              orderNumber: input.orderNumber,
              kind: input.kind,
              lines: input.lines,
              totalTtcCents: input.totalTtcCents,
              shippingZoneLabel: input.shippingZoneLabel,
            }),
          ),
      });
    },

    async sendLowStockAlert(input, now = new Date()) {
      if (input.items.length === 0) {
        return;
      }
      await sendOnce({
        type: 'LOW_STOCK_ALERT',
        relatedId: input.orderId,
        to: input.to,
        now,
        tag: 'low_stock_alert',
        build: () =>
          renderEmail(
            lowStockAlertSubject(input.items.length),
            createElement(LowStockAlertEmail, {
              orderNumber: input.orderNumber,
              items: input.items,
            }),
          ),
      });
    },
  };
}
