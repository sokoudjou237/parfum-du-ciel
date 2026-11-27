import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { proxy, resolveProxyDecision } from '@/proxy';

describe('src/proxy.ts admin guard and staging noindex', () => {
  const originalAppEnv = process.env.APP_ENV;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalAppEnv === undefined) {
      delete process.env.APP_ENV;
    } else {
      process.env.APP_ENV = originalAppEnv;
    }
  });

  it('redirects unauthenticated /admin and /admin/* requests to /admin/connexion', () => {
    expect(
      resolveProxyDecision({
        pathname: '/admin',
        hasSessionCookie: false,
        appEnv: 'production',
      }),
    ).toEqual({
      redirectTo: '/admin/connexion',
      robotsTag: null,
    });

    expect(
      resolveProxyDecision({
        pathname: '/admin/produits',
        hasSessionCookie: false,
        appEnv: 'production',
      }),
    ).toEqual({
      redirectTo: '/admin/connexion',
      robotsTag: null,
    });
  });

  it('allows /admin/connexion without redirect loop and allows /admin when session cookie exists', () => {
    expect(
      resolveProxyDecision({
        pathname: '/admin/connexion',
        hasSessionCookie: false,
        appEnv: 'production',
      }),
    ).toEqual({
      redirectTo: null,
      robotsTag: null,
    });

    expect(
      resolveProxyDecision({
        pathname: '/admin/produits',
        hasSessionCookie: true,
        appEnv: 'production',
      }),
    ).toEqual({
      redirectTo: null,
      robotsTag: null,
    });
  });

  it('adds X-Robots-Tag: noindex, nofollow when APP_ENV=staging', () => {
    process.env.APP_ENV = 'staging';

    const storefrontRequest = new NextRequest('https://staging.parfumduciel.fr/');
    const storefrontResponse = proxy(storefrontRequest);
    expect(storefrontResponse.status).toBe(200);
    expect(storefrontResponse.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');

    const adminRequest = new NextRequest('https://staging.parfumduciel.fr/admin?tab=orders');
    const adminResponse = proxy(adminRequest);
    expect(adminResponse.status).toBe(307);
    expect(adminResponse.headers.get('location')).toBe(
      'https://staging.parfumduciel.fr/admin/connexion',
    );
    expect(adminResponse.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  it('passes through /admin for standard or __Secure- session cookies and rejects whitespace cookies', () => {
    process.env.APP_ENV = 'production';

    const standardReq = new NextRequest('https://parfumduciel.fr/admin', {
      headers: { cookie: 'better-auth.session_token=session-xyz' },
    });
    expect(proxy(standardReq).status).toBe(200);

    const secureReq = new NextRequest('https://parfumduciel.fr/admin/commandes', {
      headers: { cookie: '__Secure-better-auth.session_token=session-sec' },
    });
    expect(proxy(secureReq).status).toBe(200);

    const whitespaceReq = new NextRequest('https://parfumduciel.fr/admin/produits', {
      headers: { cookie: 'better-auth.session_token=   ' },
    });
    const whitespaceResp = proxy(whitespaceReq);
    expect(whitespaceResp.status).toBe(307);
    expect(whitespaceResp.headers.get('location')).toBe(
      'https://parfumduciel.fr/admin/connexion',
    );
  });

  it('falls back safely to redirecting /admin and setting staging X-Robots-Tag when cookie access throws', () => {
    process.env.APP_ENV = 'staging';

    const request = new NextRequest('https://staging.parfumduciel.fr/admin/produits');
    vi.spyOn(request.cookies, 'get').mockImplementation(() => {
      throw new Error('cookie parse failure');
    });

    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'https://staging.parfumduciel.fr/admin/connexion',
    );
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  it('falls back safely even when request.nextUrl getter throws', () => {
    process.env.APP_ENV = 'staging';

    const brokenRequest = {
      get nextUrl() {
        throw new Error('nextUrl error');
      },
    } as unknown as NextRequest;

    const response = proxy(brokenRequest);
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });
});
