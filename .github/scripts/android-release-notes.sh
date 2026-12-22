#!/usr/bin/env bash
# Prints the "What's new" bullets of an Android release: commit subjects that touched the app
# since the previous android-v tag, at most 6, without names, emails or links.
# Needs full history and tags. Usage: android-release-notes.sh <versionCode>
set -euo pipefail

code="${1:?usage: $0 <versionCode>}"

prev=$(git tag --merged HEAD --list 'android-v*' |
  sed -n 's/^android-v\([0-9][0-9]*\)$/\1/p' |
  sort -rn |
  awk -v code="$code" '!found && $1 + 0 < code + 0 { print; found = 1 }')

# The app reads "versionCode: n" and "sha256: ..." from the release body, so no subject may
# look like either.
git log --no-merges --format=%s "${prev:+android-v$prev..}HEAD" -- \
  apps/android \
  ':(exclude)apps/android/app/src/test' \
  ':(exclude)apps/android/app/src/androidTest' \
  ':(exclude,glob)apps/android/**/*.md' |
  sed -E \
    -e '/^(Merge |Revert |fixup!|squash!|amend!|WIP|wip)/d' \
    -e '/^(chore|test|tests|ci|docs|build|refactor|style|Progress)(\([^)]*\))?!?:/d' \
    -e '/[Vv][Ee][Rr][Ss][Ii][Oo][Nn][-_ ]?[Cc][Oo][Dd][Ee][[:space:]]*[:=]/d' \
    -e '/[0-9a-fA-F]{64}/d' \
    -e 's#https?://[^[:space:]]+##g' \
    -e 's/<[^>]*>//g' \
    -e 's/[^[:space:]]*@[^[:space:]]+//g' \
    -e 's/\(#[0-9]+\)//g' \
    -e 's/^[[:space:]]*([Aa]ndroid|feat|fix|perf)(\([^)]*\))?!?:[[:space:]]*//' \
    -e 's/[[:space:]]+/ /g' \
    -e 's/^ //' \
    -e 's/[ .,;:]+$//' \
    -e 's/( (reported|thanks|cc|by|from))+$//' |
  awk '
    length($0) < 4 || seen[tolower($0)]++ || count >= 6 { next }
    {
      if (length($0) > 100) { $0 = substr($0, 1, 97); sub(/ [^ ]*$/, ""); $0 = $0 "..." }
      print "- " toupper(substr($0, 1, 1)) substr($0, 2)
      count++
    }
    END { if (!count) print "- Fixes and improvements" }
  '
