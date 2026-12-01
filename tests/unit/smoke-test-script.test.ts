import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(__dirname, '../../scripts/ops/smoke-test.sh');
const SECRET = 'secret-de-test-123';

interface Opts {
  webhookStatus?: number;
  cronNoSecretStatus?: number;
  noindex?: boolean;
  csp?: boolean;
  basicAuth?: string;
}

let server: http.Server | null = null;

async function start(opts: Opts = {}): Promise<string> {
  const o = { webhookStatus: 400, cronNoSecretStatus: 401, noindex: true, csp: true, ...opts };
  server = http.createServer((req, res) => {
    const headers: Record<string, string> = { 'X-Content-Type-Options': 'nosniff' };
    if (o.csp) headers['Content-Security-Policy'] = "default-src 'self'";
    if (o.noindex) headers['X-Robots-Tag'] = 'noindex, nofollow';
    const url = req.url ?? '';
    let status = 200;
    if (o.basicAuth && req.headers.authorization !== `Basic ${Buffer.from(o.basicAuth).toString('base64')}`) {
      if (!(url === '/api/webhooks/stripe' || url.startsWith('/api/internal'))) {
        res.writeHead(401, headers);
        res.end('no');
        return;
      }
    }
    if (url === '/api/webhooks/stripe') status = o.webhookStatus;
    else if (url === '/api/internal/cron/expire-reservations') {
      status = req.headers.authorization === `Bearer ${SECRET}` ? 200 : o.cronNoSecretStatus;
    }
    res.writeHead(status, headers);
    res.end('ok');
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function run(args: string[]): Promise<{ code: number; out: string }> {
  // Async spawn: the fake server lives in this process and must keep serving.
  return new Promise((resolve) => {
    const child = spawn('bash', [SCRIPT, ...args], {
      env: { ...process.env, CRON_SECRET: '', APP_ENV: '' },
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (out += d.toString()));
    child.on('error', () => resolve({ code: -1, out }));
    child.on('close', (code: number | null) => resolve({ code: code ?? -1, out }));
  });
}

afterEach(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((r) => server!.close(r));
  }
  server = null;
});

describe('scripts/ops/smoke-test.sh', () => {
  it('syntaxe valide', () => {
    expect(spawnSync('bash', ['-n', SCRIPT]).status).toBe(0);
  });

  it('déploiement sain : tout OK, sortie 0, secret jamais affiché', async () => {
    const base = await start();
    const { code, out } = await run([base, '--staging', '--cron-secret', SECRET]);
    expect(code).toBe(0);
    expect(out).not.toContain('ÉCHEC');
    expect(out).toContain('Cron avec secret');
    expect(out).not.toContain(SECRET);
  });

  it('webhook en 500 : ÉCHEC explicite, sortie 1', async () => {
    const base = await start({ webhookStatus: 500 });
    const { code, out } = await run([base]);
    expect(code).toBe(1);
    expect(out).toMatch(/ÉCHEC\s+Webhook Stripe/);
    expect(out).toContain('STRIPE_WEBHOOK_SECRET');
  });

  it('cron sans secret en 200 : ÉCHEC, sortie 1', async () => {
    const base = await start({ cronNoSecretStatus: 200 });
    const { code, out } = await run([base]);
    expect(code).toBe(1);
    expect(out).toMatch(/ÉCHEC\s+Cron sans secret/);
  });

  it('en-tête CSP absent : ÉCHEC', async () => {
    const base = await start({ csp: false });
    const { code, out } = await run([base]);
    expect(code).toBe(1);
    expect(out).toContain('Content-Security-Policy absent');
  });

  it('noindex exigé en staging seulement', async () => {
    const base = await start({ noindex: false });
    expect((await run([base])).code).toBe(0);
    const staging = await run([base, '--staging']);
    expect(staging.code).toBe(1);
    expect(staging.out).toContain('noindex absent');
  });

  it('mauvais secret de cron : ÉCHEC', async () => {
    const base = await start();
    const { code } = await run([base, '--cron-secret', 'faux']);
    expect(code).toBe(1);
  });

  it('absence de réponse : un seul 000 et un indice de connexion/TLS', async () => {
    const { code, out } = await run(['http://127.0.0.1:1']);
    expect(code).toBe(1);
    expect(out).toContain('reçu 000 ');
    expect(out).not.toContain('000000');
    expect(out).toContain('certificat TLS');
  });

  it('APP_ENV de l\'appelant ne déclenche pas la vérification noindex', async () => {
    const base = await start({ noindex: false });
    const out = await new Promise<number>((resolve) => {
      const child = spawn('bash', [SCRIPT, base], { env: { ...process.env, CRON_SECRET: '', APP_ENV: 'staging' } });
      child.on('error', () => resolve(-1));
      child.on('close', (c: number | null) => resolve(c ?? -1));
    });
    expect(out).toBe(0);
  });

  it('--user transmet les identifiants sans les afficher', async () => {
    const base = await start({ basicAuth: 'moi:mdp-secret' });
    const without = await run([base]);
    expect(without.code).toBe(1);
    const withUser = await run([base, '--user', 'moi:mdp-secret', '--staging']);
    expect(withUser.code).toBe(0);
    expect(withUser.out).not.toContain('mdp-secret');
  });
});
