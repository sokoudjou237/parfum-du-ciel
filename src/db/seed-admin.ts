import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from 'better-auth/crypto';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { z } from 'zod';
import { accounts, users } from './schema';

const seedAdminConfigSchema = z.object({
  databaseUrl: z.string().trim().min(1, 'DATABASE_URL is required to run seed-admin'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('ADMIN_EMAIL must be a valid email address')
    .max(254),
  password: z
    .string()
    .min(8, 'ADMIN_BOOTSTRAP_PASSWORD must be at least 8 characters long')
    .max(128),
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .default('Administratrice'),
});

export interface SeedAdminOptions {
  databaseUrl?: string;
  email?: string;
  password?: string;
  name?: string;
}

export interface SeedAdminConfig {
  databaseUrl: string;
  email: string;
  password: string;
  name: string;
}

export type SeedAdminResult = {
  status: 'created' | 'already_exists';
  adminId: string;
};

export function parseSeedAdminConfig(
  options: SeedAdminOptions = {},
  env: Record<string, string | undefined> = process.env,
): SeedAdminConfig {
  const rawName = options.name ?? env.ADMIN_NAME;
  const parsed = seedAdminConfigSchema.safeParse({
    databaseUrl: options.databaseUrl ?? env.DATABASE_URL ?? '',
    email: options.email ?? env.ADMIN_EMAIL ?? '',
    password: options.password ?? env.ADMIN_BOOTSTRAP_PASSWORD ?? '',
    name: rawName && rawName.trim().length > 0 ? rawName : undefined,
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(firstIssue?.message ?? 'Invalid seed-admin configuration');
  }

  return parsed.data;
}

/**
 * CLI-only bootstrap creating the single ADMIN account when no ADMIN exists yet.
 * Refuses to promote an existing CUSTOMER account sharing ADMIN_EMAIL.
 */
export async function seedAdmin(options: SeedAdminOptions = {}): Promise<SeedAdminResult> {
  if (
    options.databaseUrl === undefined &&
    !process.env.DATABASE_URL?.trim() &&
    fs.existsSync('.env')
  ) {
    process.loadEnvFile('.env');
  }

  const config = parseSeedAdminConfig(options, process.env);
  const client = postgres(config.databaseUrl, { max: 1 });
  const db = drizzle(client);

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('seed_admin_bootstrap'))`);

      const existingAdmins = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'ADMIN'))
        .limit(1);

      if (existingAdmins[0]) {
        return {
          status: 'already_exists',
          adminId: existingAdmins[0].id,
        };
      }

      const existingByEmail = await tx
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.email, config.email))
        .limit(1);

      if (existingByEmail[0]) {
        throw new Error('An existing non-admin account already uses ADMIN_EMAIL');
      }

      const passwordHash = await hashPassword(config.password);
      const adminId = randomUUID();
      const now = new Date();

      await tx.insert(users).values({
        id: adminId,
        name: config.name,
        email: config.email,
        emailVerified: true,
        role: 'ADMIN',
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(accounts).values({
        id: randomUUID(),
        accountId: adminId,
        providerId: 'credential',
        userId: adminId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      });

      return {
        status: 'created',
        adminId,
      };
    });
  } finally {
    await client.end();
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  path.basename(process.argv[1] ?? '') === 'seed-admin.ts';

if (isDirectExecution) {
  seedAdmin()
    .then((result) => {
      console.log(`[seed-admin] ${result.status} (id=${result.adminId})`);
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error(
        '[seed-admin] failed:',
        error instanceof Error ? error.message : 'unknown error',
      );
      process.exit(1);
    });
}
