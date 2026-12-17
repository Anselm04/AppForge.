#!/usr/bin/env bash
set -euo pipefail
umask 077
# Run only in a disposable environment with its own loopback network.
cd -- "$(dirname "${BASH_SOURCE[0]}")/.."
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy NODE_USE_ENV_PROXY
run=$(mktemp -d)
export PGHOST=127.0.0.1 PGPORT=38432 PGUSER=postgres
export PGPASSWORD=$(openssl rand -hex 24)
printf '%s\n' "$PGPASSWORD" >"$run/password"
pg_started=false
cleanup() {
  if "$pg_started"; then
    pg_ctl -D "$run/pg" -m fast -w stop >/dev/null
  fi
  rm -rf -- "$run"
}
trap cleanup EXIT
initdb --auth-host=scram-sha-256 --auth-local=trust --pwfile="$run/password" -U postgres -D "$run/pg" >/dev/null
pg_ctl -D "$run/pg" -l "$run/postgres.log" -o "-p $PGPORT -h $PGHOST -c unix_socket_directories=''" -w start >/dev/null
pg_started=true
export DATABASE_URL="postgresql://postgres:$PGPASSWORD@$PGHOST:$PGPORT/postgres"
export BACKUP_DIR="$run/backup files"
npm run db:migrate >"$run/migrate.log" 2>&1 || { tail -20 "$run/migrate.log"; exit 1; }
psql -X -v ON_ERROR_STOP=1 -c "create table recovery_sample (id integer primary key, value text not null); insert into recovery_sample values (1, 'synthetic data');"
bash scripts/backup-database.sh
bash scripts/backup-verify.sh
backup="$BACKUP_DIR/daily/latest.sql.gz"
cp "$backup" "$run/damaged.sql.gz"
cp "$backup.sha256" "$run/damaged.sql.gz.sha256"
printf 'damaged archive' >> "$run/damaged.sql.gz"
if bash scripts/backup-restore.sh "$run/damaged.sql.gz" </dev/null >"$run/damaged.log" 2>&1; then
  echo 'Damaged backup was accepted.' >&2
  exit 1
fi
grep -F 'Backup checksum verification failed' "$run/damaged.log"
test "$(psql -X -Atc "select count(*) from pg_database where datname='postgres_restore'")" = 0
printf 'yes\n' | bash scripts/backup-restore.sh "$backup"
test "$(psql -X -Atd postgres_restore -c 'select value from recovery_sample where id=1')" = 'synthetic data'
if printf 'yes\n' | bash scripts/backup-restore.sh "$backup"; then echo 'An existing restoration was overwritten'; exit 1; fi
test "$(psql -X -Atd postgres_restore -c 'select value from recovery_sample where id=1')" = 'synthetic data'
echo 'PASS backup, verification, restore, migration, data integrity and preservation on retry'
