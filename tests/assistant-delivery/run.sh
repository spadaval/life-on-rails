#!/usr/bin/env bash
# Keep the real compiled handlers, substitute the inbox and the PostgreSQL cluster.
set -euo pipefail
umask 077
ulimit -c 0
if [[ $EUID == 0 || $# -lt 1 ]]; then
  echo 'Run as an ordinary user. See docs/assistant-delivery-trial.md.' >&2
  exit 2
fi
kit=$(dirname "$(realpath -e "$0")")
cd "$kit/../.."
node=$(realpath -e "$(command -v node)")
pg=$(dirname "$(realpath -e "$(command -v initdb)")")
[[ $pg == /usr/* && -x "$pg/psql" && -f node_modules/tsx/package.json ]]
phone=no
earlier=
case "$1" in
  web)          steps=(outage controls delayed unavailable) ;;
  versions)     steps=(versions); earlier=required ;;
  phone)        steps=(phone); phone=yes ;;
  old-app)      steps=(old-app); phone=yes ;;
  old-server)   steps=(old-server); phone=yes; earlier=required ;;
  *) echo 'Use web, versions, phone, old-app or old-server.' >&2; exit 2 ;;
esac
if [[ $earlier ]]; then
  [[ $# == 2 ]]
  earlier=$(realpath -e "$2")
  [[ $earlier != "$PWD" ]]
  cmp pnpm-lock.yaml "$earlier/pnpm-lock.yaml"
  # Both releases should be using the same application schema.
  diff -qr drizzle "$earlier/drizzle"
else
  [[ $# == 1 ]]
fi

binds=()
mount_app() {
  local from=$1 at=$2 path
  [[ -f "$from/dist/server/server.js" && -f "$from/scripts/serve.mjs" ]]
  for path in dist drizzle scripts src runner cli public package.json tsconfig.json; do
    [[ $(realpath -e "$from/$path") == "$from/$path" ]]
    binds+=(--ro-bind "$from/$path" "$at/$path")
  done
  binds+=(--ro-bind "$(realpath -e node_modules)" "$at/node_modules")
}
mount_app "$PWD" /app
if [[ $earlier ]]; then mount_app "$earlier" /old; fi
if [[ $phone == no ]]; then
  [[ -x /usr/bin/google-chrome && -d /opt/google/chrome && -d node_modules/playwright-core ]]
  binds+=(--ro-bind /opt/google/chrome /opt/google/chrome)
fi

# Each case owns a fresh database, output folder and network namespace.
# The emulator can reach one scripted endpoint over a private Unix socket.
trial_root=$(mktemp -d "${TMPDIR:-/tmp}/lor-assistant.XXXXXXXX")
trial_root=$(realpath -e "$trial_root")
echo "Fictional trial directory $trial_root"
relay=
cleanup() {
  if [[ -n $relay ]]; then
    kill -TERM "$relay" 2>/dev/null || true
    wait "$relay" || true
  fi
}
trap cleanup EXIT
for step in "${steps[@]}"; do
  echo "Checking $step"
  root="$trial_root/$step"
  mkdir -m700 "$root"
  if [[ $phone == yes ]]; then
    mkfifo "$trial_root/ready"
    python3 -ISB "$kit/relay.py" "$root" 3>"$trial_root/ready" &
    relay=$!
    # An occupied host port must stop the trial before any app starts.
    read -r status <"$trial_root/ready"
    [[ $status == bound ]]
  fi
  bwrap --die-with-parent --new-session --unshare-net --unshare-ipc --unshare-pid --clearenv \
    --ro-bind /usr /usr --ro-bind /etc /etc --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
    --proc /proc --dev /dev --tmpfs /tmp --tmpfs /run --dir /var --symlink /run /var/run \
    --ro-bind "$node" /runtime/node --ro-bind "$kit" /app/tests/assistant-delivery \
    --ro-bind "$kit/receiver" /runtime/to-t3 "${binds[@]}" --bind "$root" /trial --chdir /app -- \
    /usr/bin/env -i PATH="/runtime:$pg:/usr/sbin:/usr/bin:/bin" HOME=/trial/home TMPDIR=/trial/temp \
    PGHOST=/var/run/postgresql PGPORT=5432 LANG=C.UTF-8 TSX_DISABLE_CACHE=1 \
    LOR_NO_JOBS=1 LOR_ENV_FILE=/dev/null LOR_BIND=127.0.0.1 LOR_PORT=3857 LOR_OWNER_LOGIN= LOR_TZ=America/New_York \
    LOR_VERIFY_COPY=/app LOR_VERIFY_OUT=/trial/evidence \
    LOR_T3_BIN=/runtime/to-t3 LOR_CHANNEL_THREAD=fictional-ask LOR_CHANNEL_KEY= \
    DATABASE_URL='postgres:///life_on_rails_test?host=/var/run/postgresql' \
    LOR_TEST_DATABASE_URL='postgres:///life_on_rails_test?host=/var/run/postgresql' \
    bash --noprofile --norc tests/assistant-delivery/inside.sh "$step"
  if [[ $relay ]]; then
    touch "$root/end"
    wait "$relay"
    relay=
    [[ ! -e "$root/abort" ]]
  fi
  grep -Fq 'database system is shut down' "$root/pg.log"
  echo "$step passed"
done
