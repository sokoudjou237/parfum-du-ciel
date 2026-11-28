'use server';

import { headers } from 'next/headers';
import type { ActionResult } from '@/lib/action-result';
import { getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';
import type { CartEvaluationResult } from '@/modules/pricing-shipping';

export async function recalculateCartAction(
  payload: unknown,
): Promise<ActionResult<CartEvaluationResult>> {
  const requestHeaders = await headers();
  const clientIpKey = getClientIpFromHeaders(requestHeaders);
  return getContainer().pricingShipping.evaluateCart(payload, clientIpKey);
}

export async function applyPromoCodeAction(
  payload: unknown,
): Promise<ActionResult<CartEvaluationResult>> {
  const requestHeaders = await headers();
  const clientIpKey = getClientIpFromHeaders(requestHeaders);
  return getContainer().pricingShipping.applyPromoCode(payload, clientIpKey);
}
