#!/bin/bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DATABASE_URL="${DATABASE_URL:-}"

if [ -z "$DATABASE_URL" ]; then
  echo "DATABASE_URL is required; refusing to guess or use a fallback database." >&2
  exit 1
fi

for cmd in node psql; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "$cmd is required for database backup verification." >&2
    exit 1
  fi
done

LATEST_BACKUP=""
while IFS= read -r -d '' candidate; do
  if [ -z "$LATEST_BACKUP" ] || [ "$candidate" -nt "$LATEST_BACKUP" ]; then
    LATEST_BACKUP="$candidate"
  fi
done < <(find "$BACKUP_DIR/daily" -maxdepth 1 -type f \
  \( -name '*.sql' -o -name '*.sql.gz' -o -name '*.sql.bz2' \) -print0)
if [ -z "$LATEST_BACKUP" ]; then
  echo "No database backups found." >&2
  exit 1
fi

CHECKSUM_FILE="${LATEST_BACKUP}.sha256"
if [ ! -r "$CHECKSUM_FILE" ]; then
  echo "Backup checksum missing: $CHECKSUM_FILE" >&2
  exit 1
fi

source "$(dirname "${BASH_SOURCE[0]}")/backup-checksum.sh"
verify_backup_checksum "$LATEST_BACKUP"

BACKUP_SIZE=$(stat -c%s "$LATEST_BACKUP" 2>/dev/null || stat -f%z "$LATEST_BACKUP")
if [ "$BACKUP_SIZE" -lt 100 ]; then
  echo "Backup file is too small to be credible: $BACKUP_SIZE bytes" >&2
  exit 1
fi

RESTORE_FILE="$LATEST_BACKUP"
TEMP_FILE=""

TEST_DB="appforge_verify_$(date +%s)_$$"
TEST_DATABASE_URL=$(DATABASE_URL="$DATABASE_URL" TARGET_DB="$TEST_DB" node -e '
  const url = new URL(process.env.DATABASE_URL);
  if (url.searchParams.has("dbname")) process.exit(1);
  url.pathname = "/" + process.env.TARGET_DB;
  process.stdout.write(url.toString());
')

created=false
cleanup() {
  if "$created"; then
    psql -X "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE \"$TEST_DB\";" >/dev/null ||
      echo "Failed to remove verification database: $TEST_DB" >&2
  fi
  if [ -n "$TEMP_FILE" ]; then
    rm -f "$TEMP_FILE"
  fi
}
trap cleanup EXIT

case "$LATEST_BACKUP" in
  *.gz)
    TEMP_FILE=$(mktemp /tmp/appforge-db-verify.XXXXXX.sql)
    gunzip -c "$LATEST_BACKUP" > "$TEMP_FILE"
    RESTORE_FILE="$TEMP_FILE"
    ;;
  *.bz2)
    TEMP_FILE=$(mktemp /tmp/appforge-db-verify.XXXXXX.sql)
    bunzip2 -c "$LATEST_BACKUP" > "$TEMP_FILE"
    RESTORE_FILE="$TEMP_FILE"
    ;;
esac

echo "[$(date)] Restoring verified backup into disposable database $TEST_DB"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$TEST_DB\";" >/dev/null
created=true
psql -X "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "$RESTORE_FILE" >/dev/null

TABLE_COUNT=$(psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';" | tr -d '[:space:]')
if ! [[ "$TABLE_COUNT" =~ ^[0-9]+$ ]] || [ "$TABLE_COUNT" -lt 1 ]; then
  echo "Restored backup contains no public tables." >&2
  exit 1
fi

if [ -f package.json ] && grep -q '"db:migrate"' package.json; then
  echo "[$(date)] Applying authoritative migration chain to restored backup"
  DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate >/dev/null
fi

MIGRATION_LEDGER=$(psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "SELECT to_regclass('public.appforge_schema_migrations') IS NOT NULL;" | tr -d '[:space:]')
if [ "$MIGRATION_LEDGER" != "t" ]; then
  echo "Restored database did not produce the AppForge migration ledger." >&2
  exit 1
fi

echo "[$(date)] Database backup verification passed: $TABLE_COUNT public tables restored and migrations verified."
