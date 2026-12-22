#!/usr/bin/env bash
# The database tests in parallel: each shard gets its own throwaway Postgres in /var/tmp, so
# they share nothing with each other, the test database or a running server.
#   scripts/test-db-fast.sh [shards, default 4]
set -uo pipefail
cd "$(dirname "$0")/.."
shards="${1:-4}"
pg_bin="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
root="$(mktemp -d /var/tmp/lor-test-db.XXXXXX)"
cleanup() {
  for d in "$root"/*/data; do [[ -f "$d/postmaster.pid" ]] && "$pg_bin/pg_ctl" -D "$d" -m immediate stop >/dev/null; done
  rm -rf -- "$root"
}
trap cleanup EXIT
run() {
  local dir="$root/$1"
  mkdir "$dir"
  "$pg_bin/initdb" -D "$dir/data" --auth-local=trust --auth-host=reject --locale=C.UTF-8 --encoding=UTF8 >/dev/null &&
  "$pg_bin/pg_ctl" -D "$dir/data" -l "$dir/log" -w start -o "-k $dir -c listen_addresses='' -c fsync=off -c shared_buffers=64MB" >/dev/null &&
  "$pg_bin/createdb" -h "$dir" life_on_rails_test &&
  LOR_TEST_DATABASE_URL="postgres:///life_on_rails_test?host=$dir" node_modules/.bin/vitest run --config vitest.db.config.ts --shard="$1/$shards" --reporter=dot
}
pids=()
for n in $(seq "$shards"); do run "$n" > "$root/out.$n" 2>&1 & pids+=($!); done
failed=0
for n in $(seq "$shards"); do
  wait "${pids[$((n - 1))]}" || failed=1
  echo "== shard $n/$shards"; cat "$root/out.$n"
done
exit "$failed"
