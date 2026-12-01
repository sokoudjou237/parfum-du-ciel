import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import {
  checkoutIntents,
  emailLogs,
  orders,
  paymentIncidents,
  products,
  shippingRates,
  shippingZones,
  stockReservations,
  webhookEvents,
} from '@/db/schema';
import { createPgCheckoutRepository, createPgEmailLogRepository } from '@/infra/db';
import { createResendEmailSender } from '@/infra/resend';
import {
  createCheckoutOrdersModule,
  deriveRecoveryToken,
  deriveTrackingToken,
  sha256Hex,
  type CheckoutRepository,
} from '@/modules/checkout-orders';
import {
  createNotificationsModule,
  type EmailLogRepository,
  type NotificationsModule,
} from '@/modules/notifications';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';
import type { EmailSender, PaymentProvider, SendEmailInput, VerifiedWebhookEvent } from '@/ports';

const SECRET = 'notif-test-hmac-secret';
const SITE = 'https://shop.example.test';

const CUSTOMER = {
  email: 'claire@exemple.fr',
  firstName: 'Claire',
  lastName: 'Dupont',
  addressLine1: '10 rue de Metz',
  postalCode: '31000',
  city: 'Toulouse',
  countryCode: 'FR',
};

function memoryLogRepo() {
  const rows = new Map<string, { status: string; messageId?: string; recipient: string }>();
  const repo: EmailLogRepository = {
    async claim(i) {
      const key = `${i.type}:${i.relatedId}`;
      const existing = rows.get(key);
      if (!existing) {
        rows.set(key, { status: 'PENDING', recipient: i.recipientEmail });
        return true;
      }
      if (existing.status === 'FAILED') {
        existing.status = 'PENDING';
        return true;
      }
      return false;
    },
    async markSent(i) {
      Object.assign(rows.get(`${i.type}:${i.relatedId}`)!, {
        status: 'SENT',
        messageId: i.providerMessageId,
      });
    },
    async markFailed(i) {
      rows.get(`${i.type}:${i.relatedId}`)!.status = 'FAILED';
    },
  };
  return { rows, repo };
}

function fakeSender(): EmailSender & { send: ReturnType<typeof vi.fn> } {
  return { send: vi.fn(async () => ({ messageId: 'msg_1' })) };
}

describe('token derivation', () => {
  it('derives deterministic 256-bit hex tokens with domain separation', () => {
    const r = deriveRecoveryToken(SECRET, 'intent-1');
    expect(r.rawToken).toMatch(/^[0-9a-f]{64}$/);
    expect(r.tokenHash).toBe(sha256Hex(r.rawToken));
    expect(deriveRecoveryToken(SECRET, 'intent-1')).toEqual(r);
    expect(deriveRecoveryToken(SECRET, 'intent-2').rawToken).not.toBe(r.rawToken);
    const t = deriveTrackingToken(SECRET, 'CMD-2026-ABCDEFGHJK');
    expect(t.rawToken).toMatch(/^[0-9a-f]{64}$/);
    expect(deriveTrackingToken('other', 'CMD-2026-ABCDEFGHJK').rawToken).not.toBe(t.rawToken);
    // 'recovery:' / 'tracking:' prefixes: same value never yields the same token.
    expect(deriveRecoveryToken(SECRET, 'x').rawToken).not.toBe(
      deriveTrackingToken(SECRET, 'x').rawToken,
    );
  });
});

