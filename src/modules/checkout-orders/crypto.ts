import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const DEV_TEST_FALLBACK_HMAC_SECRET = 'pdc-dev-checkout-hmac-secret-not-for-production';

export const CHECKOUT_SESSION_COOKIE_NAME = 'checkout_session';
export const CHECKOUT_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1_000;
export const CHECKOUT_SESSION_FUTURE_SKEW_MS = 5 * 60 * 1_000;

export interface CheckoutSessionCookiePayload {
  sessionToken: string;
  checkoutIntentId?: string;
  issuedAt: number;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateCheckoutSessionToken(): string {
  return randomBytes(32).toString('hex');
}

/**
 * Recovery token: `HMAC-SHA256(secret, 'recovery:' + checkoutIntentId)` (256-bit hex).
 * Derivable so late emails can rebuild the link; only its SHA-256 hash is persisted.
 */
export function deriveRecoveryToken(
  hmacSecret: string,
  checkoutIntentId: string,
): { rawToken: string; tokenHash: string } {
  const rawToken = createHmac('sha256', hmacSecret)
    .update(`recovery:${checkoutIntentId}`, 'utf8')
    .digest('hex');
  return { rawToken, tokenHash: sha256Hex(rawToken) };
}

export function isProductionRuntime(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const appEnv = env.APP_ENV?.trim().toLowerCase();
  if (appEnv) {
    // `staging` is exposed to the Internet: same strictness as production.
    return appEnv === 'production' || appEnv === 'staging';
  }
  return env.NODE_ENV?.trim().toLowerCase() === 'production';
}

/**
 * Resolves `CHECKOUT_HMAC_SECRET ?? BETTER_AUTH_SECRET`.
 * Refuses to fall back when running in production (`APP_ENV` production or staging,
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

/**
 * Signs a checkout session cookie payload in `base64url(JSON).hmacHex` format.
 */
export function signCheckoutSessionCookie(
  payload: CheckoutSessionCookiePayload,
  hmacSecret: string,
): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signatureHex = createHmac('sha256', hmacSecret)
    .update(encodedPayload, 'utf8')
    .digest('hex');
  return `${encodedPayload}.${signatureHex}`;
}

/**
 * Verifies a signed `checkout_session` cookie using constant-time `crypto.timingSafeEqual`.
 * Returns `null` when missing, malformed, or tampered.
 */
export function verifyCheckoutSessionCookie(
  rawCookieValue: string | null | undefined,
  hmacSecret: string,
  nowMs: number = Date.now(),
): CheckoutSessionCookiePayload | null {
  if (typeof rawCookieValue !== 'string' || rawCookieValue.length === 0) {
    return null;
  }

  const parts = rawCookieValue.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [encodedPayload, providedHex] = parts;
  if (!encodedPayload || !providedHex || !/^[0-9a-f]{64}$/i.test(providedHex)) {
    return null;
  }

  const expectedHex = createHmac('sha256', hmacSecret)
    .update(encodedPayload, 'utf8')
    .digest('hex');

  const providedBuf = Buffer.from(providedHex.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const candidate = parsed as Record<string, unknown>;
    if (
      typeof candidate.sessionToken !== 'string' ||
      candidate.sessionToken.trim().length < 16 ||
      candidate.sessionToken.length > 256
    ) {
      return null;
    }
    if (
      candidate.checkoutIntentId !== undefined &&
      (typeof candidate.checkoutIntentId !== 'string' ||
        candidate.checkoutIntentId.trim().length === 0)
    ) {
      return null;
    }
    if (
      typeof candidate.issuedAt !== 'number' ||
      !Number.isFinite(candidate.issuedAt) ||
      candidate.issuedAt > nowMs + CHECKOUT_SESSION_FUTURE_SKEW_MS ||
      nowMs - candidate.issuedAt > CHECKOUT_SESSION_MAX_AGE_MS
    ) {
      return null;
    }

    return {
      sessionToken: candidate.sessionToken,
      ...(typeof candidate.checkoutIntentId === 'string'
        ? { checkoutIntentId: candidate.checkoutIntentId }
        : {}),
      issuedAt: candidate.issuedAt,
    };
  } catch {
    return null;
  }
}

const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * Random, non-sequential public order number: `CMD-AAAA-[10 Base32 Crockford]`.
 */
