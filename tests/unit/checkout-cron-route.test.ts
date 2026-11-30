import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/internal/cron/expire-reservations/route';
import * as containerMod from '@/lib/container';
import { verifyCronSecret } from '@/modules/checkout-orders';

function req(authorization?: string): NextRequest {
  return new NextRequest('http://localhost/api/internal/cron/expire-reservations', {
    method: 'POST',
    headers: authorization ? { authorization } : {},
  });
}

describe('verifyCronSecret', () => {
  it('accepts only the exact bearer secret', () => {
    expect(verifyCronSecret('Bearer s3cret', 's3cret')).toBe(true);
    expect(verifyCronSecret('Bearer wrong', 's3cret')).toBe(false);
    expect(verifyCronSecret('s3cret', 's3cret')).toBe(false);
    expect(verifyCronSecret(null, 's3cret')).toBe(false);
    expect(verifyCronSecret('Bearer ', 's3cret')).toBe(false);
    expect(verifyCronSecret('Bearer x', '')).toBe(false);
  });
});

describe('POST /api/internal/cron/expire-reservations', () => {
  const runExpirationCron = vi.fn();
  const getContainer = vi.spyOn(containerMod, 'getContainer');
  const original = process.env.CRON_SECRET;

  beforeEach(() => {
    runExpirationCron.mockReset();
    getContainer.mockReset();
    getContainer.mockReturnValue({
      checkoutOrders: { runExpirationCron },
    } as unknown as containerMod.AppContainer);
    process.env.CRON_SECRET = 'cron-secret';
  });

  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it('fails closed with 500 when CRON_SECRET is missing', async () => {
    delete process.env.CRON_SECRET;
    const res = await POST(req('Bearer anything'));
    expect(res.status).toBe(500);
    expect(runExpirationCron).not.toHaveBeenCalled();
    expect(getContainer).not.toHaveBeenCalled();
  });

  it('returns 401 without touching the container for missing or wrong secret', async () => {
    for (const header of [undefined, 'Bearer nope', 'cron-secret']) {
      const res = await POST(req(header));
      expect(res.status).toBe(401);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: 'unauthorized' });
    }
    expect(getContainer).not.toHaveBeenCalled();
  });

  it('returns counters on success and skipped when the lock is held', async () => {
    const counters = {
      expiredIntents: 3,
      cancelFailures: 0,
      purgedRateLimits: 1,
      purgedIntents: 2,
      refundsRetried: 0,
    };
    runExpirationCron.mockResolvedValueOnce({ ok: true, skipped: false, ...counters });
    const res = await POST(req('Bearer cron-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(counters);

    runExpirationCron.mockResolvedValueOnce({ ok: true, skipped: true });
    const skipped = await POST(req('Bearer cron-secret'));
    expect(skipped.status).toBe(200);
    expect(await skipped.json()).toEqual({ skipped: true });
  });

  it('returns 500 on internal failure', async () => {
    runExpirationCron.mockResolvedValueOnce({ ok: false, code: 'INTERNAL_ERROR' });
    const res = await POST(req('Bearer cron-secret'));
    expect(res.status).toBe(500);
  });
});
