#!/usr/bin/env bash
# Regenerate packages/shared/src/database.types.ts from a Postgres that has the migrations applied.
# Usage: DB_URL=postgresql://postgres@localhost:5499/postgres scripts/gen-types.sh
set -euo pipefail
out="$(dirname "$0")/../packages/shared/src/database.types.ts"
npx -y supabase gen types typescript --db-url "${DB_URL:?set DB_URL}" --schema public 2>/dev/null > "$out"
npx -y prettier --log-level warn --write "$out"
echo "wrote $out"