describe('notifications module', () => {
  const orderInput = {
    orderId: randomUUID(),
    orderNumber: 'CMD-2026-ABCDEFGHJK',
    to: 'claire@exemple.fr',
    firstName: 'Claire',
    lines: [
      { title: 'Oud Royal', quantity: 2, lineTotalCents: 5000, isPreorder: true, shipWindow: 'Mi-décembre 2026' },
    ],
    discountCents: 0,
    shippingLabel: 'Retrait Toulouse',
    shippingTotalCents: 0,
    totalTtcCents: 5000,
    vatEnabled: false,
    vatCents: 0,
    vatMention: 'TVA non applicable, art. 293 B du CGI',
    isPreorder: true,
    hasPreorderLines: true,
    consolidatedShipWindow: 'Mi-décembre 2026',
    isLocalPickup: true,
    trackingUrl: `${SITE}/suivi/abc`,
    receiptUrl: 'https://pay.stripe.com/receipts/x',
  };

  it('renders a French confirmation with order number, VAT mention, preorder, pickup, tracking and receipt', async () => {
    const { repo, rows } = memoryLogRepo();
    const sender = fakeSender();
    const mod = createNotificationsModule({ repository: repo, emailSender: sender });
    await mod.sendOrderConfirmation(orderInput);
    expect(sender.send).toHaveBeenCalledTimes(1);
    const sent = sender.send.mock.calls[0]![0] as SendEmailInput;
    expect(sent.to).toBe('claire@exemple.fr');
    expect(sent.subject).toContain('CMD-2026-ABCDEFGHJK');
    expect(sent.html).toContain('lang="fr"');
    expect(sent.html).toContain('#C5A049');
    for (const needle of [
      'CMD-2026-ABCDEFGHJK',
      'art. 293 B du CGI',
      'Mi-décembre 2026',
      'Retrait à Toulouse',
      `${SITE}/suivi/abc`,
      'https://pay.stripe.com/receipts/x',
    ]) {
      expect(sent.html).toContain(needle);
      expect(sent.text).toContain(needle);
    }
    expect(sent.text.length).toBeGreaterThan(50);
    expect(rows.get(`ORDER_CONFIRMATION:${orderInput.orderId}`)).toMatchObject({
      status: 'SENT',
      messageId: 'msg_1',
    });
  });

  it('never sends twice for the same (type, related id)', async () => {
    const { repo } = memoryLogRepo();
    const sender = fakeSender();
    const mod = createNotificationsModule({ repository: repo, emailSender: sender });
    await mod.sendOrderConfirmation(orderInput);
    await mod.sendOrderConfirmation(orderInput);
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it('journals FAILED without throwing or logging recipient/content, then allows a retry', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { repo, rows } = memoryLogRepo();
    const sender = fakeSender();
    sender.send.mockRejectedValueOnce(new Error('resend down claire@exemple.fr'));
    const mod = createNotificationsModule({ repository: repo, emailSender: sender });
    await expect(mod.sendOrderConfirmation(orderInput)).resolves.toBeUndefined();
    expect(rows.get(`ORDER_CONFIRMATION:${orderInput.orderId}`)!.status).toBe('FAILED');
    const logged = JSON.stringify(errors.mock.calls);
    expect(logged).not.toContain('claire');
    expect(logged).not.toContain('Oud');
    await mod.sendOrderConfirmation(orderInput);
    expect(rows.get(`ORDER_CONFIRMATION:${orderInput.orderId}`)!.status).toBe('SENT');
    errors.mockRestore();
  });

  it('a markSent failure after a successful send never marks FAILED nor resends', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { repo } = memoryLogRepo();
    const markFailed = vi.fn(repo.markFailed);
    const sender = fakeSender();
    const mod = createNotificationsModule({
      repository: {
        ...repo,
        markFailed,
        markSent: vi.fn(async () => {
          throw new Error('db down');
        }),
      },
      emailSender: sender,
    });
    await expect(mod.sendOrderConfirmation(orderInput)).resolves.toBeUndefined();
    await mod.sendOrderConfirmation(orderInput);
    expect(markFailed).not.toHaveBeenCalled();
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errors.mock.calls)).not.toContain('claire');
    errors.mockRestore();
  });

  it('renders the admin new-order alert without any PII and sends it once', async () => {
    const { repo, rows } = memoryLogRepo();
    const sender = fakeSender();
    const mod = createNotificationsModule({ repository: repo, emailSender: sender });
    const input = {
      orderId: randomUUID(),
      orderNumber: 'CMD-2026-ABCDEFGHJK',
      to: 'admin@boutique.fr',
      kind: 'MIXED' as const,
      lines: [
        { title: 'Oud Royal', quantity: 2, lineTotalCents: 5000, isPreorder: true },
        { title: 'Ambre', quantity: 1, lineTotalCents: 2500, isPreorder: false },
      ],
      totalTtcCents: 7500,
      shippingZoneLabel: 'Retrait Toulouse',
    };
    await mod.sendNewOrderAlert(input);
    await mod.sendNewOrderAlert(input);
    expect(sender.send).toHaveBeenCalledTimes(1);
    const sent = sender.send.mock.calls[0]![0] as SendEmailInput;
    expect(sent.to).toBe('admin@boutique.fr');
    expect(sent.subject).toContain('CMD-2026-ABCDEFGHJK');
    for (const needle of ['CMD-2026-ABCDEFGHJK', 'mixte', 'Oud Royal', 'Ambre', 'Retrait Toulouse']) {
      expect(sent.text).toContain(needle);
    }
    expect(sent.text).not.toMatch(/@exemple|Dupont|rue de/);
    expect(rows.get(`NEW_ORDER_ALERT:${input.orderId}`)).toMatchObject({ status: 'SENT' });
  });

  it('renders one low-stock alert listing every product that crossed the threshold', async () => {
    const { repo, rows } = memoryLogRepo();
    const sender = fakeSender();
    const mod = createNotificationsModule({ repository: repo, emailSender: sender });
    const input = {
      orderId: randomUUID(),
      orderNumber: 'CMD-2026-ABCDEFGHJK',
      to: 'admin@boutique.fr',
      items: [
        { productId: 'p1', title: 'Oud Royal', pool: 'CLASSIC' as const, remaining: 3, threshold: 3 },
        { productId: 'p2', title: 'Ambre', pool: 'PREORDER' as const, remaining: 2, threshold: 3 },
      ],
    };
    await mod.sendLowStockAlert(input);
    await mod.sendLowStockAlert(input);
    expect(sender.send).toHaveBeenCalledTimes(1);
    const sent = sender.send.mock.calls[0]![0] as SendEmailInput;
    for (const needle of ['Oud Royal', 'Ambre', 'quota précommande restant', 'stock restant']) {
      expect(sent.text).toContain(needle);
    }
    expect(rows.get(`LOW_STOCK_ALERT:${input.orderId}`)).toMatchObject({ status: 'SENT' });
    await mod.sendLowStockAlert({ ...input, orderId: randomUUID(), items: [] });
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it('renders failed/expired and auto-refund emails', async () => {
    const { repo } = memoryLogRepo();
    const sender = fakeSender();
    const mod = createNotificationsModule({ repository: repo, emailSender: sender });
    await mod.sendPaymentFailedOrExpired({
      checkoutIntentId: randomUUID(),
      to: 'a@b.fr',
      firstName: 'Claire',
      totalTtcCents: 2500,
      resumeUrl: `${SITE}/commande/reprise/tok`,
      reason: 'EXPIRED',
    });
    await mod.sendAutoRefund({
      checkoutIntentId: randomUUID(),
      to: 'a@b.fr',
      firstName: 'Claire',
      refundedCents: 5000,
    });
    const [failed, refund] = sender.send.mock.calls.map((c) => c[0] as SendEmailInput);
    expect(failed!.html).toContain(`${SITE}/commande/reprise/tok`);
    expect(failed!.text).toContain('/commande/reprise/tok');
    expect(refund!.text).toMatch(/50,00/);
    expect(refund!.text).toContain('Aucune commande');
  });

  it('renders the password reset email once per verification id and never throws on outage', async () => {
    const { repo, rows } = memoryLogRepo();
    const sender = fakeSender();
    const mod = createNotificationsModule({ repository: repo, emailSender: sender });
    const verificationId = randomUUID();
    const input = {
      verificationId,
      to: 'claire@exemple.fr',
      firstName: 'Claire',
      resetUrl: `${SITE}/connexion/reinitialiser?token=tok123`,
    };
    await mod.sendPasswordReset(input);
    await mod.sendPasswordReset(input);
    expect(sender.send).toHaveBeenCalledTimes(1);
    const sent = sender.send.mock.calls[0]![0] as SendEmailInput;
    expect(sent.subject).toBe('Réinitialisation de votre mot de passe');
    expect(sent.html).toContain(`${SITE}/connexion/reinitialiser?token=tok123`);
    expect(sent.text).toContain('1 heure');
    expect(rows.get(`PASSWORD_RESET:${verificationId}`)).toMatchObject({ status: 'SENT' });

    vi.spyOn(console, 'error').mockImplementation(() => {});
    sender.send.mockRejectedValueOnce(new Error('resend down'));
    const failedId = randomUUID();
    await expect(mod.sendPasswordReset({ ...input, verificationId: failedId })).resolves.toBeUndefined();
    expect(rows.get(`PASSWORD_RESET:${failedId}`)).toMatchObject({ status: 'FAILED' });
  });

  it('is a safe no-op against the network without RESEND_API_KEY but keeps a SENT journal row', async () => {
    const { repo, rows } = memoryLogRepo();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const noKey = createResendEmailSender({ apiKey: '' });
    const mod = createNotificationsModule({ repository: repo, emailSender: noKey });
    await mod.sendOrderConfirmation(orderInput);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(rows.get(`ORDER_CONFIRMATION:${orderInput.orderId}`)).toMatchObject({
      status: 'SENT',
      messageId: 'noop-no-api-key',
    });
    fetchSpy.mockRestore();
  });
});

