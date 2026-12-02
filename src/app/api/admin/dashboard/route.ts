import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import { getContainer } from '@/lib/container';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  const auth = await requireAdminApi(request.headers);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const kpis = await getContainer().checkoutOrders.getAdminDashboardKpis();
    return NextResponse.json(kpis, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    console.error('[api/admin/dashboard] failed');
    return NextResponse.json(
      { code: 'INTERNAL_ERROR', message: 'Service momentanément indisponible.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
