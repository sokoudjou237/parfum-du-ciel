import type { NextConfig } from 'next';

type RemotePatterns = NonNullable<NonNullable<NextConfig['images']>['remotePatterns']>;

function parseR2Origin(rawUrl: string | undefined): URL | null {
  if (!rawUrl || rawUrl.trim().length === 0) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildRemotePatterns(rawUrl: string | undefined): RemotePatterns {
  const parsed = parseR2Origin(rawUrl);
  if (!parsed) {
    return [];
  }

  const protocol = parsed.protocol === 'http:' ? 'http' : 'https';
  return [
    {
      protocol,
      hostname: parsed.hostname,
      ...(parsed.port ? { port: parsed.port } : {}),
      pathname: '/**',
    },
  ];
}

export function buildContentSecurityPolicy(
  rawR2Url: string | undefined,
  nodeEnv = process.env.NODE_ENV,
  rawR2EndpointUrl = process.env.R2_ENDPOINT_URL,
): string {
  const r2Origin = parseR2Origin(rawR2Url)?.origin;
  const r2EndpointOrigin = parseR2Origin(rawR2EndpointUrl)?.origin;
  const isDev = nodeEnv === 'development';

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    'https://js.stripe.com',
  ].join(' ');

  const imgSrc = [
    "'self'",
    'data:',
    'blob:',
    ...(r2Origin ? [r2Origin] : []),
  ].join(' ');

  const connectSrc = Array.from(
    new Set([
      "'self'",
      'https://api.stripe.com',
      'https://hooks.stripe.com',
      ...(r2Origin ? [r2Origin] : []),
      ...(r2EndpointOrigin ? [r2EndpointOrigin] : []),
    ]),
  ).join(' ');

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc}`,
    "font-src 'self'",
    "frame-src 'self' https://js.stripe.com https://hooks.stripe.com",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');
}

const nextConfig: NextConfig = {
  output: 'standalone',
  serverExternalPackages: ['@react-pdf/renderer', '@react-pdf/pdfkit'],
  turbopack: {
    resolveAlias: {
      canvas: './src/lib/empty-module.ts',
    },
  },
  images: {
    remotePatterns: buildRemotePatterns(process.env.R2_PUBLIC_BASE_URL),
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Content-Security-Policy',
            value: buildContentSecurityPolicy(process.env.R2_PUBLIC_BASE_URL),
          },
        ],
      },
      {
        source: '/suivi/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
      {
        source: '/suivi/:token*',
        headers: [
          {
            key: 'Referrer-Policy',
            value: 'no-referrer',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex',
          },
        ],
      },
      {
        source: '/commande/reprise/:token*',
        headers: [
          {
            key: 'Referrer-Policy',
            value: 'no-referrer',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
