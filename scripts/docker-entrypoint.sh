#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  if [ -z "${DATABASE_URL:-}" ]; then
    echo "[boot] ERROR: DATABASE_URL is required when RUN_MIGRATIONS=true" >&2
    exit 1
  fi
  echo "[boot] Running Drizzle PostgreSQL migrations..."
  NODE_PATH=/opt/migrator/node_modules /opt/migrator/node_modules/.bin/drizzle-kit migrate --config=/app/drizzle.config.ts
  echo "[boot] Migrations applied."
fi

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[boot] Running idempotent store_settings seed..."
  NODE_PATH=/opt/migrator/node_modules /opt/migrator/node_modules/.bin/tsx /app/src/db/seed.ts
fi

exec "$@"
