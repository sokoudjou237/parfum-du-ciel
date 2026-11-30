import { NextResponse, type NextRequest } from 'next/server';
import { verifyCronSecret } from '@/modules/checkout-orders';
import { getContainer } from '@/lib/container';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET?.trim() ?? '';
  if (secret.length === 0) {
    // Fail closed: never run without a configured secret.
    return NextResponse.json(
      { error: 'cron_not_configured' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  if (!verifyCronSecret(request.headers.get('authorization'), secret)) {
    return NextResponse.json(
      { error: 'unauthorized' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const result = await getContainer().checkoutOrders.runExpirationCron();
  if (!result.ok) {
    return NextResponse.json(
      { error: 'internal_error' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
  if (result.skipped) {
    return NextResponse.json({ skipped: true }, { status: 200, headers: NO_STORE_HEADERS });
  }
  const { ok: _ok, skipped: _skipped, ...counters } = result;
  void _ok;
  void _skipped;
  return NextResponse.json(counters, { status: 200, headers: NO_STORE_HEADERS });
}
