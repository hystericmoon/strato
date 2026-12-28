#!/usr/bin/env bash
# Asserts on the captured psql output of supabase/tests/01_rls_and_triggers.sql.
# That script runs with ON_ERROR_STOP 0 and deliberately provokes errors, so the
# psql exit code is meaningless. Instead we fail when:
#   (a) any check row `T<n> ... | f` is present (a check evaluated to false), or
#   (b) the number of `ERROR:` lines differs from the expected count.
# Expected ERROR count is 14: eight CHECK violations (no url, javascript: url,
# foreign media_path, note too long, unknown platform, too many colors, unknown verdict,
# empty project name), four RLS violations (foreign collection, spoofed user_id, foreign
# item or project on a board), one duplicate on a board and one "parent collection not
# found" trigger error.
# Usage: check-db-tests.sh <output-file> [expected-error-count]
set -euo pipefail

out="${1:?usage: $0 <output-file> [expected-error-count]}"
expected="${2:-14}"
status=0

if ! grep -qE '^ *T[0-9]+ ' "$out"; then
  echo "::error::no T<n> check rows found in output; the test script did not run"
  status=1
fi

if false_rows=$(grep -E '^ *T[0-9]+ .*\| *f *$' "$out"); then
  echo "::error::false checks found:"
  echo "$false_rows"
  status=1
fi

actual=$(grep -c 'ERROR:' "$out" || true)
if [ "$actual" -ne "$expected" ]; then
  echo "::error::expected $expected ERROR lines, found $actual"
  status=1
fi

[ "$status" -eq 0 ] && echo "DB tests OK: no false checks, $actual expected errors"
exit "$status"
