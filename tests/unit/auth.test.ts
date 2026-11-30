import { NextRequest } from 'next/server';
import { eq, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/db/schema';
import { rateLimits, users, verifications } from '@/db/schema';
import { createPgRateLimitStore } from '@/infra/db';
import * as containerMod from '@/lib/container';
import { resolveAuthSecret, resolveTrustedOrigins } from '@/lib/auth';

process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
delete process.env.BETTER_AUTH_TRUSTED_ORIGINS;

const ORIGIN = 'http://localhost:3000';

describe('auth configuration helpers', () => {
  it('trusts only the site origin (plus explicit extras)', () => {
    expect(resolveTrustedOrigins({ NEXT_PUBLIC_SITE_URL: 'https://parfumduciel.fr/boutique' })).toEqual([
      'https://parfumduciel.fr',
    ]);
    expect(
      resolveTrustedOrigins({
        NEXT_PUBLIC_SITE_URL: 'https://parfumduciel.fr',
        BETTER_AUTH_TRUSTED_ORIGINS: 'http://127.0.0.1:3100, not a url',
      }),
    ).toEqual(['https://parfumduciel.fr', 'http://127.0.0.1:3100']);
  });

  it('requires BETTER_AUTH_SECRET in production only', () => {
    expect(() => resolveAuthSecret({ APP_ENV: 'production' })).toThrow();
    expect(resolveAuthSecret({ APP_ENV: 'production', BETTER_AUTH_SECRET: 's'.repeat(40) })).toBe(
      's'.repeat(40),
    );
    expect(resolveAuthSecret({ APP_ENV: 'development' }).length).toBeGreaterThan(20);
  });
});

async function canConnectPg(): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    return false;
  }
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

