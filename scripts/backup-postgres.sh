#!/usr/bin/env bash
# Existing nightly entry point. SQL-only keeps seven successes; dated sets retain Git and drafts too.
# Verification and isolated restore: docs/dated-writer.md.
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec node "$SCRIPT_DIR/backup-postgres.mjs" "$@"
