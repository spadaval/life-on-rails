#!/usr/bin/env bash
# Run the shipped app and offline recoveries with a new PG cluster and a fictional vault.
set -euo pipefail
umask 077
ulimit -c 0
(( $# == 0 && EUID != 0 )) || { echo 'Run without arguments as an ordinary user.' >&2; exit 2; }
[[ -f dist/server/server.js && -f src/db/migrate.ts && -d node_modules/tsx && -d node_modules/playwright-core ]]
[[ -x /usr/bin/google-chrome && -d /opt/google/chrome ]]
node="$(realpath "$(command -v node)")"
pg_bin="$(dirname "$(realpath "$(command -v initdb)")")"
[[ $pg_bin == /usr/* ]] || { echo 'Select the system PostgreSQL bin directory.' >&2; exit 2; }

# Mount just the application inputs. No host home, .git, process list, network
# or existing database socket is needed by the service or browser.
inputs=(dist drizzle scripts src runner cli tests/installed-release node_modules package.json tsconfig.json)
mounts=()
for input in "${inputs[@]}"; do
  mounts+=(--ro-bind "$(realpath -e "$input")" "/app/$input")
done
root="$(mktemp -d "${TMPDIR:-/tmp}/lor-two-histories.XXXXXXXX")"
echo "Isolated test directory $root"
mkdir -m 700 "$root"/{socket,evidence,home,temp}
"$node" tests/installed-release/input-record.mjs "$root/evidence/inputs.json"
exec bwrap --die-with-parent --new-session --unshare-net --unshare-ipc --unshare-pid \
  --ro-bind /usr /usr --ro-bind /etc /etc --ro-bind /opt/google/chrome /opt/google/chrome \
  --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
  --proc /proc --dev /dev --tmpfs /tmp --bind "$root" "$root" \
  --ro-bind "$node" /runtime/node "${mounts[@]}" --chdir /app -- \
  /usr/bin/env -i PATH="/runtime:$pg_bin:/usr/bin:/bin" HOME="$root/home" TMPDIR="$root/temp" \
  PGHOST="$root/socket" PGPORT=5432 LANG=C.UTF-8 TSX_DISABLE_CACHE=1 \
  GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 \
  LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1 LOR_ENV_FILE=/dev/null LOR_BIND=127.0.0.1 LOR_PORT=3987 LOR_SERVE_PORT=3988 \
  LOR_THREAD=fictional-release \
  DATABASE_URL="postgres:///wiki_release_source_test?host=$root/socket" \
  LOR_TEST_DATABASE_URL="postgres:///wiki_release_source_test?host=$root/socket" \
  bash --noprofile --norc -es -- "$root" <<'FIXTURE'
set -euo pipefail
root=$1
export LOR_AGENT_TOKEN="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')"
[[ $root == /* && ${root##*/} =~ ^lor-two-histories\.[a-zA-Z0-9]{8}$ ]]
[[ $(realpath "$root") == "$root" && $(stat -c %a "$root") == 700 ]]
[[ $(id -u) -ne 0 && $(id -un) != fixture_admin ]]
# Catch broken module bindings before allocating the ten fixture databases.
node tests/installed-release/check.mjs
initdb -D "$root/data" -U fixture_admin --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8 >"$root/init.log"
pg_ctl -D "$root/data" -o "-k $PGHOST -h '' -p 5432 -c shared_buffers=32MB -c max_connections=46" -l "$root/pg.log" -w start
trap 'pg_ctl -D "$root/data" -m fast -w stop' EXIT
createuser -U fixture_admin -w --no-createdb --no-createrole --no-superuser "$(id -un)"
for db in wiki_release_{source,before,restored,reversed,admitted,returned,linked,detached,earlier,later}_test; do
  createdb -U fixture_admin -O "$(id -un)" -T template0 "$db"
done
node --import tsx src/db/migrate.ts > "$root/migrations.log"
node --import tsx tests/installed-release/exercise.mjs "$root" "$(node -p 'require.resolve("playwright-core")')"
FIXTURE
