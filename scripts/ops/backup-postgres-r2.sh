#!/usr/bin/env bash
set -euo pipefail

# Daily encrypted PostgreSQL 18.7 backup to Cloudflare R2 private bucket (30-day retention).
# Designed to run at 03:00 UTC on Coolify / Hetzner host or via container execution.

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${R2_PRIVATE_BUCKET:?R2_PRIVATE_BUCKET is required}"
: "${R2_ENDPOINT_URL:?R2_ENDPOINT_URL is required}"
: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY is required}"

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
BACKUP_PREFIX="${BACKUP_PREFIX:-backups/postgres}"
PG_IMAGE="${PG_IMAGE:-postgres:18.7-bookworm}"
PG_CONTAINER_NAME="${PG_CONTAINER_NAME:-}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
YEAR_MONTH="$(date -u +%Y/%m)"
WORK_DIR="$(mktemp -d)"
ARCHIVE_PATH="${WORK_DIR}/parfum-du-ciel-${TIMESTAMP}.sql.gz.enc"
R2_OBJECT_KEY="${BACKUP_PREFIX}/${YEAR_MONTH}/parfum-du-ciel-${TIMESTAMP}.sql.gz.enc"

cleanup() {
  rm -rf "${WORK_DIR}"
}
trap cleanup EXIT

run_pg_dump() {
  if [ -n "${PG_CONTAINER_NAME}" ]; then
    docker exec "${PG_CONTAINER_NAME}" \
      pg_dump --no-owner --no-acl --clean --if-exists "${DATABASE_URL}"
  elif command -v pg_dump >/dev/null 2>&1 && pg_dump --version | grep -qE ' 18\.'; then
    pg_dump --no-owner --no-acl --clean --if-exists "${DATABASE_URL}"
  else
    docker run --rm --network host "${PG_IMAGE}" \
      pg_dump --no-owner --no-acl --clean --if-exists "${DATABASE_URL}"
  fi
}

echo "[backup] Dumping PostgreSQL 18.7 and encrypting..."
run_pg_dump \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -salt -pass env:BACKUP_ENCRYPTION_KEY -out "${ARCHIVE_PATH}"

echo "[backup] Uploading encrypted archive to s3://${R2_PRIVATE_BUCKET}/${R2_OBJECT_KEY}..."
aws --endpoint-url "${R2_ENDPOINT_URL}" s3 cp \
  "${ARCHIVE_PATH}" \
  "s3://${R2_PRIVATE_BUCKET}/${R2_OBJECT_KEY}" \
  --only-show-errors

echo "[backup] Pruning backups older than ${RETENTION_DAYS} days..."
CUTOFF_ISO="$(date -u -d "${RETENTION_DAYS} days ago" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -v-"${RETENTION_DAYS}"d +%Y-%m-%dT%H:%M:%SZ)"
aws --endpoint-url "${R2_ENDPOINT_URL}" s3api list-objects-v2 \
  --bucket "${R2_PRIVATE_BUCKET}" \
  --prefix "${BACKUP_PREFIX}/" \
  --query "Contents[?LastModified<='${CUTOFF_ISO}'].Key" \
  --output text \
  | tr '\t' '\n' \
  | while IFS= read -r old_key; do
      if [ -n "${old_key}" ] && [ "${old_key}" != "None" ]; then
        aws --endpoint-url "${R2_ENDPOINT_URL}" s3 rm "s3://${R2_PRIVATE_BUCKET}/${old_key}" --only-show-errors
      fi
    done

echo "[backup] Done: ${R2_OBJECT_KEY}"
