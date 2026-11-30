import { NextResponse, type NextRequest } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';
import {
  CHECKOUT_SESSION_COOKIE_NAME,
  generateCheckoutSessionToken,
  isProductionRuntime,
  resolveCheckoutHmacSecret,
  signCheckoutSessionCookie,
  verifyCheckoutSessionCookie,
  type CheckoutOrderResult,
} from '@/modules/checkout-orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

function mapFailureStatus(result: Extract<CheckoutOrderResult<never>, { ok: false }>): number {
  if (result.reason === 'PAYMENT_GATEWAY_ERROR') {
    return 502;
  }
  switch (result.code) {
    case 'VALIDATION_ERROR':
      return 400;
    case 'RATE_LIMITED':
      return 429;
    case 'CONFLICT':
      return 409;
    case 'NOT_FOUND':
      return 404;
    default:
      return 500;
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: 'VALIDATION_ERROR',
        reason: 'VALIDATION_ERROR',
        message: 'Le corps de la requête JSON est invalide.',
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let hmacSecret: string;
  try {
    hmacSecret = resolveCheckoutHmacSecret();
  } catch {
    console.error('[api/checkout/initiate-payment] missing CHECKOUT_HMAC_SECRET');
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
  const existingSession = verifyCheckoutSessionCookie(rawCookie, hmacSecret);
  const sessionToken = existingSession?.sessionToken ?? generateCheckoutSessionToken();
  const clientIpKey = getClientIpFromHeaders(request.headers);

  // Optional session: a guest checkout stays possible (`user_id` stays null).
  const sessionUser = await getSessionUser(request.headers);

  const result = await getContainer().checkoutOrders.initiatePayment(body, {
    clientIpKey,
    checkoutSessionToken: sessionToken,
    userId: sessionUser?.id ?? null,
  });

  if (!result.ok) {
    return NextResponse.json(result, {
      status: mapFailureStatus(result),
      headers: NO_STORE_HEADERS,
    });
  }

  const signedCookie = signCheckoutSessionCookie(
    {
      sessionToken,
      checkoutIntentId: result.data.checkoutIntentId,
      issuedAt: Date.now(),
    },
    hmacSecret,
  );

  const response = NextResponse.json(result, {
    status: 200,
    headers: NO_STORE_HEADERS,
  });

  response.cookies.set(CHECKOUT_SESSION_COOKIE_NAME, signedCookie, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isProductionRuntime(),
    maxAge: 24 * 60 * 60,
  });

  return response;
}