describe('checkout triggers (mocked repository)', () => {
  function fakeNotifications() {
    return {
      sendOrderConfirmation: vi.fn(async () => {}),
      sendPaymentFailedOrExpired: vi.fn(async () => {}),
      sendAutoRefund: vi.fn(async () => {}),
      sendNewOrderAlert: vi.fn(async () => {}),
      sendLowStockAlert: vi.fn(async () => {}),
      sendPasswordReset: vi.fn(async () => {}),
    } satisfies NotificationsModule;
  }
  function provider(overrides: Partial<PaymentProvider> = {}): PaymentProvider {
    return {
      createIntent: vi.fn(),
      cancelIntent: vi.fn(async () => {}),
      refundIntent: vi.fn(async () => ({ refundId: 're_1' })),
      getReceiptUrl: vi.fn(async () => 'https://pay.stripe.com/receipts/r'),
      verifyWebhook: vi.fn(async (raw: string): Promise<VerifiedWebhookEvent> => ({
        eventId: `evt_${raw}`,
        type: raw,
        paymentIntentId: 'pi_1',
        payload: {},
      })),
      ...overrides,
    };
  }
  const intentRecord = (paymentIntentId: string | null) => ({
    checkoutIntentId: 'intent-1',
    guestEmail: 'claire@exemple.fr',
    firstName: 'Claire',
    totalTtcCents: 5000,
    paymentIntentId,
  });
  const orderRecord = {
    orderId: 'order-1',
    orderNumber: 'CMD-2026-ABCDEFGHJK',
    guestEmail: 'claire@exemple.fr',
    firstName: 'Claire',
    orderType: 'CLASSIC' as const,
    consolidatedShipWindow: null,
    shippingZoneCode: 'FR_METRO' as const,
    shippingLabel: 'Colissimo',
    totalDiscountCents: 0,
    shippingTotalCents: 600,
    totalTtcCents: 5600,
    vatEnabled: false,
    vatCents: 0,
    vatMention: 'TVA non applicable, art. 293 B du CGI',
    receiptUrl: 'https://pay.stripe.com/receipts/r',
    lines: [
      { title: 'Oud', quantity: 2, lineTotalCents: 5000, reservedPool: 'CLASSIC' as const, shipWindow: null },
    ],
  };

  function build(
    repo: Partial<CheckoutRepository>,
    notifications: NotificationsModule,
    prov: PaymentProvider = provider(),
  ) {
    return createCheckoutOrdersModule({
      repository: {
        withTransaction: vi.fn(),
        releaseDraftBySessionTokenHash: vi.fn(),
        ...repo,
      },
      getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
      getHmacSecret: () => SECRET,
      getSiteUrl: () => `${SITE}/`,
      paymentProvider: prov,
      notifications,
    });
  }

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('sends the confirmation with the derived tracking link after the receipt is recorded', async () => {
    const notifications = fakeNotifications();
    const order: string[] = [];
    const mod = build(
      {
        processPaymentWebhook: vi.fn(async () => ({
          outcome: 'ORDER_CREATED' as const,
          orderId: 'order-1',
        })),
        setOrderReceiptUrl: vi.fn(async () => {
          order.push('receipt');
          return true;
        }),
        findOrderEmailData: vi.fn(async () => {
          order.push('load');
          return orderRecord;
        }),
      },
      notifications,
    );
    expect(await mod.handleStripeWebhook('payment_intent.succeeded', 'sig')).toMatchObject({
      ok: true,
      outcome: 'ORDER_CREATED',
    });
    expect(order).toEqual(['receipt', 'load', 'load']); // confirmation + admin alert data
    expect(notifications.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    const arg = (notifications.sendOrderConfirmation.mock.calls[0] as unknown[])[0] as {
      trackingUrl: string;
      to: string;
    };
    const token = deriveTrackingToken(SECRET, 'CMD-2026-ABCDEFGHJK').rawToken;
    expect(arg.trackingUrl).toBe(`${SITE}/suivi/${token}`);
    expect(arg.to).toBe('claire@exemple.fr');
  });

  it('production without NEXT_PUBLIC_SITE_URL: no email; outside production: localhost fallback', async () => {
    const make = (n: NotificationsModule) =>
      createCheckoutOrdersModule({
        repository: {
          withTransaction: vi.fn(),
          releaseDraftBySessionTokenHash: vi.fn(),
          processPaymentWebhook: vi.fn(async () => ({
            outcome: 'ORDER_CREATED' as const,
            orderId: 'order-1',
          })),
          findOrderEmailData: vi.fn(async () => orderRecord),
        },
        getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
        getHmacSecret: () => SECRET,
        getSiteUrl: () => '',
        paymentProvider: provider(),
        notifications: n,
      });
    vi.stubEnv('APP_ENV', 'production');
    const prod = fakeNotifications();
    await make(prod).handleStripeWebhook('payment_intent.succeeded', 'sig');
    expect(prod.sendOrderConfirmation).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('ORDER_CONFIRMATION'));
    vi.stubEnv('APP_ENV', 'development');
    const dev = fakeNotifications();
    await make(dev).handleStripeWebhook('payment_intent.succeeded', 'sig');
    const arg = (dev.sendOrderConfirmation.mock.calls[0] as unknown[])[0] as { trackingUrl: string };
    expect(arg.trackingUrl).toMatch(/^http:\/\/localhost:3000\/suivi\//);
    vi.unstubAllEnvs();
  });

  it('reads NEXT_PUBLIC_SITE_URL at runtime when no getSiteUrl is injected', async () => {
    const make = (n: NotificationsModule) =>
      createCheckoutOrdersModule({
        repository: {
          withTransaction: vi.fn(),
          releaseDraftBySessionTokenHash: vi.fn(),
          processPaymentWebhook: vi.fn(async () => ({
            outcome: 'ORDER_CREATED' as const,
            orderId: 'order-1',
          })),
          findOrderEmailData: vi.fn(async () => orderRecord),
        },
        getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
        getHmacSecret: () => SECRET,
        paymentProvider: provider(),
        notifications: n,
      });
    try {
      vi.stubEnv('APP_ENV', 'staging');
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://12-34-56-78.sslip.io');
      const ok = fakeNotifications();
      await make(ok).handleStripeWebhook('payment_intent.succeeded', 'sig');
      const arg = (ok.sendOrderConfirmation.mock.calls[0] as unknown[])[0] as { trackingUrl: string };
      expect(new URL(arg.trackingUrl).host).toBe('12-34-56-78.sslip.io');

      vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
      const none = fakeNotifications();
      await make(none).handleStripeWebhook('payment_intent.succeeded', 'sig');
      expect(none.sendOrderConfirmation).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining('ORDER_CONFIRMATION'));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('does not fail the webhook when the email layer throws', async () => {
    const notifications = fakeNotifications();
    notifications.sendOrderConfirmation.mockRejectedValue(new Error('boom'));
    const mod = build(
      {
        processPaymentWebhook: vi.fn(async () => ({
          outcome: 'RECOVERED' as const,
          orderId: 'order-1',
        })),
        findOrderEmailData: vi.fn(async () => orderRecord),
      },
      notifications,
    );
    expect(await mod.handleStripeWebhook('payment_intent.succeeded', 'sig')).toMatchObject({
      ok: true,
      outcome: 'RECOVERED',
    });
  });

  describe('admin alerts', () => {
    const crossing = {
      productId: 'p1',
      title: 'Oud',
      pool: 'CLASSIC' as const,
      remaining: 3,
      threshold: 3,
    };
    const created = (lowStock?: (typeof crossing)[]) => ({
      processPaymentWebhook: vi.fn(async () => ({
        outcome: 'ORDER_CREATED' as const,
        orderId: 'order-1',
        ...(lowStock ? { lowStock } : {}),
      })),
      findOrderEmailData: vi.fn(async () => orderRecord),
    });

    it('sends the new-order alert (and the low-stock one on crossing) to the admin address', async () => {
      const n = fakeNotifications();
      await build(created([crossing]), n).handleStripeWebhook('payment_intent.succeeded', 'sig');
      expect(n.sendNewOrderAlert).toHaveBeenCalledTimes(1);
      const arg = (n.sendNewOrderAlert.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
      expect(arg).toMatchObject({
        orderId: 'order-1',
        to: DEFAULT_STORE_SETTINGS.adminAlertEmail,
        kind: 'CLASSIC',
        shippingZoneLabel: 'Colissimo',
      });
      expect(JSON.stringify(arg)).not.toContain('claire@exemple.fr');
      expect(n.sendLowStockAlert).toHaveBeenCalledTimes(1);
      expect((n.sendLowStockAlert.mock.calls[0] as unknown[])[0]).toMatchObject({
        orderId: 'order-1',
        to: DEFAULT_STORE_SETTINGS.adminAlertEmail,
        items: [{ productId: 'p1', remaining: 3, threshold: 3 }],
      });
    });

    it('sends no low-stock alert without crossing, and none at all on refunded/ignored outcomes', async () => {
      const n = fakeNotifications();
      await build(created(), n).handleStripeWebhook('payment_intent.succeeded', 'sig');
      expect(n.sendNewOrderAlert).toHaveBeenCalledTimes(1);
      expect(n.sendLowStockAlert).not.toHaveBeenCalled();

      for (const outcome of [
        'OVERSOLD_REFUNDED',
        'EXPIRED_REFUNDED',
        'IGNORED_INELIGIBLE',
        'IGNORED_AMOUNT_MISMATCH',
        'DUPLICATE',
      ] as const) {
        const other = fakeNotifications();
        await build(
          {
            processPaymentWebhook: vi.fn(async () => ({ outcome, orderId: 'order-1', lowStock: [crossing] })),
            findOrderEmailData: vi.fn(async () => orderRecord),
          },
          other,
        ).handleStripeWebhook('payment_intent.succeeded', 'sig');
        expect(other.sendNewOrderAlert).not.toHaveBeenCalled();
        expect(other.sendLowStockAlert).not.toHaveBeenCalled();
      }
    });

    it('skips the alerts when no admin address is configured, without failing', async () => {
      const n = fakeNotifications();
      const mod = createCheckoutOrdersModule({
        repository: {
          withTransaction: vi.fn(),
          releaseDraftBySessionTokenHash: vi.fn(),
          ...created([crossing]),
        },
        getStoreSettings: async () => ({ ...DEFAULT_STORE_SETTINGS, adminAlertEmail: '  ' }),
        getHmacSecret: () => SECRET,
        getSiteUrl: () => SITE,
        paymentProvider: provider(),
        notifications: n,
      });
      expect(await mod.handleStripeWebhook('payment_intent.succeeded', 'sig')).toMatchObject({
        ok: true,
      });
      expect(n.sendNewOrderAlert).not.toHaveBeenCalled();
      expect(n.sendLowStockAlert).not.toHaveBeenCalled();
    });

    it('never fails the webhook when the alert layer throws', async () => {
      const n = fakeNotifications();
      n.sendNewOrderAlert.mockRejectedValue(new Error('boom'));
      expect(
        await build(created([crossing]), n).handleStripeWebhook('payment_intent.succeeded', 'sig'),
      ).toMatchObject({ ok: true, outcome: 'ORDER_CREATED' });
    });

    it('derives the order kind from the line pools', async () => {
      const line = (reservedPool: 'CLASSIC' | 'PREORDER') => ({
        title: 'X',
        quantity: 1,
        lineTotalCents: 100,
        reservedPool,
        shipWindow: null,
      });
      const cases = [
        [['CLASSIC', 'PREORDER'], 'MIXED'],
        [['PREORDER', 'PREORDER'], 'PREORDER'],
        [['CLASSIC'], 'CLASSIC'],
      ] as const;
      for (const [pools, expected] of cases) {
        const n = fakeNotifications();
        await build(
          {
            ...created(),
            findOrderEmailData: vi.fn(async () => ({
              ...orderRecord,
              lines: pools.map(line),
            })),
          },
          n,
        ).handleStripeWebhook('payment_intent.succeeded', 'sig');
        expect((n.sendNewOrderAlert.mock.calls[0] as unknown[])[0]).toMatchObject({ kind: expected });
      }
    });

    it('still attempts the low-stock alert when the new-order send throws', async () => {
      const n = fakeNotifications();
      n.sendNewOrderAlert.mockRejectedValue(new Error('boom'));
      expect(
        await build(created([crossing]), n).handleStripeWebhook('payment_intent.succeeded', 'sig'),
      ).toMatchObject({ ok: true, outcome: 'ORDER_CREATED' });
      expect(n.sendLowStockAlert).toHaveBeenCalledTimes(1);
    });

    it('runs after the customer confirmation', async () => {
      const n = fakeNotifications();
      const calls: string[] = [];
      n.sendOrderConfirmation.mockImplementation(async () => {
        calls.push('confirmation');
      });
      n.sendNewOrderAlert.mockImplementation(async () => {
        calls.push('alert');
      });
      await build(created(), n).handleStripeWebhook('payment_intent.succeeded', 'sig');
      expect(calls).toEqual(['confirmation', 'alert']);
    });
  });

  it('sends the failure email with a derived resume link on RELEASED only when a PI exists', async () => {
    const notifications = fakeNotifications();
    const find = vi.fn(async () => intentRecord('pi_1'));
    const mod = build(
      {
        processPaymentWebhook: vi.fn(async () => ({
          outcome: 'RELEASED' as const,
          checkoutIntentId: 'intent-1',
        })),
        findIntentEmailData: find,
      },
      notifications,
    );
    await mod.handleStripeWebhook('payment_intent.payment_failed', 'sig');
    const arg = (notifications.sendPaymentFailedOrExpired.mock.calls[0] as unknown[])[0] as {
      resumeUrl: string;
      reason: string;
    };
    expect(arg.resumeUrl).toBe(
      `${SITE}/commande/reprise/${deriveRecoveryToken(SECRET, 'intent-1').rawToken}`,
    );
    expect(arg.reason).toBe('FAILED');

    const none = fakeNotifications();
    const noPi = build(
      {
        processPaymentWebhook: vi.fn(async () => ({
          outcome: 'RELEASED' as const,
          checkoutIntentId: 'intent-1',
        })),
        findIntentEmailData: vi.fn(async () => intentRecord(null)),
      },
      none,
    );
    await noPi.handleStripeWebhook('payment_intent.canceled', 'sig');
    expect(none.sendPaymentFailedOrExpired).not.toHaveBeenCalled();
  });

  it('cron: one email per expired intent with a PI, none for an INITIATED intent without PI', async () => {
    const notifications = fakeNotifications();
    const mod = build(
      {
        runWithCronLock: async (fn) => ({ acquired: true, value: await fn() }),
        expireDueCheckoutIntents: vi
          .fn()
          .mockResolvedValueOnce([
            { id: 'intent-1', paymentIntentId: 'pi_1' },
            { id: 'intent-2', paymentIntentId: null },
          ]),
        purgeEphemeralData: vi.fn(async () => ({ purgedRateLimits: 0, purgedIntents: 0 })),
        listOpenRefundIncidents: vi.fn(async () => []),
        findIntentEmailData: vi.fn(async (id: string) => ({
          ...intentRecord('pi_1'),
          checkoutIntentId: id,
        })),
      },
      notifications,
    );
    expect(await mod.runExpirationCron()).toMatchObject({ ok: true, expiredIntents: 2 });
    expect(notifications.sendPaymentFailedOrExpired).toHaveBeenCalledTimes(1);
    const arg = (notifications.sendPaymentFailedOrExpired.mock.calls[0] as unknown[])[0] as {
      checkoutIntentId: string;
      reason: string;
    };
    expect(arg).toMatchObject({ checkoutIntentId: 'intent-1', reason: 'EXPIRED' });
  });

  it('auto refund: email only after a successful refund (webhook and cron retry)', async () => {
    const notifications = fakeNotifications();
    const refund = {
      paymentIntentId: 'pi_1',
      amountCents: 5000,
      idempotencyKey: 'refund-intent-1',
      incidentId: 'inc-1',
      checkoutIntentId: 'intent-1',
    };
    const base = {
      processPaymentWebhook: vi.fn(async () => ({ outcome: 'OVERSOLD_REFUNDED' as const, refund })),
      resolvePaymentIncident: vi.fn(async () => {}),
      findIntentEmailData: vi.fn(async () => intentRecord('pi_1')),
    };
    const ok = build(base, notifications);
    await ok.handleStripeWebhook('payment_intent.succeeded', 'sig');
    expect(notifications.sendAutoRefund).toHaveBeenCalledTimes(1);
    expect((notifications.sendAutoRefund.mock.calls[0] as unknown[])[0]).toMatchObject({
      refundedCents: 5000,
      checkoutIntentId: 'intent-1',
    });

    const failing = fakeNotifications();
    const ko = build(
      base,
      failing,
      provider({ refundIntent: vi.fn(async () => { throw new Error('stripe'); }) }),
    );
    await ko.handleStripeWebhook('payment_intent.succeeded', 'sig');
    expect(failing.sendAutoRefund).not.toHaveBeenCalled();

    const viaCron = fakeNotifications();
    const cron = build(
      {
        runWithCronLock: async (fn) => ({ acquired: true, value: await fn() }),
        expireDueCheckoutIntents: vi.fn(async () => []),
        purgeEphemeralData: vi.fn(async () => ({ purgedRateLimits: 0, purgedIntents: 0 })),
        listOpenRefundIncidents: vi.fn(async () => [
          {
            incidentId: 'inc-1',
            paymentIntentId: 'pi_1',
            amountCents: 5000,
            idempotencyKey: 'refund-intent-1',
            checkoutIntentId: 'intent-1',
          },
        ]),
        resolvePaymentIncident: vi.fn(async () => {}),
        findIntentEmailData: vi.fn(async () => intentRecord('pi_1')),
      },
      viaCron,
    );
    await cron.runExpirationCron();
    expect(viaCron.sendAutoRefund).toHaveBeenCalledTimes(1);
  });
});

async function canConnectPg(): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  const client = postgres(url, { max: 1, connect_timeout: 2 });
  try {
    await client`SELECT 1`;
    return true;
  } catch (error) {
    if (process.env.CI === 'true') {
      throw new Error(
        `CI requires PostgreSQL connectivity: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const pgReachable = await canConnectPg();

describe.skipIf(!pgReachable)('transactional emails PostgreSQL integration', () => {
  const runTag = `n32-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const productIds: string[] = [];
  const sessionHashes: string[] = [];
  const eventIds: string[] = [];
  const intentIds: string[] = [];
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 6 });
  const db = drizzle(pgClient, { schema });
  const events = new Map<string, VerifiedWebhookEvent>();
  const sender = fakeSender();
  const cancelSpy = vi.fn(async () => {});
  const refundSpy = vi.fn(async () => ({ refundId: 're_n32' }));

  const provider: PaymentProvider = {
    createIntent: vi.fn(),
    cancelIntent: cancelSpy,
    refundIntent: refundSpy,
    getReceiptUrl: vi.fn(async () => 'https://pay.stripe.com/receipts/n32'),
    async verifyWebhook(raw, signature) {
      const event = events.get(raw);
      if (!event || signature !== 'valid-sig') throw new Error('invalid signature');
      return event;
    },
  };
  const mod = createCheckoutOrdersModule({
    repository: createPgCheckoutRepository(),
    getStoreSettings: async () => DEFAULT_STORE_SETTINGS,
    getHmacSecret: () => SECRET,
    getSiteUrl: () => SITE,
    paymentProvider: provider,
    notifications: createNotificationsModule({
      repository: createPgEmailLogRepository(),
      emailSender: sender,
    }),
  });

  afterAll(async () => {
    try {
      if (intentIds.length > 0) {
        await db.delete(emailLogs).where(inArray(emailLogs.relatedId, intentIds));
        const ords = await db
          .select({ id: orders.id })
          .from(orders)
          .where(inArray(orders.checkoutIntentId, intentIds));
        if (ords.length > 0) {
          await db.delete(emailLogs).where(
            inArray(
              emailLogs.relatedId,
              ords.map((o) => o.id),
            ),
          );
        }
        await db.delete(paymentIncidents).where(inArray(paymentIncidents.checkoutIntentId, intentIds));
        await db.delete(orders).where(inArray(orders.checkoutIntentId, intentIds));
      }
      if (eventIds.length > 0) {
        await db.delete(webhookEvents).where(inArray(webhookEvents.eventId, eventIds));
      }
      if (sessionHashes.length > 0) {
        await db
          .delete(checkoutIntents)
          .where(inArray(checkoutIntents.checkoutSessionTokenHash, sessionHashes));
      }
      if (productIds.length > 0) {
        await db.delete(products).where(inArray(products.id, productIds));
      }
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  beforeEach(() => {
    sender.send.mockClear();
    refundSpy.mockClear();
    cancelSpy.mockClear();
  });

  async function rateId(code: 'LOCAL_TOULOUSE' = 'LOCAL_TOULOUSE'): Promise<string> {
    const [zone] = await db
      .select({ id: shippingZones.id })
      .from(shippingZones)
      .where(eq(shippingZones.code, code))
      .limit(1);
    const [rate] = await db
      .select({ id: shippingRates.id })
      .from(shippingRates)
      .where(eq(shippingRates.zoneId, zone!.id))
      .limit(1);
    return rate!.id;
  }

  async function product(overrides: Partial<typeof products.$inferInsert> = {}) {
    const id = randomUUID();
    const [row] = await db
      .insert(products)
      .values({
        id,
        slug: `${runTag}-${id.slice(0, 8)}`,
        sku: `SKU-${runTag}-${id.slice(0, 8)}`,
        title: `Test ${id.slice(0, 6)}`,
        description: 'Test product',
        priceCents: 2500,
        weightGrams: 300,
        shippingFormat: 'STANDARD',
        saleMode: 'CLASSIC',
        stockQuantity: 5,
        preorderQuota: 0,
        preorderSoldCount: 0,
        isActive: true,
        ...overrides,
      })
      .returning();
    productIds.push(row!.id);
    return row!;
  }

  async function prepare(
    quantity: number,
    total: number,
    opts: { attachPi?: boolean; productOverrides?: Partial<typeof products.$inferInsert> } = {},
  ) {
    const p = await product(opts.productOverrides);
    const token = `${runTag}-${randomUUID()}-session`;
    sessionHashes.push(sha256Hex(token));
    const reserved = await mod.reserveCheckoutIntent({
      checkoutSessionToken: token,
      items: [{ productId: p.id, quantity }],
      expectedTotalTtcCents: total,
      cgvAccepted: true,
      customer: CUSTOMER,
      shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: await rateId() },
    });
    if (!reserved.ok) throw new Error(`reserve failed: ${reserved.reason}`);
    const intentId = reserved.data.checkoutIntentId;
    intentIds.push(intentId);
    const piId = `pi_${randomUUID()}`;
    if (opts.attachPi !== false) {
      await createPgCheckoutRepository().attachPaymentIntent!({
        checkoutIntentId: intentId,
        paymentIntentId: piId,
        now: new Date(),
      });
    }
    return { intentId, piId, productId: p.id, recoveryToken: reserved.data.recoveryToken };
  }

  function event(type: string, piId: string, amount: number | null = null): string {
    const eventId = `evt_${randomUUID()}`;
    eventIds.push(eventId);
    const raw = `${type}:${eventId}`;
    events.set(raw, {
      eventId,
      type,
      paymentIntentId: piId,
      payload: amount === null ? {} : { amount_received: amount, currency: 'eur' },
    });
    return raw;
  }

  async function logs(relatedId: string) {
    return db.select().from(emailLogs).where(eq(emailLogs.relatedId, relatedId));
  }

  it('derives the recovery token from the intent id and stores only its hash', async () => {
    const { intentId, recoveryToken } = await prepare(1, 2500, { attachPi: false });
    const expected = deriveRecoveryToken(SECRET, intentId);
    expect(recoveryToken).toBe(expected.rawToken);
    const [intent] = await db.select().from(checkoutIntents).where(eq(checkoutIntents.id, intentId));
    expect(intent!.recoveryTokenHash).toBe(expected.tokenHash);
    expect(intent!.recoveryTokenHash).not.toBe(expected.rawToken);
  });

  it('confirmation: one email, tracking link hash = orders.tracking_token_hash, replay sends nothing', async () => {
    const { intentId, piId } = await prepare(2, 5000);
    const raw = event('payment_intent.succeeded', piId, 5000);
    expect(await mod.handleStripeWebhook(raw, 'valid-sig')).toMatchObject({
      ok: true,
      outcome: 'ORDER_CREATED',
    });
    expect(await mod.handleStripeWebhook(raw, 'valid-sig')).toMatchObject({ duplicate: true });

    const [order] = await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId));
    const toBuyer = sender.send.mock.calls.filter(
      (c) => (c[0] as SendEmailInput).to === 'claire@exemple.fr',
    );
    expect(toBuyer).toHaveLength(1);
    // Replay: neither a second confirmation nor a second admin alert.
    // confirmation + new-order alert + low-stock alert (stock 5 -> 3 crosses the default threshold)
    expect(sender.send).toHaveBeenCalledTimes(3);
    const sent = toBuyer[0]![0] as SendEmailInput;
    expect(sent.to).toBe('claire@exemple.fr');
    const match = /\/suivi\/([0-9a-f]{64})/.exec(sent.text);
    expect(match).not.toBeNull();
    expect(sha256Hex(match![1]!)).toBe(order!.trackingTokenHash);
    expect(sent.text).toContain(order!.orderNumber);
    expect(sent.text).toContain('https://pay.stripe.com/receipts/n32');
    expect(sent.text).toContain('Retrait à Toulouse');
    expect(sent.text).toContain(order!.vatMention);
    const rows = await logs(order!.id);
    expect(rows.filter((r) => r.type === 'ORDER_CONFIRMATION')).toHaveLength(1);
    expect(rows.find((r) => r.type === 'ORDER_CONFIRMATION')).toMatchObject({ status: 'SENT' });
    // No raw token persisted anywhere on the order.
    expect(JSON.stringify(order)).not.toContain(match![1]!);
  });

  it('a Resend outage journals FAILED and the webhook still answers ok', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { intentId, piId } = await prepare(1, 2500);
    sender.send.mockRejectedValueOnce(new Error('resend down'));
    expect(
      await mod.handleStripeWebhook(event('payment_intent.succeeded', piId, 2500), 'valid-sig'),
    ).toMatchObject({ ok: true, outcome: 'ORDER_CREATED' });
    const [order] = await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId));
    const rows = await logs(order!.id);
    expect(rows[0]).toMatchObject({ status: 'FAILED', errorCode: 'SEND_FAILED' });
  });

  it('preorder: mentions the shipping window', async () => {
    const { piId } = await prepare(1, 3000, {
      productOverrides: {
        saleMode: 'PREORDER',
        stockQuantity: 0,
        preorderQuota: 5,
        preorderShipWindow: 'Mi-décembre 2026',
        priceCents: 3000,
      },
    });
    await mod.handleStripeWebhook(event('payment_intent.succeeded', piId, 3000), 'valid-sig');
    const sent = sender.send.mock.calls[0]![0] as SendEmailInput;
    expect(sent.text).toContain('Mi-décembre 2026');
    expect(sent.subject).toContain('précommande');
  });

  it('payment_failed: one email with a resume link whose hash = recovery_token_hash', async () => {
    const { intentId, piId } = await prepare(1, 2500);
    const raw = event('payment_intent.payment_failed', piId);
    await mod.handleStripeWebhook(raw, 'valid-sig');
    await mod.handleStripeWebhook(raw, 'valid-sig');
    await mod.handleStripeWebhook(event('payment_intent.canceled', piId), 'valid-sig');
    expect(sender.send).toHaveBeenCalledTimes(1);
    const sent = sender.send.mock.calls[0]![0] as SendEmailInput;
    const match = /\/commande\/reprise\/([0-9a-f]{64})/.exec(sent.text);
    const [intent] = await db.select().from(checkoutIntents).where(eq(checkoutIntents.id, intentId));
    expect(sha256Hex(match![1]!)).toBe(intent!.recoveryTokenHash);
    expect((await logs(intentId))[0]).toMatchObject({
      type: 'PAYMENT_FAILED_OR_EXPIRED',
      status: 'SENT',
    });
  });

  it('cron expiration: emails the intent with a PI once, none for an abandoned INITIATED intent', async () => {
    const withPi = await prepare(1, 2500);
    const noPi = await prepare(1, 2500, { attachPi: false });
    for (const id of [withPi.intentId, noPi.intentId]) {
      await db
        .update(checkoutIntents)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(checkoutIntents.id, id));
    }
    await mod.runExpirationCron();
    await mod.runExpirationCron();
    const toBuyer = sender.send.mock.calls.filter((c) =>
      (c[0] as SendEmailInput).text.includes('/commande/reprise/'),
    );
    expect(toBuyer).toHaveLength(1);
    expect(await logs(withPi.intentId)).toHaveLength(1);
    expect(await logs(noPi.intentId)).toHaveLength(0);
  });

  it('automatic refund: one email after a successful refund, none when Stripe fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = await prepare(2, 5000);
    await db.update(products).set({ stockQuantity: 1 }).where(eq(products.id, failing.productId));
    refundSpy.mockRejectedValueOnce(new Error('stripe'));
    const r1 = await mod.handleStripeWebhook(
      event('payment_intent.succeeded', failing.piId, 5000),
      'valid-sig',
    );
    expect(r1).toMatchObject({ ok: true, outcome: 'OVERSOLD_REFUNDED' });
    expect(sender.send).not.toHaveBeenCalled();
    expect(await logs(failing.intentId)).toHaveLength(0);

    // Cron retry (incident older than the min age) succeeds and emails exactly once.
    await db
      .update(paymentIncidents)
      .set({ createdAt: new Date(Date.now() - 10 * 60_000) })
      .where(eq(paymentIncidents.checkoutIntentId, failing.intentId));
    await mod.runExpirationCron();
    const refundMails = sender.send.mock.calls.filter((c) =>
      (c[0] as SendEmailInput).text.includes('Aucune commande'),
    );
    expect(refundMails).toHaveLength(1);
    expect((await logs(failing.intentId))[0]).toMatchObject({ type: 'AUTO_REFUND', status: 'SENT' });
    expect(
      await db
        .select()
        .from(orders)
        .where(and(eq(orders.checkoutIntentId, failing.intentId))),
    ).toHaveLength(0);

    const ok = await prepare(2, 5000);
    await db.update(products).set({ stockQuantity: 1 }).where(eq(products.id, ok.productId));
    sender.send.mockClear();
    await mod.handleStripeWebhook(event('payment_intent.succeeded', ok.piId, 5000), 'valid-sig');
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(
      (await db.select().from(stockReservations).where(eq(stockReservations.checkoutIntentId, ok.intentId)))
        .length,
    ).toBeGreaterThan(0);
  });

  describe('admin alerts (PostgreSQL)', () => {
    const ADMIN = DEFAULT_STORE_SETTINGS.adminAlertEmail;
    const toAdmin = () =>
      sender.send.mock.calls
        .map((c) => c[0] as SendEmailInput)
        .filter((m) => m.to === ADMIN);

    async function orderOf(intentId: string) {
      const [order] = await db.select().from(orders).where(eq(orders.checkoutIntentId, intentId));
      return order!;
    }

    async function succeed(piId: string, amount: number) {
      return mod.handleStripeWebhook(event('payment_intent.succeeded', piId, amount), 'valid-sig');
    }

    it('new order: one NEW_ORDER_ALERT, replay sends nothing more, no PII', async () => {
      const { intentId, piId } = await prepare(1, 2500);
      const raw = event('payment_intent.succeeded', piId, 2500);
      await mod.handleStripeWebhook(raw, 'valid-sig');
      await mod.handleStripeWebhook(raw, 'valid-sig');
      const alerts = toAdmin();
      expect(alerts).toHaveLength(1);
      const order = await orderOf(intentId);
      expect(alerts[0]!.text).toContain(order.orderNumber);
      expect(alerts[0]!.text).toContain(order.shippingSnapshotJson.label);
      expect(alerts[0]!.text).not.toMatch(/claire@exemple|Dupont|10 rue de Metz|31000/);
      const rows = await logs(order.id);
      expect(rows.map((r) => r.type).sort()).toEqual(['NEW_ORDER_ALERT', 'ORDER_CONFIRMATION']);
    });

    it('exact crossing: threshold 3, stock 4, sale of 1 -> one LOW_STOCK_ALERT (remaining 3)', async () => {
      const { intentId, piId } = await prepare(1, 2500, {
        productOverrides: { stockQuantity: 4, lowStockThreshold: 3 },
      });
      await succeed(piId, 2500);
      const low = toAdmin().filter((m) => m.subject.includes('Stock bas'));
      expect(low).toHaveLength(1);
      expect(low[0]!.text).toMatch(/stock restant : 3 \(seuil : 3\)/);
      const rows = await logs((await orderOf(intentId)).id);
      expect(rows.map((r) => r.type)).toContain('LOW_STOCK_ALERT');
    });

    it('already below the threshold (3 -> 2) or above it (5 -> 4): no low-stock alert', async () => {
      const below = await prepare(1, 2500, {
        productOverrides: { stockQuantity: 3, lowStockThreshold: 3 },
      });
      await succeed(below.piId, 2500);
      const above = await prepare(1, 2500, {
        productOverrides: { stockQuantity: 5, lowStockThreshold: 3 },
      });
      await succeed(above.piId, 2500);
      expect(toAdmin().filter((m) => m.subject.includes('Stock bas'))).toHaveLength(0);
      expect(toAdmin()).toHaveLength(2);
    });

    it('a sale of several units crossing the threshold in one go alerts once', async () => {
      const { piId } = await prepare(2, 5000, {
        productOverrides: { stockQuantity: 4, lowStockThreshold: 3 },
      });
      await succeed(piId, 5000);
      const low = toAdmin().filter((m) => m.subject.includes('Stock bas'));
      expect(low).toHaveLength(1);
      expect(low[0]!.text).toMatch(/stock restant : 2 \(seuil : 3\)/);
    });

    it('two products crossing: a single email listing both', async () => {
      const a = await product({ stockQuantity: 4, lowStockThreshold: 3, title: `${runTag} Alpha` });
      const b = await product({ stockQuantity: 4, lowStockThreshold: 3, title: `${runTag} Bravo` });
      const token = `${runTag}-${randomUUID()}-session`;
      sessionHashes.push(sha256Hex(token));
      const reserved = await mod.reserveCheckoutIntent({
        checkoutSessionToken: token,
        items: [
          { productId: a.id, quantity: 1 },
          { productId: b.id, quantity: 1 },
        ],
        expectedTotalTtcCents: 5000,
        cgvAccepted: true,
        customer: CUSTOMER,
        shipping: { selectedZoneCode: 'LOCAL_TOULOUSE', selectedRateId: await rateId() },
      });
      if (!reserved.ok) throw new Error(`reserve failed: ${reserved.reason}`);
      intentIds.push(reserved.data.checkoutIntentId);
      const piId = `pi_${randomUUID()}`;
      await createPgCheckoutRepository().attachPaymentIntent!({
        checkoutIntentId: reserved.data.checkoutIntentId,
        paymentIntentId: piId,
        now: new Date(),
      });
      await succeed(piId, 5000);
      const low = toAdmin().filter((m) => m.subject.includes('Stock bas'));
      expect(low).toHaveLength(1);
      expect(low[0]!.text).toContain(`${runTag} Alpha`);
      expect(low[0]!.text).toContain(`${runTag} Bravo`);
    });

    it('preorder: remaining quota 4 -> 3 alerts on the quota', async () => {
      const { piId } = await prepare(1, 3000, {
        productOverrides: {
          saleMode: 'PREORDER',
          stockQuantity: 0,
          preorderQuota: 5,
          preorderSoldCount: 1,
          preorderShipWindow: 'Mi-décembre 2026',
          priceCents: 3000,
          lowStockThreshold: 3,
        },
      });
      await succeed(piId, 3000);
      const low = toAdmin().filter((m) => m.subject.includes('Stock bas'));
      expect(low).toHaveLength(1);
      expect(low[0]!.text).toMatch(/quota précommande restant : 3 \(seuil : 3\)/);
      expect(toAdmin().some((m) => m.text.includes('Précommande'))).toBe(true);
    });

    it('late recovery (RECOVERED) also alerts on crossing', async () => {
      const { intentId, piId } = await prepare(1, 2500, {
        productOverrides: { stockQuantity: 4, lowStockThreshold: 3 },
      });
      await db
        .update(checkoutIntents)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(checkoutIntents.id, intentId));
      await mod.runExpirationCron();
      expect(
        await succeed(piId, 2500),
      ).toMatchObject({ ok: true, outcome: 'RECOVERED' });
      expect(toAdmin().filter((m) => m.subject.includes('Stock bas'))).toHaveLength(1);
      expect(toAdmin().filter((m) => m.subject.includes('Nouvelle commande'))).toHaveLength(1);
    });

    it('oversold refund: no admin alert', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { piId, productId } = await prepare(2, 5000);
      await db.update(products).set({ stockQuantity: 1 }).where(eq(products.id, productId));
      expect(await succeed(piId, 5000)).toMatchObject({ outcome: 'OVERSOLD_REFUNDED' });
      expect(toAdmin()).toHaveLength(0);
    });

    it('a Resend outage on the alert journals FAILED and the webhook still answers ok', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { intentId, piId } = await prepare(1, 2500);
      sender.send.mockImplementation(async (input: SendEmailInput) => {
        if (input.to === ADMIN) throw new Error('resend down');
        return { messageId: 'msg_ok' };
      });
      try {
        expect(await succeed(piId, 2500)).toMatchObject({ ok: true, outcome: 'ORDER_CREATED' });
      } finally {
        sender.send.mockImplementation(async () => ({ messageId: 'msg_1' }));
      }
      const rows = await logs((await orderOf(intentId)).id);
      expect(rows.find((r) => r.type === 'NEW_ORDER_ALERT')).toMatchObject({
        status: 'FAILED',
        errorCode: 'SEND_FAILED',
      });
      expect(rows.find((r) => r.type === 'ORDER_CONFIRMATION')).toMatchObject({ status: 'SENT' });
    });
  });

  it('a late markFailed does not overwrite a SENT row', async () => {
    const repo = createPgEmailLogRepository();
    const relatedId = randomUUID();
    intentIds.push(relatedId);
    const now = new Date();
    await repo.claim({ type: 'AUTO_REFUND', relatedId, recipientEmail: 'a@b.fr', now });
    await repo.markSent({ type: 'AUTO_REFUND', relatedId, providerMessageId: 'm', now });
    await repo.markFailed({ type: 'AUTO_REFUND', relatedId, errorCode: 'SEND_FAILED', now });
    expect((await logs(relatedId))[0]).toMatchObject({ status: 'SENT', providerMessageId: 'm' });
  });

  it('the email_logs CHECK constraint accepts a PASSWORD_RESET row', async () => {
    const repo = createPgEmailLogRepository();
    const relatedId = randomUUID();
    intentIds.push(relatedId);
    const now = new Date();
    expect(
      await repo.claim({ type: 'PASSWORD_RESET', relatedId, recipientEmail: 'a@b.fr', now }),
    ).toBe(true);
    await repo.markSent({ type: 'PASSWORD_RESET', relatedId, providerMessageId: 'm', now });
    expect((await logs(relatedId))[0]).toMatchObject({ type: 'PASSWORD_RESET', status: 'SENT' });
  });

  it('UNIQUE(type, related_id): a second claim of a SENT row is refused', async () => {
    const repo = createPgEmailLogRepository();
    const relatedId = randomUUID();
    intentIds.push(relatedId);
    const now = new Date();
    expect(await repo.claim({ type: 'AUTO_REFUND', relatedId, recipientEmail: 'a@b.fr', now })).toBe(true);
    expect(await repo.claim({ type: 'AUTO_REFUND', relatedId, recipientEmail: 'a@b.fr', now })).toBe(false);
    await repo.markSent({ type: 'AUTO_REFUND', relatedId, providerMessageId: 'm', now });
    expect(await repo.claim({ type: 'AUTO_REFUND', relatedId, recipientEmail: 'a@b.fr', now })).toBe(false);
  });
});
