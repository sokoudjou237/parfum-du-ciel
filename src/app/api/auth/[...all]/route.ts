import { NextResponse, type NextRequest } from 'next/server';
import { getAuth } from '@/lib/auth';
import { buildRateLimitKey, getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AUTH_RATE_LIMIT_MAX = 20;
const AUTH_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;
const AUTH_RATE_LIMIT_SCOPE = 'auth:post';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

function calmResponse(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ code, message }, { status, headers: NO_STORE_HEADERS });
}

export async function GET(request: NextRequest): Promise<Response> {
  try {
    return await getAuth().handler(request);
  } catch {
    console.error('[api/auth] GET failed');
    return calmResponse(500, 'INTERNAL_ERROR', 'Service momentanément indisponible.');
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const key = buildRateLimitKey(AUTH_RATE_LIMIT_SCOPE, getClientIpFromHeaders(request.headers));
    const limit = await getContainer().rateLimitStore.consume({
      key,
      limit: AUTH_RATE_LIMIT_MAX,
      windowSeconds: AUTH_RATE_LIMIT_WINDOW_SECONDS,
    });
    if (!limit.allowed) {
      return calmResponse(
        429,
        'RATE_LIMITED',
        'Trop de tentatives. Merci de patienter quelques minutes avant de réessayer.',
      );
    }
    return await getAuth().handler(request);
  } catch {
    console.error('[api/auth] POST failed');
    return calmResponse(500, 'INTERNAL_ERROR', 'Service momentanément indisponible.');
  }
}
