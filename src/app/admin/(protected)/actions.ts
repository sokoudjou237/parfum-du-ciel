'use server';

import { actionError, actionOk, type ActionResult } from '@/lib/action-result';
import { requireAdminAction } from '@/lib/admin-auth';
import { getContainer } from '@/lib/container';
import type { AdminDashboardKpis } from '@/modules/checkout-orders';

export async function getAdminDashboardSnapshotAction(): Promise<
  ActionResult<AdminDashboardKpis>
> {
  const auth = await requireAdminAction();
  if (!auth.ok) {
    return actionError(auth.code, auth.message);
  }

  try {
    const kpis = await getContainer().checkoutOrders.getAdminDashboardKpis();
    return actionOk(kpis);
  } catch {
    console.error('[admin/actions] dashboard snapshot failed');
    return actionError('INTERNAL_ERROR', 'Impossible de charger les indicateurs.');
  }
}