describe.skipIf(!pgReachable)('Better Auth route (PostgreSQL integration)', () => {
  const runTag = `auth34-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 4 });
  const db = drizzle(pgClient, { schema });
  const sendPasswordReset = vi.fn(async () => {});
  const ips: string[] = [];
  const emailKeys: string[] = [];
  let POST: (request: NextRequest) => Promise<Response>;
  let GET: (request: NextRequest) => Promise<Response>;

  function freshIp(): string {
    const ip = `10.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
    ips.push(ip);
    return ip;
  }

  function email(label: string): string {
    return `${runTag}-${label}@exemple.fr`;
  }

  function call(path: string, body: unknown, ip: string, cookie?: string) {
    return POST(
      new NextRequest(`${ORIGIN}/api/auth/${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          'x-real-ip': ip,
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  }

  function sessionCookie(res: Response): string {
    const raw = res.headers.getSetCookie().find((c) => c.includes('session_token'));
    return raw ? raw.split(';')[0]! : '';
  }

  beforeAll(async () => {
    vi.spyOn(containerMod, 'getContainer').mockReturnValue({
      rateLimitStore: createPgRateLimitStore(),
      notifications: { sendPasswordReset },
    } as unknown as containerMod.AppContainer);
    const route = await import('@/app/api/auth/[...all]/route');
    POST = route.POST as typeof POST;
    GET = route.GET as typeof GET;
  });

  beforeEach(() => {
    sendPasswordReset.mockClear();
  });

  afterAll(async () => {
    try {
      await db.delete(users).where(like(users.email, `${runTag}-%`));
      for (const ip of ips) {
        await db.delete(rateLimits).where(like(rateLimits.key, `auth:post:${ip}%`));
      }
      for (const key of emailKeys) {
        await db.delete(rateLimits).where(eq(rateLimits.key, `auth:reset-email:${key}`));
      }
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  it('signs up as CUSTOMER, opens a session and ignores a forged ADMIN role', async () => {
    const ip = freshIp();
    const res = await call(
      'sign-up/email',
      { name: 'Claire', email: email('role'), password: 'motdepasse-solide', role: 'ADMIN' },
      ip,
    );
    expect(res.status).toBe(200);
    expect(sessionCookie(res)).not.toBe('');
    const [row] = await db.select().from(users).where(eq(users.email, email('role')));
    expect(row!.role).toBe('CUSTOMER');

    const session = await GET(
      new NextRequest(`${ORIGIN}/api/auth/get-session`, {
        headers: { cookie: sessionCookie(res), 'x-real-ip': ip },
      }),
    );
    const payload = (await session.json()) as { user: { role: string; id: string } };
    expect(payload.user.role).toBe('CUSTOMER');
    expect(payload.user.id).toBe(row!.id);
  });

  it('rejects short passwords and a duplicate email without creating a second account', async () => {
    const ip = freshIp();
    const short = await call('sign-up/email', { name: 'A', email: email('short'), password: '1234567' }, ip);
    expect(short.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(users).where(eq(users.email, email('short')))).toHaveLength(0);

    const ok = await call('sign-up/email', { name: 'A', email: email('dup'), password: 'motdepasse-solide' }, ip);
    expect(ok.status).toBe(200);
    const dup = await call('sign-up/email', { name: 'B', email: email('dup'), password: 'autre-mot-de-passe' }, ip);
    expect(dup.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(users).where(eq(users.email, email('dup')))).toHaveLength(1);
  });

  it('gives the same generic failure for a wrong password and an unknown account', async () => {
    const ip = freshIp();
    await call('sign-up/email', { name: 'C', email: email('login'), password: 'motdepasse-solide' }, ip);
    const good = await call('sign-in/email', { email: email('login'), password: 'motdepasse-solide' }, ip);
    expect(good.status).toBe(200);
    const wrong = await call('sign-in/email', { email: email('login'), password: 'mauvais-mot-de-passe' }, ip);
    const unknown = await call('sign-in/email', { email: email('ghost'), password: 'mauvais-mot-de-passe' }, ip);
    expect(wrong.status).toBe(unknown.status);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it('answers a password reset request identically for known and unknown emails and sends once', async () => {
    const ip = freshIp();
    await call('sign-up/email', { name: 'Dora', email: email('reset'), password: 'motdepasse-solide' }, ip);
    const known = await call('request-password-reset', { email: email('reset') }, ip);
    const unknown = await call('request-password-reset', { email: email('nobody') }, ip);
    expect(known.status).toBe(200);
    expect(known.status).toBe(unknown.status);
    expect(await known.json()).toEqual(await unknown.json());

    await vi.waitFor(() => expect(sendPasswordReset).toHaveBeenCalledTimes(1));
    const arg = (sendPasswordReset.mock.calls[0] as unknown as [
      { verificationId: string; to: string; firstName: string; resetUrl: string },
    ])[0];
    expect(arg.to).toBe(email('reset'));
    expect(arg.firstName).toBe('Dora');
    expect(arg.resetUrl).toMatch(/^http:\/\/localhost:3000\/connexion\/reinitialiser\?token=[^&]+$/);
    const [verification] = await db
      .select()
      .from(verifications)
      .where(eq(verifications.id, arg.verificationId));
    expect(verification).toBeTruthy();
    const token = new URL(arg.resetUrl).searchParams.get('token')!;
    expect(verification!.identifier).toBe(`reset-password:${token}`);
    const ttl = verification!.expiresAt.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(55 * 60_000);
    expect(ttl).toBeLessThanOrEqual(60 * 60_000);

    const reset = await call('reset-password', { newPassword: 'nouveau-mot-de-passe', token }, ip);
    expect(reset.status).toBe(200);
    const relog = await call('sign-in/email', { email: email('reset'), password: 'nouveau-mot-de-passe' }, ip);
    expect(relog.status).toBe(200);
  });

  it('keeps the reset response unchanged when the email provider fails', async () => {
    sendPasswordReset.mockRejectedValueOnce(new Error('resend down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ip = freshIp();
    await call('sign-up/email', { name: 'Eve', email: email('outage'), password: 'motdepasse-solide' }, ip);
    const res = await call('request-password-reset', { email: email('outage') }, ip);
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(sendPasswordReset).toHaveBeenCalledTimes(1));
  });

  it('caps reset emails per address (4th request within the hour sends nothing, same response)', async () => {
    const address = email('bomb');
    await call('sign-up/email', { name: 'Bob', email: address, password: 'motdepasse-solide' }, freshIp());
    emailKeys.push(createHash('sha256').update(address, 'utf8').digest('hex'));
    const bodies: unknown[] = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await call('request-password-reset', { email: address.toUpperCase() }, freshIp());
      expect(res.status).toBe(200);
      bodies.push(await res.json());
    }
    await vi.waitFor(() => expect(sendPasswordReset).toHaveBeenCalledTimes(3));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(sendPasswordReset).toHaveBeenCalledTimes(3);
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
  });

  it('sends no reset email in production when NEXT_PUBLIC_SITE_URL is empty', async () => {
    const address = email('prodnourl');
    await call('sign-up/email', { name: 'Pat', email: address, password: 'motdepasse-solide' }, freshIp());
    const before = { app: process.env.APP_ENV, site: process.env.NEXT_PUBLIC_SITE_URL };
    process.env.APP_ENV = 'production';
    process.env.NEXT_PUBLIC_SITE_URL = '';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await call('request-password-reset', { email: address }, freshIp());
      expect(res.status).toBe(200);
      await vi.waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('NEXT_PUBLIC_SITE_URL missing')),
      );
      expect(sendPasswordReset).not.toHaveBeenCalled();
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(address);
    } finally {
      process.env.APP_ENV = before.app;
      process.env.NEXT_PUBLIC_SITE_URL = before.site;
    }
  });

  it('rate limits POST requests per IP (21st call is calm 429 and writes nothing)', async () => {
    const ip = freshIp();
    for (let i = 0; i < 20; i += 1) {
      const res = await call('sign-in/email', { email: email(`rl${i}`), password: 'mauvais-mot-de-passe' }, ip);
      expect(res.status).not.toBe(429);
    }
    const blocked = await call(
      'sign-up/email',
      { name: 'Z', email: email('blocked'), password: 'motdepasse-solide' },
      ip,
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('cache-control')).toBe('no-store');
    expect(await blocked.json()).toMatchObject({ code: 'RATE_LIMITED' });
    expect(await db.select().from(users).where(eq(users.email, email('blocked')))).toHaveLength(0);

    const other = await call('sign-in/email', { email: email('rl'), password: 'x'.repeat(10) }, freshIp());
    expect(other.status).not.toBe(429);
  });

  it('never has a way to set role ADMIN through update-user', async () => {
    const ip = freshIp();
    const res = await call('sign-up/email', { name: 'F', email: email('upd'), password: 'motdepasse-solide' }, ip);
    const cookie = sessionCookie(res);
    const upd = await call('update-user', { role: 'ADMIN', name: 'F2' }, ip, cookie);
    expect(upd.status).toBeGreaterThanOrEqual(400);
    const [row] = await db.select().from(users).where(eq(users.email, email('upd')));
    expect(row!.role).toBe('CUSTOMER');
  });
});
