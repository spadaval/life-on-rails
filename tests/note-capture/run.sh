#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
pg_bin=/usr/lib/postgresql/18/bin
node_bin=${LOR_NOTE_NODE_BIN:?Set LOR_NOTE_NODE_BIN to the Node 22.20.0 bin directory}
test_path=$node_bin:/usr/lib/postgresql/18/bin:/usr/bin:/bin
fixture_root=$(mktemp -d /tmp/lor-note-fixture.XXXXXXXX)
cleanup() {
  if [[ -f "$fixture_root/data/postmaster.pid" ]]; then
    "$pg_bin/pg_ctl" -D "$fixture_root/data" -m immediate -w stop >/dev/null
  fi
  rm -rf -- "$fixture_root"
}
trap cleanup EXIT
mkdir -m 700 "$fixture_root/home" "$fixture_root/socket"
clean_env=(env -i "HOME=$fixture_root/home" "PATH=$test_path" LANG=C.UTF-8
  LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1
  "PGHOST=$fixture_root/socket" PGUSER=fictional_fixture PGDATABASE=postgres
  "LOR_NOTE_FIXTURE_ROOT=$fixture_root")
"${clean_env[@]}" "$pg_bin/initdb" -D "$fixture_root/data" -U fictional_fixture --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8 >/dev/null
"${clean_env[@]}" "$pg_bin/pg_ctl" -D "$fixture_root/data" -l "$fixture_root/postgres.log" -o "-k $fixture_root/socket -c listen_addresses='' -c unix_socket_permissions=0700" -w start >/dev/null
"${clean_env[@]}" "$pg_bin/createuser" --superuser -- "$(id -un)"
for name in source target backup; do
  "${clean_env[@]}" "$pg_bin/createdb" "fictional_note_${name}_test"
done
source_url="postgres:///fictional_note_source_test?host=$fixture_root/socket"
target_url="postgres:///fictional_note_target_test?host=$fixture_root/socket"
backup_url="postgres:///fictional_note_backup_test?host=$fixture_root/socket"
run() {
  "${clean_env[@]}" "DATABASE_URL=$backup_url" "LOR_TEST_DATABASE_URL=$backup_url" \
    "LOR_ARCHIVE_SOURCE_URL=$source_url" "LOR_ARCHIVE_TARGET_URL=$target_url" "LOR_ARCHIVE_BACKUP_URL=$backup_url" \
    node "$@"
}
case "${1:-all}" in
  typecheck) run node_modules/typescript/bin/tsc --noEmit ;;
  protocol) run node_modules/vitest/vitest.mjs run tests/note-protocol.test.ts tests/access.test.ts ;;
  server) run node_modules/vitest/vitest.mjs run --config vitest.note-capture.config.ts "${@:2}" ;;
  db) run node_modules/vitest/vitest.mjs run --config vitest.db.config.ts tests/db/device.test.ts tests/db/memory.test.ts ;;
  legacy) run node_modules/vitest/vitest.mjs run --config vitest.note-capture.config.ts
    run node_modules/vitest/vitest.mjs run --config vitest.remaining-wiki.config.ts tests/remaining-wiki/capture-recovery.trial.ts ;;
  all)
    run node_modules/typescript/bin/tsc --noEmit
    run node_modules/vitest/vitest.mjs run tests/note-protocol.test.ts tests/access.test.ts tests/page-write-error.test.ts
    run node_modules/vitest/vitest.mjs run --config vitest.note-capture.config.ts
    run node_modules/vitest/vitest.mjs run --config vitest.remaining-wiki.config.ts tests/remaining-wiki/capture-recovery.trial.ts
    run node_modules/vitest/vitest.mjs run --config vitest.db.config.ts tests/db/device.test.ts tests/db/memory.test.ts
    ;;
  *) echo 'Use: tests/note-capture/run.sh [all|typecheck|protocol|server|db|legacy]' >&2; exit 2 ;;
esac
