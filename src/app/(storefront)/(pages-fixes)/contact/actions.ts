'use server';

import { headers } from 'next/headers';
import type { ActionResult } from '@/lib/action-result';
import { getClientIpFromHeaders } from '@/lib/client-ip';
import { getContainer } from '@/lib/container';
import type { ContactSubmissionResult } from '@/modules/editorial';

export async function submitContactAction(
  payload: unknown,
): Promise<ActionResult<ContactSubmissionResult>> {
  const requestHeaders = await headers();
  const clientIpKey = getClientIpFromHeaders(requestHeaders);
  return getContainer().editorial.submitContactRequest(payload, clientIpKey);
}
