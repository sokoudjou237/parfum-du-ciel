import fs from 'node:fs';
import { defineConfig } from 'drizzle-kit';

if (fs.existsSync('.env') && !process.env.DATABASE_URL?.trim()) {
  process.loadEnvFile('.env');
}

export default defineConfig({
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_URL?.trim() ||
      'postgresql://postgres:postgres@127.0.0.1:5432/parfum_du_ciel',
  },
  verbose: true,
  strict: true,
});
