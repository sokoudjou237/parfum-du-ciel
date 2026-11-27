import { describe, expect, it, vi } from 'vitest';

const mockCheckDatabaseHealth = vi.fn<() => Promise<boolean>>();

vi.mock('@/lib/container', () => ({
  getContainer: () => ({
    settings: {
      checkDatabaseHealth: mockCheckDatabaseHealth,
    },
  }),
}));

import { GET } from '@/app/api/health/route';

describe('GET /api/health', () => {
  it('returns 200 { status: "ok" } with Cache-Control: no-store when PG is active', async () => {
    mockCheckDatabaseHealth.mockResolvedValueOnce(true);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(body).toEqual({ status: 'ok' });
  });

  it('returns 503 { status: "degraded" } without SQL traces when PG fails', async () => {
    mockCheckDatabaseHealth.mockResolvedValueOnce(false);

    const response = await GET();
    const text = await response.text();
    const body = JSON.parse(text);

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(body).toEqual({ status: 'degraded' });
    expect(text).not.toMatch(/select|postgres|econnrefused|version|error/i);
  });
});
