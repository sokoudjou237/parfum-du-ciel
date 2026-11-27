import { describe, expect, it } from 'vitest';
import {
  buildRateLimitKey,
  getClientIpFromHeaders,
  normalizeClientIpForRateLimit,
} from '@/lib/client-ip';
import { isExternalHttpHref, isSafeLinkHref, isValidMediaKey, resolveMediaUrl } from '@/lib/media-url';

describe('client-ip extraction & IPv6 /64 normalization', () => {
  it('reads x-real-ip exclusively and ignores X-Forwarded-For', () => {
    const headers = new Headers({
      'x-forwarded-for': '198.51.100.1, 10.0.0.1',
      'x-real-ip': '203.0.113.42',
    });

    expect(getClientIpFromHeaders(headers)).toBe('203.0.113.42');

    const onlyForwarded = new Headers({
      'x-forwarded-for': '198.51.100.99',
    });
    expect(getClientIpFromHeaders(onlyForwarded)).toBe('unknown');
  });

  it('normalizes IPv6 addresses to their /64 prefix', () => {
    const ipA = normalizeClientIpForRateLimit('2001:db8:85a3:42:1111:2222:3333:4444');
    const ipB = normalizeClientIpForRateLimit('2001:db8:85a3:42::1');
    const ipC = normalizeClientIpForRateLimit('2001:0DB8:85A3:0043::1');

    expect(ipA).toBe('2001:0db8:85a3:0042::/64');
    expect(ipB).toBe('2001:0db8:85a3:0042::/64');
    expect(ipC).toBe('2001:0db8:85a3:0043::/64');
    expect(buildRateLimitKey('contact', ipA)).toBe('contact:2001:0db8:85a3:0042::/64');
  });

  it('extracts IPv4 from canonical and non-canonical ::ffff: mapped IPv6 and strips zone ids', () => {
    expect(normalizeClientIpForRateLimit('::ffff:192.0.2.15')).toBe('192.0.2.15');
    expect(normalizeClientIpForRateLimit('0:0:0:0:0:ffff:192.0.2.15')).toBe('192.0.2.15');
    expect(normalizeClientIpForRateLimit('::ffff:c000:020f')).toBe('192.0.2.15');
    expect(normalizeClientIpForRateLimit('fe80::1%en0')).toBe('fe80:0000:0000:0000::/64');
    expect(normalizeClientIpForRateLimit('not-an-ip')).toBe('unknown');
  });
});

describe('media-url & safe link guards', () => {
  it('allows safe /images/* and R2 keys while blocking .. and .svg', () => {
    expect(isValidMediaKey('/images/logo.jpeg')).toBe(true);
    expect(isValidMediaKey('editorial/hero-2027.webp')).toBe(true);

    expect(isValidMediaKey('/images/../secret.jpeg')).toBe(false);
    expect(isValidMediaKey('editorial/../secret.png')).toBe(false);
    expect(isValidMediaKey('/images/icon.svg')).toBe(false);
    expect(isValidMediaKey('editorial/banner.svg')).toBe(false);
    expect(isValidMediaKey('https://evil.com/img.png')).toBe(false);
    expect(isValidMediaKey('javascript:alert(1)')).toBe(false);

    expect(resolveMediaUrl('/images/logo.jpeg', '')).toBe('/images/logo.jpeg');
    expect(resolveMediaUrl('editorial/hero.webp', '')).toBeNull();
    expect(resolveMediaUrl('editorial/hero.webp', 'https://cdn.parfumduciel.fr/')).toBe(
      'https://cdn.parfumduciel.fr/editorial/hero.webp',
    );
  });

  it('restricts links to http:, https:, mailto:, and single-slash relative paths', () => {
    expect(isSafeLinkHref('/collections/toutes')).toBe(true);
    expect(isSafeLinkHref('/contact?objet=rgpd')).toBe(true);
    expect(isSafeLinkHref('https://parfumduciel.fr/faq')).toBe(true);
    expect(isSafeLinkHref('http://localhost:3000')).toBe(true);
    expect(isSafeLinkHref('mailto:contact@parfumduciel.fr')).toBe(true);

    expect(isSafeLinkHref('//evil.com')).toBe(false);
    expect(isSafeLinkHref('javascript:alert(1)')).toBe(false);
    expect(isSafeLinkHref('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeLinkHref('vbscript:msgbox(1)')).toBe(false);

    expect(isExternalHttpHref('HTTPS://parfumduciel.fr')).toBe(true);
    expect(isExternalHttpHref('HTTP://localhost:3000')).toBe(true);
    expect(isExternalHttpHref('/contact')).toBe(false);
    expect(isExternalHttpHref('mailto:contact@parfumduciel.fr')).toBe(false);
  });
});
