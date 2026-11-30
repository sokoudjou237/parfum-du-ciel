import { NextResponse, type NextRequest } from 'next/server';
import { getContainer } from '@/lib/container';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const signature = request.headers.get('stripe-signature');
  if (!signature || signature.trim().length === 0) {
    return NextResponse.json(
      { received: false },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  // Raw body is required for HMAC verification; never parse before the signature check.
  const rawBody = await request.text();

  const result = await getContainer().checkoutOrders.handleStripeWebhook(
    rawBody,
    signature,
  );

  if (!result.ok) {
    if (result.code === 'INVALID_SIGNATURE') {
      return NextResponse.json(
        { received: false },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { received: false },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { received: true, ...(result.duplicate ? { duplicate: true } : {}) },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
