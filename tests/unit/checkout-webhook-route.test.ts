import { describe, expect, it, vi } from 'vitest';

const handleStripeWebhook = vi.fn();
vi.mock('@/lib/container', () => ({
  getContainer: () => ({ checkoutOrders: { handleStripeWebhook } }),
}));

import { POST } from '@/app/api/webhooks/stripe/route';
import type { NextRequest } from 'next/server';

function req(headers: Record<string, string>): NextRequest {
  return new Request('http://localhost/api/webhooks/stripe', {
    method: 'POST',
    headers,
    body: '{"id":"evt"}',
  }) as unknown as NextRequest;
}

describe('POST /api/webhooks/stripe', () => {
  it('returns 400 without signature header and never calls the module', async () => {
    const res = await POST(req({}));
    expect(res.status).toBe(400);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(handleStripeWebhook).not.toHaveBeenCalled();
  });

  it('maps module results to 400 / 500 / 200', async () => {
    handleStripeWebhook.mockResolvedValueOnce({ ok: false, code: 'INVALID_SIGNATURE' });
    expect((await POST(req({ 'stripe-signature': 'x' }))).status).toBe(400);
    handleStripeWebhook.mockResolvedValueOnce({ ok: false, code: 'INTERNAL_ERROR' });
    expect((await POST(req({ 'stripe-signature': 'x' }))).status).toBe(500);
    handleStripeWebhook.mockResolvedValueOnce({
      ok: true,
      handled: true,
      duplicate: true,
      outcome: 'DUPLICATE',
    });
    const res = await POST(req({ 'stripe-signature': 'x' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, duplicate: true });
    expect(handleStripeWebhook).toHaveBeenCalledWith('{"id":"evt"}', 'x');
  });
});
