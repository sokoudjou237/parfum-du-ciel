import { afterEach, describe, expect, it, vi } from 'vitest';

const mockExecute = vi.fn();

vi.mock('postgres', () => ({
  default: vi.fn(() => ({})),
}));

vi.mock('drizzle-orm/postgres-js', () => ({
  drizzle: vi.fn(() => ({
    execute: mockExecute,
  })),
}));

import { pingDatabase } from '@/infra/db';

describe('pingDatabase health probe', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    delete (globalThis as { __pdcDbState?: unknown }).__pdcDbState;
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it('returns false when DATABASE_URL is missing', async () => {
    delete process.env.DATABASE_URL;
    await expect(pingDatabase(50)).resolves.toBe(false);
  });

  it('returns false without leaking or crashing when query rejects', async () => {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel';
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockExecute.mockRejectedValueOnce(new Error('ECONNREFUSED detail'));

    await expect(pingDatabase(100)).resolves.toBe(false);
    expect(errSpy).toHaveBeenCalledWith('[health] database connectivity check failed');
    errSpy.mockRestore();
  });

  it('returns false on timeout and safely swallows late query rejection', async () => {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel';
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockExecute.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('late timeout error')), 35);
        }),
    );

    await expect(pingDatabase(10)).resolves.toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    errSpy.mockRestore();
  });
});
