import { NextResponse } from 'next/server';
import { getContainer } from '@/lib/container';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const isHealthy = await getContainer().settings.checkDatabaseHealth();

  if (isHealthy) {
    return NextResponse.json(
      { status: 'ok' },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  return NextResponse.json(
    { status: 'degraded' },
    {
      status: 503,
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
