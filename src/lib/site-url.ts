/**
 * Runtime reader of the public site address.
 *
 * `NEXT_PUBLIC_*` identifiers are inlined at build time (server code included), which would freeze
 * the address into the CI image. The variable is therefore read through a dynamic key so that
 * changing it on the server needs no rebuild. Never reference the variable through a literal property access.
 */
const SITE_URL_KEY = 'NEXT_PUBLIC_SITE_URL';

/** Returns the validated origin (http/https only) or null when absent or invalid. */
export function parseSiteOrigin(raw: string | undefined | null): string | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function getSiteOrigin(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return parseSiteOrigin(env[SITE_URL_KEY]);
}
