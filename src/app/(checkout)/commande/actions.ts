'use server';

import { headers } from 'next/headers';
import type { ActionResult } from '@/lib/action-result';
import { getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';
import type {
  CartEvaluationResult,
  CheckoutShippingQuote,
} from '@/modules/pricing-shipping';

export async function recalculateCheckoutCartAction(
  payload: unknown,
): Promise<ActionResult<CartEvaluationResult>> {
  const requestHeaders = await headers();
  const clientIpKey = getClientIpFromHeaders(requestHeaders);
  return getContainer().pricingShipping.evaluateCart(payload, clientIpKey);
}

export async function quoteCheckoutShippingAction(
  payload: unknown,
): Promise<ActionResult<CheckoutShippingQuote>> {
  const requestHeaders = await headers();
  const clientIpKey = getClientIpFromHeaders(requestHeaders);
  return getContainer().pricingShipping.quoteCheckoutShipping(payload, clientIpKey);
}
