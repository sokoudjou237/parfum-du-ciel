import { NextResponse, type NextRequest } from 'next/server';
import { getContainer } from '@/lib/container';
import {
  CHECKOUT_SESSION_COOKIE_NAME,
  resolveCheckoutHmacSecret,
  verifyCheckoutSessionCookie,
} from '@/modules/checkout-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

export async function GET(request: NextRequest): Promise<NextResponse> {
  let hmacSecret: string;
  try {
    hmacSecret = resolveCheckoutHmacSecret();
  } catch {
    console.error('[api/checkout/status] missing CHECKOUT_HMAC_SECRET');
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

  const rawCookie = request.cookies.get(CHECKOUT_SESSION_COOKIE_NAME)?.value;
  const sessionPayload = verifyCheckoutSessionCookie(rawCookie, hmacSecret);

  if (!sessionPayload) {
    return NextResponse.json(
      {
        ok: false,
        code: 'VALIDATION_ERROR',
        reason: 'UNAUTHORIZED',
        message: 'Session de paiement absente ou invalide.',
      },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const result = await getContainer().checkoutOrders.getPaymentStatus({
    checkoutSessionToken: sessionPayload.sessionToken,
    checkoutIntentId: sessionPayload.checkoutIntentId ?? null,
  });

  if (!result.ok) {
    const status = result.code === 'NOT_FOUND' ? 404 : 500;
    return NextResponse.json(result, {
      status,
      headers: NO_STORE_HEADERS,
    });
  }

  return NextResponse.json(result, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
