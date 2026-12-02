import { eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { sessions } from '@/db/schema';
import { getDb } from '@/infra/db';
import { getAuth, getSessionUser, type AuthenticatedUser } from '@/lib/auth';

export interface AdminUser extends AuthenticatedUser {
  role: 'ADMIN';
}

export type AdminSessionResult =
  | { ok: true; user: AdminUser }
  | { ok: false; status: 401 | 403; code: 'UNAUTHORIZED' | 'FORBIDDEN'; message: string };

export class AdminAnonymizationForbiddenError extends Error {
  constructor() {
    super('Le compte administrateur ne peut pas être anonymisé.');
    this.name = 'AdminAnonymizationForbiddenError';
  }
}

/**
 * Prevents RGPD anonymization of the single ADMIN account (AD-6 / Story 4.1).
 */
export function assertNotAdminForAnonymization(user: { role: string }): void {
  if (user.role === 'ADMIN') {
    throw new AdminAnonymizationForbiddenError();
  }
}

/**
 * Verifies the current Better Auth session and enforces `role === 'ADMIN'`.
 */
export async function verifyAdminSession(reqHeaders?: Headers): Promise<AdminSessionResult> {
  const effectiveHeaders = reqHeaders ?? (await headers());
  const user = await getSessionUser(effectiveHeaders);
  if (!user) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentification requise.',
    };
  }
  if (user.role !== 'ADMIN') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Accès refusé.',
    };
  }
  return {
    ok: true,
    user: {
      ...user,
      role: 'ADMIN',
    },
  };
}

/**
 * Depth-in-defense guard for `/admin/(protected)/**` server components.
 * Redirects unauthenticated or non-admin users to `/admin/connexion`.
 */
export async function requireAdmin(): Promise<AdminUser> {
  const result = await verifyAdminSession();
  if (!result.ok) {
    redirect('/admin/connexion');
  }
  return result.user;
}

/**
 * Depth-in-defense guard for `/api/admin/**` route handlers.
 */
export async function requireAdminApi(
  reqHeaders: Headers,
): Promise<{ ok: true; user: AdminUser } | { ok: false; response: NextResponse }> {
  const result = await verifyAdminSession(reqHeaders);
  if (!result.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { code: result.code, message: result.message },
        { status: result.status, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }
  return { ok: true, user: result.user };
}

/**
 * Depth-in-defense guard for admin Server Actions.
 */
export async function requireAdminAction(): Promise<
  | { ok: true; user: AdminUser }
  | { ok: false; code: 'UNAUTHORIZED' | 'FORBIDDEN'; message: string }
> {
  const result = await verifyAdminSession();
  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }
  return { ok: true, user: result.user };
}

export type AdminSignInResult =
  | { ok: true; setCookies: string[] }
  | { ok: false; status: 401 | 500; code: 'INVALID_CREDENTIALS' | 'INTERNAL_ERROR'; message: string };

const INVALID_CREDENTIALS_RESULT: AdminSignInResult = {
  ok: false,
  status: 401,
  code: 'INVALID_CREDENTIALS',
  message: 'Identifiants incorrects.',
};

/**
 * Authenticates an ADMIN via Better Auth while revoking any newly created session
 * if the account is a `CUSTOMER` — returning the exact same neutral 401 response
 * with zero `Set-Cookie` header (anti-enumeration).
 */
export async function signInAdmin(input: {
  email: string;
  password: string;
  headers: Headers;
}): Promise<AdminSignInResult> {
  try {
    const response = await getAuth().api.signInEmail({
      body: {
        email: input.email.trim().toLowerCase(),
        password: input.password,
      },
      headers: input.headers,
      asResponse: true,
    });

    if (!response.ok) {
      if (response.status >= 500) {
        return {
          ok: false,
          status: 500,
          code: 'INTERNAL_ERROR',
          message: 'Service momentanément indisponible.',
        };
      }
      return INVALID_CREDENTIALS_RESULT;
    }

    const payload = (await response.json().catch(() => null)) as {
      token?: string;
      user?: { role?: string };
    } | null;

    if (payload?.user?.role !== 'ADMIN') {
      if (payload?.token) {
        const db = getDb();
        if (db) {
          await db.delete(sessions).where(eq(sessions.token, payload.token)).catch(() => {});
        }
      }
      return INVALID_CREDENTIALS_RESULT;
    }

    return {
      ok: true,
      setCookies: response.headers.getSetCookie(),
    };
  } catch (error) {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status?: unknown }).status)
        : 0;
    if (status >= 400 && status < 500) {
      return INVALID_CREDENTIALS_RESULT;
    }
    console.error(
      `[admin-auth] sign-in failed (${error instanceof Error ? error.name : 'unknown'})`,
    );
    return {
      ok: false,
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Service momentanément indisponible.',
    };
  }
}
