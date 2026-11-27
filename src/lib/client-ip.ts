import { isIP } from 'node:net';

/**
 * Expands a valid IPv6 address (possibly containing ::) into 8 lowercase 4-hex-digit groups.
 */
function expandIpv6Groups(ipv6: string): string[] | null {
  const withoutZone = ipv6.split('%')[0]?.trim() ?? '';
  if (!withoutZone || isIP(withoutZone) !== 6) {
    return null;
  }

  const parts = withoutZone.split('::');
  if (parts.length > 2) {
    return null;
  }

  const leftRaw = parts[0] ? parts[0].split(':').filter(Boolean) : [];
  const rightRaw = parts.length === 2 && parts[1] ? parts[1].split(':').filter(Boolean) : [];

  // Handle embedded IPv4 in last group (e.g. ::ffff:192.0.2.1)
  const expandSide = (groups: string[]): string[] | null => {
    const out: string[] = [];
    for (const group of groups) {
      if (group.includes('.')) {
        if (isIP(group) !== 4) {
          return null;
        }
        const octets = group.split('.').map((octet) => Number.parseInt(octet, 10));
        if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
          return null;
        }
        const high = ((octets[0]! << 8) | octets[1]!).toString(16).padStart(4, '0');
        const low = ((octets[2]! << 8) | octets[3]!).toString(16).padStart(4, '0');
        out.push(high, low);
      } else {
        out.push(group.toLowerCase().padStart(4, '0'));
      }
    }
    return out;
  };

  const left = expandSide(leftRaw);
  const right = expandSide(rightRaw);
  if (!left || !right) {
    return null;
  }

  if (parts.length === 1) {
    return left.length === 8 ? left : null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }

  return [...left, ...Array<string>(missing).fill('0000'), ...right];
}

/**
 * Normalizes a raw IP address for rate-limiting:
 * - IPv4 -> exact IPv4 address
 * - IPv4-mapped IPv6 (::ffff:a.b.c.d) -> extracted IPv4 address
 * - IPv6 -> /64 prefix (`xxxx:xxxx:xxxx:xxxx::/64`)
 * - Missing/invalid -> `'unknown'`
 */
export function normalizeClientIpForRateLimit(rawIp: string | null | undefined): string {
  if (!rawIp) {
    return 'unknown';
  }

  const candidate = rawIp.trim().split('%')[0]?.trim() ?? '';
  if (!candidate) {
    return 'unknown';
  }

  const family = isIP(candidate);
  if (family === 4) {
    return candidate;
  }

  if (family === 6) {
    const mappedMatch = candidate.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
    if (mappedMatch && isIP(mappedMatch[1]!) === 4) {
      return mappedMatch[1]!;
    }

    const groups = expandIpv6Groups(candidate);
    if (!groups) {
      return 'unknown';
    }

    if (groups.slice(0, 5).every((group) => group === '0000') && groups[5] === 'ffff') {
      const high = Number.parseInt(groups[6]!, 16);
      const low = Number.parseInt(groups[7]!, 16);
      return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
    }

    return `${groups[0]}:${groups[1]}:${groups[2]}:${groups[3]}::/64`;
  }

  return 'unknown';
}

export interface HeaderReader {
  get(name: string): string | null;
}

/**
 * Extracts and normalizes the client IP exclusively from `x-real-ip` (never `X-Forwarded-For`).
 */
export function getClientIpFromHeaders(headers: HeaderReader | Record<string, string | string[] | undefined>): string {
  let rawRealIp: string | null | undefined;

  if (typeof (headers as HeaderReader).get === 'function') {
    rawRealIp = (headers as HeaderReader).get('x-real-ip');
  } else {
    const record = headers as Record<string, string | string[] | undefined>;
    const matchedKey = Object.keys(record).find((key) => key.toLowerCase() === 'x-real-ip');
    const value = matchedKey ? record[matchedKey] : undefined;
    rawRealIp = Array.isArray(value) ? value[0] : value;
  }

  return normalizeClientIpForRateLimit(rawRealIp);
}

export function buildRateLimitKey(scope: string, clientIpKey: string): string {
  return `${scope}:${clientIpKey}`;
}
