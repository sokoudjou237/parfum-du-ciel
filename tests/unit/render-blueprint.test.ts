import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const blueprint = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');

describe('render.yaml (démonstration gratuite)', () => {
  it('déploie l\'image de la CI en plan gratuit, région Francfort, avec sonde de santé', () => {
    expect(blueprint).toContain('runtime: image');
    expect(blueprint).toContain('ghcr.io/sokoudjou237/parfum-du-ciel');
    expect(blueprint).toMatch(/plan: free/);
    expect(blueprint).toContain('region: frankfurt');
    expect(blueprint).toContain('healthCheckPath: /api/health');
  });

  it("n'exige aucun identifiant de registre par défaut (image publique), sinon le Blueprint est refusé", () => {
    const active = blueprint
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');
    expect(active).not.toMatch(/creds:|fromRegistryCreds/);
  });

  it('crée une base PostgreSQL 18 et la relie par DATABASE_URL', () => {
    expect(blueprint).toMatch(/postgresMajorVersion: "18"/);
    expect(blueprint).toMatch(/key: DATABASE_URL\s+fromDatabase:/);
    expect(blueprint).toContain('property: connectionString');
  });

  it('génère les secrets automatiquement et ne contient aucune valeur secrète', () => {
    for (const key of ['BETTER_AUTH_SECRET', 'CHECKOUT_HMAC_SECRET', 'CRON_SECRET']) {
      expect(blueprint).toMatch(new RegExp(`key: ${key}\\s+generateValue: true`));
    }
    for (const key of [
      'NEXT_PUBLIC_SITE_URL',
      'STRIPE_SECRET_KEY',
      'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
      'STRIPE_WEBHOOK_SECRET',
    ]) {
      expect(blueprint).toMatch(new RegExp(`key: ${key}\\s+sync: false`));
    }
    expect(blueprint).not.toMatch(/sk_(test|live)_|pk_(test|live)_|whsec_[A-Za-z0-9]/);
  });

  it('fonctionne en staging strict, sur le port attendu par Render', () => {
    expect(blueprint).toMatch(/key: APP_ENV\s+value: staging/);
    expect(blueprint).toMatch(/key: PORT\s+value: "10000"/);
    expect(blueprint).toMatch(/key: RUN_MIGRATIONS\s+value: "true"/);
  });

  it('renvoie vers le guide de démonstration', () => {
    expect(blueprint).toContain('docs/deploiement-render-demo.md');
    expect(fs.existsSync(path.join(ROOT, 'docs/deploiement-render-demo.md'))).toBe(true);
  });
});
