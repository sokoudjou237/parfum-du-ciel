'use server';

import { cookies, headers } from 'next/headers';
import { getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';
import {
  isProductionRuntime,
  TRACKING_PROOF_COOKIE_NAME,
  type TrackingDetail,
  type TrackingVerifiedResult,
} from '@/modules/checkout-orders';

export type SuiviFormState =
  | { status: 'idle' }
  | { status: 'neutral' }
  | { status: 'rate_limited' }
  | { status: 'error' }
  | { status: 'verified'; detail: TrackingDetail };

async function toState(result: TrackingVerifiedResult): Promise<SuiviFormState> {
  if (result.kind !== 'verified') {
    return { status: result.kind };
  }
  const cookieStore = await cookies();
  cookieStore.set(TRACKING_PROOF_COOKIE_NAME, result.proofCookie.value, {
    httpOnly: true,
    secure: isProductionRuntime(),
    sameSite: 'lax',
    path: '/suivi',
    maxAge: result.proofCookie.maxAgeSeconds,
  });
  return { status: 'verified', detail: result.detail };
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

export async function rechercherSuiviAction(
  _previous: SuiviFormState,
  formData: FormData,
): Promise<SuiviFormState> {
  const clientIpKey = getClientIpFromHeaders(await headers());
  const result = await getContainer().checkoutOrders.lookupTrackingByOrderNumber(
    { orderNumber: field(formData, 'orderNumber'), secondary: field(formData, 'secondary') },
    { clientIpKey },
  );
  return toState(result);
}

export async function verifierSuiviJetonAction(
  _previous: SuiviFormState,
  formData: FormData,
): Promise<SuiviFormState> {
  const clientIpKey = getClientIpFromHeaders(await headers());
  const result = await getContainer().checkoutOrders.verifyTrackingSecondary(
    field(formData, 'token'),
    field(formData, 'secondary'),
    { clientIpKey },
  );
  return toState(result);
}
