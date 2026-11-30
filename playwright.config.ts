import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

if (fs.existsSync('.env') && !process.env.DATABASE_URL) {
  process.loadEnvFile('.env');
}

const parsedPort = Number.parseInt(process.env.PLAYWRIGHT_PORT ?? '', 10);
const port =
  Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
    ? parsedPort
    : 3100;
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'desktop-1280',
      use: { viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile-375',
      use: { viewport: { width: 375, height: 812 } },
    },
    {
      name: 'mobile-320',
      use: { viewport: { width: 320, height: 568 } },
    },
  ],
  webServer: {
    command: `PORT=${port} HOSTNAME=127.0.0.1 node .next/standalone/server.js`,
    url: `${baseURL}/api/health`,
    // The E2E host differs from NEXT_PUBLIC_SITE_URL: let Better Auth trust it.
    env: { BETTER_AUTH_TRUSTED_ORIGINS: baseURL },
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
