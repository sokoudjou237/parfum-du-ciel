import { describe, expect, it } from 'vitest';
import nextConfig, { buildContentSecurityPolicy, buildRemotePatterns } from '../../next.config';

describe('next.config.ts security & R2 configuration', () => {
  it('builds remotePatterns safely when R2_PUBLIC_BASE_URL is configured or omitted', () => {
    expect(buildRemotePatterns(undefined)).toEqual([]);
    expect(buildRemotePatterns('')).toEqual([]);
    expect(buildRemotePatterns('not-a-url')).toEqual([]);

    expect(buildRemotePatterns('https://media.parfumduciel.fr')).toEqual([
      {
        protocol: 'https',
        hostname: 'media.parfumduciel.fr',
        pathname: '/**',
      },
    ]);
  });

  it('emits strict CSP with self-hosted fonts, Stripe SAQ A, and R2 origin', () => {
    const csp = buildContentSecurityPolicy(
      'https://cdn.parfumduciel.fr',
      'production',
      'https://acc.r2.cloudflarestorage.com',
    );

    expect(csp).toContain("font-src 'self'");
    expect(csp).toContain('https://js.stripe.com');
    expect(csp).toContain('https://hooks.stripe.com');
    expect(csp).toContain('https://api.stripe.com');
    expect(csp).toContain('https://cdn.parfumduciel.fr');
    expect(csp).toContain('connect-src');
    expect(csp).toContain('https://acc.r2.cloudflarestorage.com');
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
    const imgSrcPart = csp.split(';').find((part) => part.trim().startsWith('img-src')) ?? '';
    expect(imgSrcPart).toContain('https://cdn.parfumduciel.fr');
    expect(imgSrcPart).not.toContain('https://acc.r2.cloudflarestorage.com');
  });

  it('forces no-referrer on /commande/reprise/:token* after the global rule', async () => {
    const rules = await nextConfig.headers!();
    const globalIdx = rules.findIndex((r) => r.source === '/(.*)');
    const reprise = rules.findIndex((r) => r.source === '/commande/reprise/:token*');
    expect(reprise).toBeGreaterThan(globalIdx);
    expect(rules[reprise]!.headers).toContainEqual({
      key: 'Referrer-Policy',
      value: 'no-referrer',
    });
  });

  it('forces no-referrer and noindex on /suivi/:token* after the global rule', async () => {
    const rules = await nextConfig.headers!();
    const globalIdx = rules.findIndex((r) => r.source === '/(.*)');
    const suivi = rules.findIndex((r) => r.source === '/suivi/:token*');
    expect(suivi).toBeGreaterThan(globalIdx);
    expect(rules[suivi]!.headers).toContainEqual({ key: 'Referrer-Policy', value: 'no-referrer' });
    expect(rules[suivi]!.headers).toContainEqual({ key: 'X-Robots-Tag', value: 'noindex' });
    const cache = rules.find((r) => r.source === '/suivi/:path*');
    expect(rules.indexOf(cache!)).toBeGreaterThan(globalIdx);
    expect(cache!.headers).toContainEqual({ key: 'Cache-Control', value: 'no-store' });
  });
});
