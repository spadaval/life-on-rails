#!/bin/bash
set -euo pipefail
umask 077
ulimit -c 0
[[ ! -e /home && ! -e /var/run/postgresql && -d /trial && -O /trial ]]
[[ $(id -u) != 0 && $(id -un) != fixture_admin && $LOR_NO_JOBS = 1 && $LOR_CHANNEL_KEY = '' ]]
[[ "$(ls -A /sys 2>/dev/null || true)" = '' ]]
mkdir -m700 "$HOME" "$TMPDIR" "$PGHOST" /trial/evidence
touch /trial/ASK-FIXTURE
export LOR_AGENT_TOKEN="$(node -p "require('node:crypto').randomUUID()")"
initdb -D /trial/data -U fixture_admin --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8 >/trial/init.log
pg_ctl -D /trial/data -l /trial/pg.log -o "-k $PGHOST -h '' -p 5432 -c shared_buffers=32MB -c max_connections=48" -w start >/dev/null
close_trial() {
  pg_ctl -D /trial/data -m fast -t 90 -w stop >/dev/null
}
trap close_trial EXIT
createuser -U fixture_admin -w --no-createdb --no-createrole --no-superuser "$(id -un)"
createdb -U fixture_admin -O "$(id -un)" -T template0 life_on_rails_test
node --import tsx src/db/migrate.ts >/trial/migrate.log
test "$(psql -AtX -d life_on_rails_test -c 'SELECT count(*) FROM drizzle.__drizzle_migrations')" = 22
case "$1" in
  phone|old-app|old-server) script=phone ;;
  outage|controls|delayed|unavailable|versions) script=web ;;
  *) exit 2 ;;
esac
node "tests/assistant-delivery/$script.mjs" "$1" 2>&1 | tee "/trial/$script.log"

# Recount after shutdown, including any late launch. A partial or invalid
# command leaves its request file empty and fails this final check.
python3 -ISB - "$script" <<'PY'
from pathlib import Path
import json
import sys

root = Path("/trial")
log = "web.log" if sys.argv[1] == "web" else "activity.jsonl"
result = json.loads((root / log).read_text().splitlines()[-1])
records = list(root.glob("request.*"))
assert len(records) == result["calls"]
assert all(r.read_bytes() == b"delivered\n" for r in records)
PY

test "$(psql -AtX -d life_on_rails_test -c 'SELECT count(*) FROM drizzle.__drizzle_migrations')" = 22
echo "The isolated database retained all 22 migrations."
