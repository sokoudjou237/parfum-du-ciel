import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSiteOrigin, parseSiteOrigin } from '@/lib/site-url';
import { readRuntimeEnv } from '@/lib/runtime-env';
import { resolveAuthSecret, resolveSiteOrigin } from '@/lib/auth';
import { isProductionRuntime, resolveCheckoutHmacSecret } from '@/modules/checkout-orders';

afterEach(() => vi.unstubAllEnvs());

function collect(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return collect(full);
    return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
  });
}

describe('site-url (lecture à l\'exécution)', () => {
  it('valide l\'origine http/https et normalise', () => {
    expect(parseSiteOrigin('https://1-2-3-4.sslip.io/boutique')).toBe('https://1-2-3-4.sslip.io');
    expect(parseSiteOrigin('ftp://exemple.fr')).toBeNull();
    expect(parseSiteOrigin('pas une url')).toBeNull();
    expect(parseSiteOrigin('')).toBeNull();
    expect(parseSiteOrigin(undefined)).toBeNull();
  });

  it('suit la valeur courante de la variable sans rebuild', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://a.exemple.fr');
    expect(getSiteOrigin()).toBe('https://a.exemple.fr');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://b.exemple.fr');
    expect(getSiteOrigin()).toBe('https://b.exemple.fr');
    expect(resolveSiteOrigin()).toBe('https://b.exemple.fr');
  });

  it('auth : repli localhost hors environnement strict, erreur claire en staging/production', () => {
    expect(resolveSiteOrigin({})).toBe('http://localhost:3000');
    expect(resolveSiteOrigin({ APP_ENV: 'development' })).toBe('http://localhost:3000');
    expect(() => resolveSiteOrigin({ APP_ENV: 'staging' })).toThrow(/NEXT_PUBLIC_SITE_URL/);
    expect(() => resolveSiteOrigin({ APP_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'nope' })).toThrow(
      /NEXT_PUBLIC_SITE_URL/,
    );
    expect(resolveSiteOrigin({ APP_ENV: 'staging', NEXT_PUBLIC_SITE_URL: 'https://x.sslip.io' })).toBe(
      'https://x.sslip.io',
    );
  });

  it('aucun fichier serveur sous src ne lit NEXT_PUBLIC_* par accès littéral', () => {
    const offenders = collect(path.resolve(__dirname, '../../src')).filter((file) => {
      const src = fs.readFileSync(file, 'utf8');
      if (/^\s*(['"])use client\1/m.test(src)) return false;
      return src.includes('process.env.NEXT_PUBLIC_');
    });
    expect(offenders).toEqual([]);
  });

  it('aucun fichier serveur ne lit process.env[...] directement (le compilateur figerait la valeur dans le build)', () => {
    // `process.env[CONSTANTE]` est remplacé à la compilation comme l'accès littéral : passer par readRuntimeEnv().
    const offenders = collect(path.resolve(__dirname, '../../src')).filter((file) => {
      const src = fs.readFileSync(file, 'utf8');
      if (/^\s*(['"])use client\1/m.test(src)) return false;
      return /process\.env\s*\[/.test(src);
    });
    expect(offenders).toEqual([]);
  });

  it('readRuntimeEnv lit la valeur du serveur à chaque appel', () => {
    expect(readRuntimeEnv('CLE_TEST', { CLE_TEST: 'a' })).toBe('a');
    expect(readRuntimeEnv('CLE_TEST', {})).toBeUndefined();
    vi.stubEnv('CLE_TEST_RUNTIME', 'premiere');
    expect(readRuntimeEnv('CLE_TEST_RUNTIME')).toBe('premiere');
    vi.stubEnv('CLE_TEST_RUNTIME', 'seconde');
    expect(readRuntimeEnv('CLE_TEST_RUNTIME')).toBe('seconde');
  });

  it('staging est strict comme production (casse et espaces ignorés)', () => {
    expect(isProductionRuntime({ APP_ENV: 'staging' })).toBe(true);
    expect(isProductionRuntime({ APP_ENV: ' Staging ' })).toBe(true);
    expect(isProductionRuntime({ APP_ENV: 'production' })).toBe(true);
    expect(isProductionRuntime({ APP_ENV: 'development' })).toBe(false);
    expect(isProductionRuntime({ APP_ENV: 'test' })).toBe(false);
    expect(() => resolveAuthSecret({ APP_ENV: 'staging' })).toThrow();
    expect(() => resolveCheckoutHmacSecret({ APP_ENV: 'staging' })).toThrow();
    expect(resolveAuthSecret({ APP_ENV: 'staging', BETTER_AUTH_SECRET: 'x'.repeat(40) })).toBe(
      'x'.repeat(40),
    );
  });
});
