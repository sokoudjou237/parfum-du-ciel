import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE_NAMES = [
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
] as const;

export interface ProxyDecisionInput {
  pathname: string;
  hasSessionCookie: boolean;
  appEnv: string | undefined;
}

export interface ProxyDecision {
  redirectTo: string | null;
  robotsTag: string | null;
}

export function hasAdminSessionCookie(
  getCookie: (name: string) => { value?: string } | undefined,
): boolean {
  return SESSION_COOKIE_NAMES.some((cookieName) => {
    const value = getCookie(cookieName)?.value;
    return typeof value === 'string' && value.trim().length > 0;
  });
}

/**
 * Pure decision helper for Next.js 16 proxy (optimistic /admin UX guard + staging noindex).
 */
export function resolveProxyDecision(input: ProxyDecisionInput): ProxyDecision {
  const isAdminRoute =
    input.pathname === '/admin' || input.pathname.startsWith('/admin/');
  const isAdminLoginRoute =
    input.pathname === '/admin/connexion' ||
    input.pathname.startsWith('/admin/connexion/');

  const redirectTo =
    isAdminRoute && !isAdminLoginRoute && !input.hasSessionCookie
      ? '/admin/connexion'
      : null;

  const robotsTag =
    input.appEnv?.trim().toLowerCase() === 'staging' ? 'noindex, nofollow' : null;

  return { redirectTo, robotsTag };
}

function buildProxyResponse(request: NextRequest, decision: ProxyDecision): NextResponse {
  let response: NextResponse;

  if (decision.redirectTo) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = decision.redirectTo;
    redirectUrl.search = '';
    response = NextResponse.redirect(redirectUrl);
  } else {
    response = NextResponse.next();
  }

  if (decision.robotsTag) {
    response.headers.set('X-Robots-Tag', decision.robotsTag);
  }

  return response;
}

export function proxy(request: NextRequest): NextResponse {
  try {
    const decision = resolveProxyDecision({
      pathname: request.nextUrl.pathname,
      hasSessionCookie: hasAdminSessionCookie((name) => request.cookies.get(name)),
      appEnv: process.env.APP_ENV,
    });

    return buildProxyResponse(request, decision);
  } catch {
    // Safe fallback: block optimistic access to /admin/* and keep staging noindex
    try {
      const pathname = request.nextUrl?.pathname ?? '';
      const decision = resolveProxyDecision({
        pathname,
        hasSessionCookie: false,
        appEnv: process.env.APP_ENV,
      });
      return buildProxyResponse(request, decision);
    } catch {
      const response = NextResponse.next();
      if (process.env.APP_ENV?.trim().toLowerCase() === 'staging') {
        response.headers.set('X-Robots-Tag', 'noindex, nofollow');
      }
      return response;
    }
  }
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
};
