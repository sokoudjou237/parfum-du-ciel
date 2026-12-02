const ALLOWED_MEDIA_EXTENSIONS_RE = /\.(?:jpe?g|png|webp|avif)$/i;
const SAFE_RELATIVE_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9/._-]*$/;
const SAFE_LOCAL_IMAGE_RE = /^\/images\/[a-zA-Z0-9/._-]+$/;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function parseBaseHttpUrl(rawBaseUrl: string | undefined): URL | null {
  if (!rawBaseUrl) {
    return null;
  }
  const trimmed = rawBaseUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Validates that a persisted media key is either:
 * - a safe local static image path under `/images/...` (without `..` or `.svg`), or
 * - a safe Cloudflare R2 object key (without `..`, scheme, leading `/`, or `.svg`).
 */
export function isValidMediaKey(key: string | null | undefined): key is string {
  if (!key || typeof key !== 'string') {
    return false;
  }

  const trimmed = key.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return false;
  }

  if (
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('?') ||
    trimmed.includes('#')
  ) {
    return false;
  }

  if (/\.svg$/i.test(trimmed) || !ALLOWED_MEDIA_EXTENSIONS_RE.test(trimmed)) {
    return false;
  }

  if (trimmed.startsWith('/images/')) {
    return SAFE_LOCAL_IMAGE_RE.test(trimmed) && !trimmed.includes('//');
  }

  if (trimmed.startsWith('/') || trimmed.includes(':')) {
    return false;
  }

  return SAFE_RELATIVE_KEY_RE.test(trimmed) && !trimmed.includes('//');
}

/**
 * Resolves a persisted media key (`r2_key_desktop`, `r2_key_mobile`, or `/images/...`)
 * into a safe renderable URL. Returns `null` if invalid or if an R2 key lacks `R2_PUBLIC_BASE_URL`.
 */
export function resolveMediaUrl(
  key: string | null | undefined,
  r2PublicBaseUrl: string | undefined = process.env.R2_PUBLIC_BASE_URL,
): string | null {
  if (!isValidMediaKey(key)) {
    return null;
  }

  const trimmed = key.trim();
  if (trimmed.startsWith('/images/')) {
    return trimmed;
  }

  const base = parseBaseHttpUrl(r2PublicBaseUrl);
  if (!base) {
    return null;
  }

  const normalizedBase = base.toString().replace(/\/+$/, '');
  return `${normalizedBase}/${trimmed}`;
}

/**
 * Returns true if the URL uses an external http: or https: scheme (case-insensitive).
 */
export function isExternalHttpHref(href: string): boolean {
  return /^https?:\/\//i.test(href.trim());
}

/**
 * Validates editorial/markdown links strictly to `http:`, `https:`, `mailto:`, or app-relative `/...` (excluding `//`).
 */
export function isSafeLinkHref(href: string | null | undefined): href is string {
  if (!href || typeof href !== 'string') {
    return false;
  }

  const trimmed = href.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return false;
  }

  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.startsWith('/\\');
  }

  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

/**
 * Checks that a key is a valid relative media key under `products/` or `editorial/` (never `/images/` or SVG).
 */
export function isAllowedR2KeyPrefix(key: string): boolean {
  if (!isValidMediaKey(key)) {
    return false;
  }
  return key.startsWith('products/') || key.startsWith('editorial/');
}