export function generateOrderNumber(now: Date = new Date()): string {
  const bytes = randomBytes(10);
  let suffix = '';
  for (const byte of bytes) {
    suffix += CROCKFORD_BASE32[byte & 31];
  }
  return `CMD-${now.getUTCFullYear()}-${suffix}`;
}

/**
 * Order tracking token: `HMAC-SHA256(secret, 'tracking:' + orderNumber)` (256-bit hex);
 * only the SHA-256 hash is persisted in `orders.tracking_token_hash`.
 */
export function deriveTrackingToken(
  hmacSecret: string,
  orderNumber: string,
): { rawToken: string; tokenHash: string } {
  const rawToken = createHmac('sha256', hmacSecret)
    .update(`tracking:${orderNumber}`, 'utf8')
    .digest('hex');
  return { rawToken, tokenHash: sha256Hex(rawToken) };
}

/**
 * Constant-time check of `Authorization: Bearer <secret>`; both sides are hashed
 * with SHA-256 so lengths always match for `timingSafeEqual`.
 */
export function verifyCronSecret(
  authorizationHeader: string | null | undefined,
  expectedSecret: string,
): boolean {
  if (!authorizationHeader || expectedSecret.length === 0) {
    return false;
  }
  const match = /^Bearer (.+)$/.exec(authorizationHeader.trim());
  if (!match) {
    return false;
  }
  const provided = createHash('sha256').update(match[1]!, 'utf8').digest();
  const expected = createHash('sha256').update(expectedSecret, 'utf8').digest();
  return timingSafeEqual(provided, expected);
}

export const TRACKING_PROOF_COOKIE_NAME = 'tracking_proof';
export const TRACKING_PROOF_MAX_AGE_MS = 15 * 60 * 1_000;
export const TRACKING_PROOF_FUTURE_SKEW_MS = 60 * 1_000;

export interface TrackingProofCookiePayload {
  orderId: string;
  issuedAt: number;
}

/** Signs a tracking proof cookie as `base64url(JSON).hmacHex` (scope: one `orderId`). */
export function signTrackingProofCookie(
  payload: TrackingProofCookiePayload,
  hmacSecret: string,
): string {
  const encodedPayload = Buffer.from(
    JSON.stringify({ orderId: payload.orderId, issuedAt: payload.issuedAt }),
    'utf8',
  ).toString('base64url');
  const signatureHex = createHmac('sha256', hmacSecret)
    .update(`tracking-proof:${encodedPayload}`, 'utf8')
    .digest('hex');
  return `${encodedPayload}.${signatureHex}`;
}

/**
 * Verifies a tracking proof cookie in constant time. Returns `null` when missing,
 * malformed, tampered, expired (15 min) or issued for another order.
 */
export function verifyTrackingProofCookie(
  rawCookieValue: string | null | undefined,
  hmacSecret: string,
  expectedOrderId: string,
  nowMs: number = Date.now(),
): TrackingProofCookiePayload | null {
  if (typeof rawCookieValue !== 'string' || rawCookieValue.length === 0) {
    return null;
  }
  const parts = rawCookieValue.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, providedHex] = parts;
  if (!encodedPayload || !providedHex || !/^[0-9a-f]{64}$/i.test(providedHex)) {
    return null;
  }
  const expectedHex = createHmac('sha256', hmacSecret)
    .update(`tracking-proof:${encodedPayload}`, 'utf8')
    .digest('hex');
  const providedBuf = Buffer.from(providedHex.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const candidate = parsed as Record<string, unknown>;
    if (
      typeof candidate.orderId !== 'string' ||
      candidate.orderId !== expectedOrderId ||
      typeof candidate.issuedAt !== 'number' ||
      !Number.isFinite(candidate.issuedAt) ||
      candidate.issuedAt > nowMs + TRACKING_PROOF_FUTURE_SKEW_MS ||
      nowMs - candidate.issuedAt > TRACKING_PROOF_MAX_AGE_MS
    ) {
      return null;
    }
    return { orderId: candidate.orderId, issuedAt: candidate.issuedAt };
  } catch {
    return null;
  }
}

/** Constant-time string equality (both sides hashed so lengths always match). */
export function safeEqualStrings(a: string, b: string): boolean {
  const left = createHash('sha256').update(a, 'utf8').digest();
  const right = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(left, right);
}
