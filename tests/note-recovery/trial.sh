#!/bin/bash
# One private cluster per invocation. No shell startup, operator file, host DB, phone backup or job.
set -euo pipefail
umask 077
ulimit -c 0
cd "$(dirname "$0")/../.."
[[ ${1:-} == self-test || ${1:-} == device ]] && [[ $# == 1 ]] || { echo 'Use trial.sh self-test or trial.sh device' >&2; exit 2; }
node_bin=${LOR_NOTE_NODE_BIN:?Set LOR_NOTE_NODE_BIN to the directory containing Node 22}
[[ "$node_bin" == /* && -x "$node_bin/node" ]]
old=26041532c368b731877f6e4008e81fc8bae6e324
root=$(mktemp -d /tmp/lor-note-recovery.XXXXXXXX)
cleanup() {
  if [[ -f $root/data/postmaster.pid ]]; then
    "${clean[@]}" pg_ctl -D "$root/data" -m fast -w stop >/dev/null || return 1
  fi
  rm -rf -- "$root"
}
clean=(env -i "PATH=$node_bin:/usr/lib/postgresql/18/bin:/usr/bin:/bin" HOME="$root/home" TMPDIR="$root/tmp"
  LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1 TSX_DISABLE_CACHE=1 LANG=C.UTF-8 TZ=UTC
  GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0
  PGHOST="$root/socket" PGPORT=5432 PGCONNECT_TIMEOUT=4)
trap cleanup EXIT
mkdir -m700 "$root"/{home,tmp,socket,prior}
# The old router runs with its own dependency resolution root, against the same fictional SQL.
git --no-replace-objects archive "$old" -- src scripts runner cli package.json tsconfig.json drizzle | tar -x -C "$root/prior"
for f in package.json pnpm-lock.yaml; do
  git --no-replace-objects show "$old:$f" | cmp - "$f"
done
ln -s "$PWD/node_modules" "$root/prior/node_modules"
"${clean[@]}" initdb -D "$root/data" -U fixture_admin --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8 >/dev/null
"${clean[@]}" pg_ctl -D "$root/data" -l "$root/postgres.log" -o "-k $root/socket -c listen_addresses='' -c unix_socket_permissions=0700 -c shared_buffers=32MB" -w start >/dev/null
user=$(id -un)
[[ $user != fixture_admin && $user != root ]]
"${clean[@]}" createuser -w -U fixture_admin --no-superuser --no-createdb --no-createrole -- "$user"
for name in source recovery backup; do
  "${clean[@]}" createdb -w -U fixture_admin -O "$user" "wiki_catalog_${name}_test"
done
url=postgres:///wiki_catalog_source_test?host=$root/socket
"${clean[@]}" DATABASE_URL="$url" LOR_TEST_DATABASE_URL="$url" LOR_TOPIC_SOURCE_URL="$url" \
  node --import tsx tests/note-recovery/trial.mjs "$1"
