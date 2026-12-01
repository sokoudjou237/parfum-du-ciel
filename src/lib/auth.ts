import { createHash } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { nextCookies } from 'better-auth/next-js';
import { eq } from 'drizzle-orm';
import { accounts, sessions, users, verifications } from '@/db/schema';
import { getDb } from '@/infra/db';
import { getContainer } from '@/lib/container';
import { getSiteOrigin } from '@/lib/site-url';
import { isProductionRuntime } from '@/modules/checkout-orders';

export const AUTH_MIN_PASSWORD_LENGTH = 8;
export const AUTH_RESET_TOKEN_TTL_SECONDS = 60 * 60;
export const RESET_EMAIL_RATE_LIMIT_MAX = 3;
export const RESET_EMAIL_RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
const RESET_TOKEN_IDENTIFIER_PREFIX = 'reset-password:';
const DEV_TEST_AUTH_SECRET = 'dev-only-better-auth-secret-do-not-use-in-production-0123456789';

function parseOrigin(raw: string | undefined): string | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }
  try {
    return new URL(raw.trim()).origin;
  } catch (error) {
    // Redacted: error name only (no message, no PII, no secret).
    console.error(
      `[auth] session lookup failed (${error instanceof Error ? error.name : 'unknown'})`,
    );
    return null;
  }
}

/** Public origin (`NEXT_PUBLIC_SITE_URL`) used for links and trusted origins. */
export function resolveSiteOrigin(env: Record<string, string | undefined> = process.env): string {
  const origin = getSiteOrigin(env);
  if (origin) {
    return origin;
  }
  if (isProductionRuntime(env)) {
    throw new Error('NEXT_PUBLIC_SITE_URL is required (valid http(s) origin) in production/staging');
  }
  return 'http://localhost:3000';
}

/**
 * Trusted origins: the site origin only, plus optional extra origins listed in
 * `BETTER_AUTH_TRUSTED_ORIGINS` (comma-separated, used for local E2E hosts).
 */
export function resolveTrustedOrigins(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const extra = (env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((value) => parseOrigin(value))
    .filter((value): value is string => value !== null);
  return Array.from(new Set([resolveSiteOrigin(env), ...extra]));
}

export function resolveAuthSecret(env: Record<string, string | undefined> = process.env): string {
  const configured = env.BETTER_AUTH_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (isProductionRuntime(env)) {
    throw new Error('BETTER_AUTH_SECRET is required in production');
  }
  return DEV_TEST_AUTH_SECRET;
}

async function findVerificationId(token: string): Promise<string | null> {
  const db = getDb();
  if (!db) {
    return null;
  }
  const rows = await db
    .select({ id: verifications.id })
    .from(verifications)
    .where(eq(verifications.identifier, `${RESET_TOKEN_IDENTIFIER_PREFIX}${token}`))
    .limit(1);
  return rows[0]?.id ?? null;
}

function createAuth() {
  const db = getDb();
  if (!db) {
    throw new Error('DATABASE_URL is not configured');
  }
  const siteOrigin = resolveSiteOrigin();

  return betterAuth({
    appName: 'PARFUM DU CIEL',
    baseURL: parseOrigin(process.env.BETTER_AUTH_URL) ?? siteOrigin,
    secret: resolveAuthSecret(),
    trustedOrigins: resolveTrustedOrigins(),
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    // Throttling is owned by the persistent per-IP limiter of `/api/auth/[...all]` (rate_limits);
    // Better Auth's in-memory limiter keys on X-Forwarded-For and is not shared across instances.
    rateLimit: { enabled: false },
    advanced: {
      database: { generateId: 'uuid' },
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: 'CUSTOMER',
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: AUTH_MIN_PASSWORD_LENGTH,
      requireEmailVerification: false,
      resetPasswordTokenExpiresIn: AUTH_RESET_TOKEN_TTL_SECONDS,
      revokeSessionsOnPasswordReset: true,
      // Never throws: a mail outage must not change the (anti-enumeration) response.
      sendResetPassword: async ({ user, token }) => {
        try {
          // Production without a public origin would mail a localhost link: send nothing.
          if (isProductionRuntime() && !getSiteOrigin()) {
            console.error('[auth] PASSWORD_RESET email skipped: NEXT_PUBLIC_SITE_URL missing');
            return;
          }
          // Per-address bucket (hashed key) against distributed mail-bombing; silent skip.
          const emailKey = createHash('sha256')
            .update(user.email.trim().toLowerCase(), 'utf8')
            .digest('hex');
          const bucket = await getContainer().rateLimitStore.consume({
            key: `auth:reset-email:${emailKey}`,
            limit: RESET_EMAIL_RATE_LIMIT_MAX,
            windowSeconds: RESET_EMAIL_RATE_LIMIT_WINDOW_SECONDS,
          });
          if (!bucket.allowed) {
            return;
          }
          const verificationId = await findVerificationId(token);
          if (!verificationId) {
            return;
          }
          await getContainer().notifications.sendPasswordReset({
            verificationId,
            to: user.email,
            firstName: user.name.trim().split(/\s+/)[0] ?? '',
            resetUrl: `${resolveSiteOrigin()}/connexion/reinitialiser?token=${encodeURIComponent(token)}`,
          });
        } catch {
          console.error('[auth] password reset email failed');
        }
      },
    },
    plugins: [nextCookies()],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

let cachedAuth: AuthInstance | null = null;

/** Lazily built so `next build` never requires runtime secrets. */
export function getAuth(): AuthInstance {
  cachedAuth ??= createAuth();
  return cachedAuth;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: 'CUSTOMER' | 'ADMIN';
}

/** Reads the current session from request headers; never throws (null on any failure). */
export async function getSessionUser(headers: Headers): Promise<AuthenticatedUser | null> {
  try {
    const session = await getAuth().api.getSession({ headers });
    if (!session?.user) {
      return null;
    }
    const role = (session.user as { role?: string }).role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER';
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role,
    };
  } catch (error) {
    // Redacted: error name only (no message, no PII, no secret).
    console.error(
      `[auth] session lookup failed (${error instanceof Error ? error.name : 'unknown'})`,
    );
    return null;
  }
}
