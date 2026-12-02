import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { hashPassword } from 'better-auth/crypto';
import { like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { accounts, rateLimits, users } from '@/db/schema';
import {
  ADMIN_UPLOAD_CACHE_CONTROL,
  ADMIN_UPLOAD_MAX_BYTES,
  buildImmutableR2Key,
  isAllowedR2KeyPrefix,
} from '@/lib/admin-uploads';
import { isValidMediaKey } from '@/lib/media-url';

describe('admin-uploads key builder', () => {
  it('builds safe immutable R2 keys deriving extension strictly from validated MIME type', () => {
    const key = buildImmutableR2Key({
      scope: 'products',
      contentType: 'image/webp',
      filename: '../../Agenda Été 2027.svg',
      now: new Date('2026-12-02T10:00:00.000Z'),
      id: '11111111-2222-3333-4444-555555555555',
    });

    expect(key).toBe('products/2026/12/11111111-2222-3333-4444-555555555555-agenda-ete-2027.webp');
    expect(isValidMediaKey(key)).toBe(true);
    expect(isAllowedR2KeyPrefix(key)).toBe(true);
  });

  it('rejects non-R2 prefixes and local /images/ paths', () => {
    expect(isAllowedR2KeyPrefix('/images/logo.jpeg')).toBe(false);
    expect(isAllowedR2KeyPrefix('other/2026/12/file.jpg')).toBe(false);
    expect(isAllowedR2KeyPrefix('editorial/2026/12/hero.avif')).toBe(true);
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

describe.skipIf(!pgReachable)('POST /api/admin/uploads/presign (PostgreSQL integration)', () => {
  const ORIGIN = 'http://localhost:3000';
  const runTag = `upl41-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 4 });
  const db = drizzle(pgClient, { schema });
  const ips: string[] = [];
  let lockConn: Awaited<ReturnType<typeof pgClient.reserve>> | null = null;

  let presignPost: (req: NextRequest) => Promise<Response>;
  let adminSignInPost: (req: NextRequest) => Promise<Response>;
  let authPost: (req: NextRequest) => Promise<Response>;

  const adminEmail = `${runTag}-admin@exemple.fr`;
  const customerEmail = `${runTag}-customer@exemple.fr`;
  const password = 'motdepasse-upload-solide-42';
  let adminCookie = '';
  let customerCookie = '';

  function freshIp(): string {
    const ip = `10.${1 + Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
    ips.push(ip);
    return ip;
  }

  function extractSessionCookie(res: Response): string {
    const raw = res.headers.getSetCookie().find((c) => c.includes('session_token'));
    return raw ? raw.split(';')[0]! : '';
  }

  async function withR2Env(
    overrides: Record<string, string | undefined>,
    fn: () => Promise<void>,
  ) {
    const keys = [
      'R2_ENDPOINT_URL',
      'R2_PUBLIC_BUCKET',
      'R2_PUBLIC_BASE_URL',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
    ];
    const previous = new Map<string, string | undefined>();
    for (const k of keys) {
      previous.set(k, process.env[k]);
    }
    try {
      for (const [k, v] of Object.entries(overrides)) {
        if (v === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = v;
        }
      }
      await fn();
    } finally {
      for (const [k, v] of previous.entries()) {
        if (v === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = v;
        }
      }
    }
  }

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SITE_URL = ORIGIN;
    delete process.env.BETTER_AUTH_TRUSTED_ORIGINS;

    lockConn = await pgClient.reserve();
    await lockConn`SELECT pg_advisory_lock(hashtext('vitest_admin_suite_lock'))`;

    const passwordHash = await hashPassword(password);
    const adminId = randomUUID();
    const customerId = randomUUID();
    const now = new Date();

    await db.insert(users).values([
      {
        id: adminId,
        name: 'Claire Admin',
        email: adminEmail,
        emailVerified: true,
        role: 'ADMIN',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: customerId,
        name: 'Cliente Test',
        email: customerEmail,
        emailVerified: true,
        role: 'CUSTOMER',
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.insert(accounts).values([
      {
        id: randomUUID(),
        accountId: adminId,
        providerId: 'credential',
        userId: adminId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: randomUUID(),
        accountId: customerId,
        providerId: 'credential',
        userId: customerId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const presignMod = await import('@/app/api/admin/uploads/presign/route');
    const adminSignInMod = await import('@/app/api/admin/auth/sign-in/route');
    const authModRoute = await import('@/app/api/auth/[...all]/route');
    presignPost = presignMod.POST as typeof presignPost;
    adminSignInPost = adminSignInMod.POST as typeof adminSignInPost;
    authPost = authModRoute.POST as typeof authPost;

    const adminLoginRes = await adminSignInPost(
      new NextRequest(`${ORIGIN}/api/admin/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': freshIp() },
        body: JSON.stringify({ email: adminEmail, password }),
      }),
    );
    adminCookie = extractSessionCookie(adminLoginRes);

    const custLoginRes = await authPost(
      new NextRequest(`${ORIGIN}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': freshIp() },
        body: JSON.stringify({ email: customerEmail, password }),
      }),
    );
    customerCookie = extractSessionCookie(custLoginRes);
  });

  afterAll(async () => {
    try {
      await db.delete(users).where(like(users.email, `${runTag}-%`));
      for (const ip of ips) {
        await db.delete(rateLimits).where(like(rateLimits.key, `%${ip}%`));
      }
      if (lockConn) {
        await lockConn`SELECT pg_advisory_unlock(hashtext('vitest_admin_suite_lock'))`.catch(
          () => {},
        );
        lockConn.release();
      }
    } finally {
      await pgClient.end().catch(() => {});
    }
  });

  it('rejects unauthenticated (401) and CUSTOMER (403) requests', async () => {
    const unauth = await presignPost(
      new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': freshIp() },
        body: JSON.stringify({ scope: 'products', contentType: 'image/jpeg', fileSizeBytes: 1024 }),
      }),
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('cache-control')).toBe('no-store');

    const cust = await presignPost(
      new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          cookie: customerCookie,
          'x-real-ip': freshIp(),
        },
        body: JSON.stringify({ scope: 'products', contentType: 'image/jpeg', fileSizeBytes: 1024 }),
      }),
    );
    expect(cust.status).toBe(403);
    expect(cust.headers.get('cache-control')).toBe('no-store');
  });

  it('rejects SVG, oversized files (> 10 Mo), and unknown scopes with 400', async () => {
    const ip = freshIp();
    const svgRes = await presignPost(
      new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          cookie: adminCookie,
          'x-real-ip': ip,
        },
        body: JSON.stringify({
          scope: 'products',
          contentType: 'image/svg+xml',
          fileSizeBytes: 1024,
        }),
      }),
    );
    expect(svgRes.status).toBe(400);
    expect(await svgRes.json()).toMatchObject({ code: 'INVALID_MIME_TYPE' });

    const bigRes = await presignPost(
      new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          cookie: adminCookie,
          'x-real-ip': ip,
        },
        body: JSON.stringify({
          scope: 'editorial',
          contentType: 'image/png',
          fileSizeBytes: ADMIN_UPLOAD_MAX_BYTES + 1,
        }),
      }),
    );
    expect(bigRes.status).toBe(400);
    expect(await bigRes.json()).toMatchObject({ code: 'FILE_TOO_LARGE' });

    const badScope = await presignPost(
      new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          cookie: adminCookie,
          'x-real-ip': ip,
        },
        body: JSON.stringify({
          scope: 'invoices',
          contentType: 'image/png',
          fileSizeBytes: 1024,
        }),
      }),
    );
    expect(badScope.status).toBe(400);
    expect(await badScope.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('returns 503 when R2 is unconfigured and 200 with signed R2 URL when configured', async () => {
    const ip = freshIp();
    await withR2Env(
      {
        R2_ENDPOINT_URL: undefined,
        R2_PUBLIC_BUCKET: undefined,
        R2_PUBLIC_BASE_URL: undefined,
        R2_ACCESS_KEY_ID: undefined,
        R2_SECRET_ACCESS_KEY: undefined,
      },
      async () => {
        const res = await presignPost(
          new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: ORIGIN,
              cookie: adminCookie,
              'x-real-ip': ip,
            },
            body: JSON.stringify({
              scope: 'products',
              contentType: 'image/jpeg',
              fileSizeBytes: 4096,
            }),
          }),
        );
        expect(res.status).toBe(503);
        expect(await res.json()).toMatchObject({ code: 'STORAGE_NOT_CONFIGURED' });
      },
    );

    await withR2Env(
      {
        R2_ENDPOINT_URL: 'https://account-id.r2.cloudflarestorage.com',
        R2_PUBLIC_BUCKET: 'parfum-public',
        R2_PUBLIC_BASE_URL: 'https://media.parfumduciel.fr',
        R2_ACCESS_KEY_ID: 'key-id',
        R2_SECRET_ACCESS_KEY: 'secret-key',
      },
      async () => {
        for (const [scope, contentType, ext] of [
          ['products', 'image/jpeg', 'jpg'],
          ['products', 'image/png', 'png'],
          ['editorial', 'image/webp', 'webp'],
          ['editorial', 'image/avif', 'avif'],
        ] as const) {
          const res = await presignPost(
            new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                origin: ORIGIN,
                cookie: adminCookie,
                'x-real-ip': ip,
              },
              body: JSON.stringify({
                scope,
                contentType,
                fileSizeBytes: 5120,
                filename: 'Visuel 2027.png',
              }),
            }),
          );
          expect(res.status).toBe(200);
          expect(res.headers.get('cache-control')).toBe('no-store');
          const payload = (await res.json()) as {
            uploadUrl: string;
            key: string;
            publicUrl: string;
            requiredHeaders: Record<string, string>;
            maxBytes: number;
            expiresAt: string;
          };
          expect(payload.key.startsWith(`${scope}/`)).toBe(true);
          expect(payload.key.endsWith(`.${ext}`)).toBe(true);
          expect(payload.publicUrl).toBe(`https://media.parfumduciel.fr/${payload.key}`);
          expect(payload.requiredHeaders).toEqual({
            'Content-Type': contentType,
            'Cache-Control': ADMIN_UPLOAD_CACHE_CONTROL,
          });
          expect(payload.maxBytes).toBe(ADMIN_UPLOAD_MAX_BYTES);
          expect(payload.uploadUrl).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
        }
      },
    );
  });

  it('rate limits presign calls after 60 requests per IP', async () => {
    const ip = freshIp();
    for (let i = 0; i < 60; i += 1) {
      const res = await presignPost(
        new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGIN,
            cookie: adminCookie,
            'x-real-ip': ip,
          },
          body: JSON.stringify({
            scope: 'products',
            contentType: 'image/svg+xml',
            fileSizeBytes: 1024,
          }),
        }),
      );
      expect(res.status).toBe(400);
    }

    const blocked = await presignPost(
      new NextRequest(`${ORIGIN}/api/admin/uploads/presign`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          cookie: adminCookie,
          'x-real-ip': ip,
        },
        body: JSON.stringify({
          scope: 'products',
          contentType: 'image/jpeg',
          fileSizeBytes: 1024,
        }),
      }),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('cache-control')).toBe('no-store');
  });
});
