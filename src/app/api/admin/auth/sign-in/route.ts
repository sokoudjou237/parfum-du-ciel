import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { signInAdmin } from '@/lib/admin-auth';
import { buildRateLimitKey, getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ADMIN_SIGNIN_RATE_LIMIT_MAX = 20;
const ADMIN_SIGNIN_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;
const ADMIN_SIGNIN_RATE_LIMIT_SCOPE = 'admin:signin';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

const adminSignInBodySchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

function jsonNoStore(status: number, body: Record<string, unknown>): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const key = buildRateLimitKey(
      ADMIN_SIGNIN_RATE_LIMIT_SCOPE,
      getClientIpFromHeaders(request.headers),
    );
    const limit = await getContainer().rateLimitStore.consume({
      key,
      limit: ADMIN_SIGNIN_RATE_LIMIT_MAX,
      windowSeconds: ADMIN_SIGNIN_RATE_LIMIT_WINDOW_SECONDS,
    });
    if (!limit.allowed) {
      return jsonNoStore(429, {
        code: 'RATE_LIMITED',
        message: 'Trop de tentatives. Merci de patienter quelques minutes avant de réessayer.',
      });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = adminSignInBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonNoStore(401, {
        code: 'INVALID_CREDENTIALS',
        message: 'Identifiants incorrects.',
      });
    }

    const result = await signInAdmin({
      email: parsed.data.email,
      password: parsed.data.password,
      headers: request.headers,
    });

    if (!result.ok) {
      return jsonNoStore(result.status, {
        code: result.code,
        message: result.message,
      });
    }

    const response = jsonNoStore(200, { ok: true });
    for (const cookie of result.setCookies) {
      response.headers.append('set-cookie', cookie);
    }
    return response;
  } catch {
    console.error('[api/admin/auth/sign-in] failed');
    return jsonNoStore(500, {
      code: 'INTERNAL_ERROR',
      message: 'Service momentanément indisponible.',
    });
  }
}
