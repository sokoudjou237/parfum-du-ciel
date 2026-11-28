import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('AD-10 Docker, Coolify v4.7 & CI/GHCR infrastructure envelope', () => {
  it('configures Dockerfile on Node 26.13.1 standalone with pre-boot drizzle-kit migrate', () => {
    const dockerfile = readRepoFile('Dockerfile');
    const entrypoint = readRepoFile('scripts/docker-entrypoint.sh');

    expect(dockerfile).toContain('FROM node:26.13.1-bookworm-slim');
    expect(dockerfile).toContain('libatomic1');
    expect(dockerfile).toContain('NODE_OPTIONS="--max-old-space-size=2048"');
    expect(dockerfile).toContain('/app/.next/standalone');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('/api/health');
    expect(dockerfile).toContain('ENTRYPOINT ["./scripts/docker-entrypoint.sh"]');

    expect(entrypoint).toContain('drizzle-kit migrate --config=/app/drizzle.config.ts');
    expect(entrypoint).toContain('exec "$@"');
  });

  it('configures compose.yaml with PostgreSQL 18.7 mounted on /var/lib/postgresql and memory bounds', () => {
    const compose = readRepoFile('compose.yaml');

    expect(compose).toContain('image: postgres:18.7-bookworm');
    expect(compose).toContain('- pgdata:/var/lib/postgresql');
    expect(compose).not.toContain('/var/lib/postgresql/data');
    expect(compose).toContain('shared_buffers=128MB');
    expect(compose).toContain('mem_limit: 512m');
    expect(compose).toContain('mem_limit: 1536m');
  });

  it('configures CI GHCR workflow and Hetzner CX23 swap/R2 backup ops scripts', () => {
    const workflow = readRepoFile('.github/workflows/ci-build-ghcr.yml');
    const swapScript = readRepoFile('scripts/ops/setup-vps-swap.sh');
    const backupScript = readRepoFile('scripts/ops/backup-postgres-r2.sh');

    expect(workflow).toContain('postgres:18.7-bookworm');
    expect(workflow).toContain('pnpm db:migrate && pnpm db:seed');
    expect(workflow).toContain('ghcr.io');
    expect(workflow).toContain('docker/build-push-action@v6');

    expect(swapScript).toContain('SWAP_SIZE="${SWAP_SIZE:-4G}"');
    expect(swapScript).toContain('vm.swappiness=10');

    expect(backupScript).toContain('postgres:18.7-bookworm');
    expect(backupScript).toContain('openssl enc -aes-256-cbc -pbkdf2');
    expect(backupScript).toContain('BACKUP_RETENTION_DAYS:-30');
  });

  it('keeps src/db/seed.ts self-contained for Docker runner (only relative ./, node:*, drizzle-orm, postgres)', () => {
    const seedSource = readRepoFile('src/db/seed.ts');
    const editorialDefaultsSource = readRepoFile('src/db/editorial-defaults.ts');
    const catalogDefaultsSource = readRepoFile('src/db/catalog-defaults.ts');
    const promotionDefaultsSource = readRepoFile('src/db/promotion-defaults.ts');
    const shippingDefaultsSource = readRepoFile('src/db/shipping-defaults.ts');
    const importRegex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

    for (const match of seedSource.matchAll(importRegex)) {
      const specifier = match[1]!;
      const allowed =
        specifier.startsWith('./') ||
        specifier.startsWith('node:') ||
        specifier === 'postgres' ||
        specifier === 'drizzle-orm' ||
        specifier.startsWith('drizzle-orm/');
      expect(allowed, `src/db/seed.ts uses disallowed Docker import: ${specifier}`).toBe(true);
    }

    expect(Array.from(editorialDefaultsSource.matchAll(importRegex))).toHaveLength(0);
    expect(Array.from(catalogDefaultsSource.matchAll(importRegex))).toHaveLength(0);
    expect(Array.from(promotionDefaultsSource.matchAll(importRegex))).toHaveLength(0);
    expect(Array.from(shippingDefaultsSource.matchAll(importRegex))).toHaveLength(0);
  });
});
