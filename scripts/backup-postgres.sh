#!/usr/bin/env bash
# Existing nightly entry point. SQL-only keeps seven successes; dated/matched sets retain Git and drafts too.
# Verification and isolated restore: docs/page-backup.md.
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# Match lor-web.service even when the service manager's PATH omits Node.
NODE="$HOME/.local/opt/node/bin/node"
if [[ ! -x "$NODE" ]]; then NODE=node; fi
exec "$NODE" "$SCRIPT_DIR/backup-postgres.mjs" "$@"
