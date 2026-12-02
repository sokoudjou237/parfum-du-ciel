import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    clearMocks: true,
    // Les suites PostgreSQL ouvrent jusqu'à 18 connexions chacune (pool applicatif + pool de test) :
    // limiter les workers évite de saturer max_connections (100) et des échecs de connexion aléatoires.
    maxWorkers: 4,
    // Les tests d'intégration (PostgreSQL, hachage des mots de passe) sont plus lents sur la CI.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
