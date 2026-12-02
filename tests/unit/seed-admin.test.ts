import { eq, like } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseSeedAdminConfig, seedAdmin } from '@/db/seed-admin';
import * as schema from '@/db/schema';
import { users } from '@/db/schema';
import { getAuth } from '@/lib/auth';

describe('parseSeedAdminConfig', () => {
  it('validates and normalizes valid configuration', () => {
    const config = parseSeedAdminConfig({
      databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel',
      email: '  Admin@ParfumDuCiel.FR ',
      password: 'motdepasse-admin-solide',
      name: '  Claire ',
    });

    expect(config).toEqual({
      databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel',
      email: 'admin@parfumduciel.fr',
      password: 'motdepasse-admin-solide',
      name: 'Claire',
    });
  });

  it('defaults name to Administratrice when omitted or blank', () => {
    const config = parseSeedAdminConfig(
      {
        databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel',
        email: 'admin@parfumduciel.fr',
        password: 'motdepasse-admin-solide',
        name: '   ',
      },
      {},
    );

    expect(config.name).toBe('Administratrice');
  });

  it('rejects missing databaseUrl, invalid email, or password shorter than 8 chars', () => {
    expect(() =>
      parseSeedAdminConfig(
        { databaseUrl: '', email: 'admin@parfumduciel.fr', password: 'motdepasse-solide' },
        {},
      ),
    ).toThrow(/DATABASE_URL/i);

    expect(() =>
      parseSeedAdminConfig(
        {
          databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel',
          email: 'not-an-email',
          password: 'motdepasse-solide',
        },
        {},
      ),
    ).toThrow(/ADMIN_EMAIL/i);

    expect(() =>
      parseSeedAdminConfig(
        {
          databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel',
          email: 'admin@parfumduciel.fr',
          password: '1234567',
        },
        {},
      ),
    ).toThrow(/8 characters/i);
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

describe.skipIf(!pgReachable)('seedAdmin (PostgreSQL integration)', () => {
  const runTag = `seedadmin-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const pgClient = postgres(process.env.DATABASE_URL!, { max: 2 });
  const db = drizzle(pgClient, { schema });
  let lockConn: Awaited<ReturnType<typeof pgClient.reserve>> | null = null;
  let createdAdminId: string | null = null;

  beforeAll(async () => {
    lockConn = await pgClient.reserve();
    await lockConn`SELECT pg_advisory_lock(hashtext('vitest_admin_suite_lock'))`;
  });

  afterAll(async () => {
    try {
      if (createdAdminId) {
        await db.delete(users).where(eq(users.id, createdAdminId));
      }
      await db.delete(users).where(like(users.email, `${runTag}-%`));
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

  it('refuses to promote an existing CUSTOMER account sharing ADMIN_EMAIL when no ADMIN exists', async () => {
    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'ADMIN'))
      .limit(1);

    if (existingAdmins.length > 0) {
      const res = await seedAdmin({
        databaseUrl: process.env.DATABASE_URL!,
        email: `${runTag}-ignored@exemple.fr`,
        password: 'motdepasse-admin-solide',
      });
      expect(res.status).toBe('already_exists');
      return;
    }

    const customerEmail = `${runTag}-customer@exemple.fr`;
    await db.insert(users).values({
      name: 'Cliente',
      email: customerEmail,
      emailVerified: false,
      role: 'CUSTOMER',
    });

    await expect(
      seedAdmin({
        databaseUrl: process.env.DATABASE_URL!,
        email: customerEmail,
        password: 'motdepasse-admin-solide',
      }),
    ).rejects.toThrow(/non-admin/i);

    const [row] = await db.select().from(users).where(eq(users.email, customerEmail));
    expect(row?.role).toBe('CUSTOMER');
  });

  it('creates a single ADMIN account idempotently that can sign in via Better Auth', async () => {
    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'ADMIN'))
      .limit(1);

    const adminEmail = `${runTag}-admin@exemple.fr`;
    const adminPassword = 'motdepasse-admin-solide-42';

    const first = await seedAdmin({
      databaseUrl: process.env.DATABASE_URL!,
      email: adminEmail,
      password: adminPassword,
      name: 'Claire Admin',
    });

    if (existingAdmins.length === 0) {
      expect(first.status).toBe('created');
      createdAdminId = first.adminId;

      const [adminRow] = await db.select().from(users).where(eq(users.id, first.adminId));
      expect(adminRow?.role).toBe('ADMIN');
      expect(adminRow?.email).toBe(adminEmail);

      // Verify Better Auth can verify the password hash produced by seed-admin.ts
      const authRes = await getAuth().api.signInEmail({
        body: { email: adminEmail, password: adminPassword },
        headers: new Headers(),
        asResponse: true,
      });
      expect(authRes.status).toBe(200);
      const authPayload = (await authRes.json()) as { user?: { role?: string; email?: string } };
      expect(authPayload.user?.role).toBe('ADMIN');
      expect(authPayload.user?.email).toBe(adminEmail);
    } else {
      expect(first.status).toBe('already_exists');
    }

    const second = await seedAdmin({
      databaseUrl: process.env.DATABASE_URL!,
      email: `${runTag}-second-admin@exemple.fr`,
      password: 'autre-mot-de-passe-solide',
    });
    expect(second.status).toBe('already_exists');
    expect(second.adminId).toBe(first.adminId);
  });
});
