import { createHash, createHmac, randomBytes } from 'node:crypto';

const DEV_TEST_FALLBACK_HMAC_SECRET = 'pdc-dev-checkout-hmac-secret-not-for-production';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateRecoveryToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(32).toString('hex');
  return {
    rawToken,
    tokenHash: sha256Hex(rawToken),
  };
}

export function isProductionRuntime(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const appEnv = env.APP_ENV?.trim().toLowerCase();
  if (appEnv) {
    return appEnv === 'production';
  }
  return env.NODE_ENV?.trim().toLowerCase() === 'production';
}

/**
 * Resolves `CHECKOUT_HMAC_SECRET ?? BETTER_AUTH_SECRET`.
 * Refuses to fall back when running in production (`APP_ENV === 'production'`,
 * or `NODE_ENV === 'production'` when `APP_ENV` is unset).
 */
export function resolveCheckoutHmacSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured =
    env.CHECKOUT_HMAC_SECRET?.trim() || env.BETTER_AUTH_SECRET?.trim() || '';

  if (configured.length > 0) {
    return configured;
  }

  if (isProductionRuntime(env)) {
    throw new Error(
      'CHECKOUT_HMAC_SECRET (or BETTER_AUTH_SECRET) is required in production',
    );
  }

  return DEV_TEST_FALLBACK_HMAC_SECRET;
}

/**
 * Computes the customer deduplication key stored in `checkout_intents` and
 * `promotion_redemptions`: `u:<userId>` when authenticated, otherwise
 * `HMAC-SHA256(normalizedEmail)`.
 */
export function computeCustomerKeyHash(params: {
  userId?: string | null;
  normalizedEmail: string;
  hmacSecret: string;
}): string {
  if (params.userId) {
    return `u:${params.userId}`;
  }
  return createHmac('sha256', params.hmacSecret)
    .update(params.normalizedEmail, 'utf8')
    .digest('hex');
}
