import { NextResponse, type NextRequest } from 'next/server';
import { getContainer } from '@/lib/container';
import {
  CHECKOUT_SESSION_COOKIE_NAME,
  isProductionRuntime,
  resolveCheckoutHmacSecret,
  verifyCheckoutSessionCookie,
} from '@/modules/checkout-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(CHECKOUT_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isProductionRuntime(),
    maxAge: 0,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const rawCookie = request.cookies.get(CHECKOUT_SESSION_COOKIE_NAME)?.value;

  if (!rawCookie) {
    const response = NextResponse.json(
      {
        ok: true,
        data: {
          releasedIntentsCount: 0,
          releasedReservationsCount: 0,
          releasedRedemptionsCount: 0,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
    clearSessionCookie(response);
    return response;
  }

  let hmacSecret: string;
  try {
    hmacSecret = resolveCheckoutHmacSecret();
  } catch {
    console.error('[api/checkout/release-draft] missing CHECKOUT_HMAC_SECRET');
    return NextResponse.json(
      {
        ok: false,
        code: 'INTERNAL_ERROR',
        reason: 'INTERNAL_ERROR',
        message: 'La configuration de sécurité du paiement est incomplète.',
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  const sessionPayload = verifyCheckoutSessionCookie(rawCookie, hmacSecret);
  if (!sessionPayload) {
    const response = NextResponse.json(
      {
        ok: false,
        code: 'VALIDATION_ERROR',
        reason: 'UNAUTHORIZED',
        message: 'Session de paiement invalide.',
      },
      { status: 401, headers: NO_STORE_HEADERS },
    );
    clearSessionCookie(response);
    return response;
  }

  const result = await getContainer().checkoutOrders.releaseCheckoutDraft({
    checkoutSessionToken: sessionPayload.sessionToken,
  });

  if (!result.ok) {
    return NextResponse.json(result, {
      status: 500,
      headers: NO_STORE_HEADERS,
    });
  }

  const response = NextResponse.json(result, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
  clearSessionCookie(response);
  return response;
}
