#!/usr/bin/env bash
# Creates the key that signs Strato's Android releases and hands it to GitHub.
# Run once, on your own computer:   bash scripts/android-signing-key.sh
# Running it again never replaces the key; it only sends the same one to GitHub again.
# See docs/SETUP.md, "Android releases".
set -euo pipefail
umask 077

repo="hystericmoon/strato"
default_web_app_url="https://stratosave.vercel.app"
dir="$HOME/strato-signing"
keystore="$dir/strato-upload.p12"
passfile="$dir/password.txt"
root="$(cd "$(dirname "$0")/.." && pwd)"

say() { printf '%s\n' "$@"; }
stop() {
  printf '\n' >&2
  printf '%s\n' "$@" >&2
  exit 1
}

# --- keytool -----------------------------------------------------------------

# Android Studio ships its own Java, so look there too. (macOS has a placeholder "keytool"
# that only complains, hence running it rather than just finding it.)
keytool=""
for candidate in \
  "$(command -v keytool || true)" \
  "${JAVA_HOME:-/nonexistent}/bin/keytool" \
  "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool" \
  "$HOME/android-studio/jbr/bin/keytool" \
  "/opt/android-studio/jbr/bin/keytool" \
  "/c/Program Files/Android/Android Studio/jbr/bin/keytool.exe"; do
  if [ -n "$candidate" ] && "$candidate" -help >/dev/null 2>&1; then
    keytool="$candidate"
    break
  fi
done
[ -n "$keytool" ] || stop \
  "This needs Java, which isn't installed yet." \
  "Install it from https://adoptium.net (the big download button), open a new" \
  "terminal window and run this again."

# --- GitHub ------------------------------------------------------------------

use_gh=false
if command -v gh >/dev/null 2>&1 && gh auth status --hostname github.com >/dev/null 2>&1; then
  use_gh=true
fi

# --- The key -----------------------------------------------------------------

if [ -e "$keystore" ] || [ -e "$passfile" ]; then
  if [ ! -s "$keystore" ] || [ ! -s "$passfile" ]; then
    stop \
      "$dir holds only part of a key, so nothing was changed." \
      "It needs both strato-upload.p12 and password.txt: restore them from your backup." \
      "Only if no release was ever installed from it, delete the folder and run this again."
  fi
  "$keytool" -list -keystore "$keystore" -storetype PKCS12 -storepass:file "$passfile" \
    -alias upload >/dev/null 2>&1 || stop \
    "The password in $passfile does not open the key, so nothing was changed." \
    "Restore both files from your backup."
  say "You already have a signing key in $dir. It was NOT replaced."
else
  # A second key would lock every installed app out of updates.
  if $use_gh; then
    existing=$(gh secret list --repo "$repo") || stop \
      "Couldn't read the settings of $repo. Check that 'gh auth status' shows an account" \
      "that owns the repository, then run this again. No key was created."
    if printf '%s\n' "$existing" | grep -q '^ANDROID_KEYSTORE_BASE64'; then
      stop \
        "GitHub already has a signing key for Strato, so no new one was created." \
        "Copy your backed-up 'strato-signing' folder to $dir and run this again."
    fi
  fi

  say "Creating your signing key (this takes a few seconds)..."
  mkdir -p "$dir"
  chmod 700 "$dir"
  trap 'rm -f "$passfile.new" "$keystore.new"' EXIT
  od -An -N24 -tx1 /dev/urandom | tr -d ' \r\n' >"$passfile.new"
  "$keytool" -genkeypair -keystore "$keystore.new" -storetype PKCS12 -alias upload \
    -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=Strato" \
    -storepass:file "$passfile.new" >/dev/null 2>&1 || stop "keytool couldn't create the key."
  chmod 600 "$passfile.new" "$keystore.new"
  mv "$passfile.new" "$passfile"
  mv "$keystore.new" "$keystore"
  trap - EXIT
  say "Done. It is in $dir"
fi

password=$(tr -d '\r\n' <"$passfile")

backup_reminder() {
  say "" \
    "IMPORTANT: back up the folder $dir now." \
    "Put both files (strato-upload.p12 and password.txt) in your password manager." \
    "If you lose them, no update can be installed over the app any more: everyone has" \
    "to uninstall Strato and install it again. Never send these files to anyone."
}

if ! $use_gh; then
  base64 <"$keystore" | tr -d '\r\n' >"$dir/keystore-base64.txt"
  say "" \
    "GitHub's command line tool isn't installed or signed in, so add these by hand." \
    "" \
    "1. Open https://github.com/$repo/settings/secrets/actions" \
    "   Press 'New repository secret' three times:" \
    "     ANDROID_KEYSTORE_BASE64  paste everything in $dir/keystore-base64.txt" \
    "     ANDROID_STORE_PASSWORD   paste everything in $passfile" \
    "     ANDROID_KEY_PASSWORD     the same password again" \
    "" \
    "2. Open https://github.com/$repo/settings/variables/actions" \
    "   Press 'New repository variable' three times:" \
    "     SUPABASE_URL       Supabase > Project Settings > API Keys > Project URL" \
    "     SUPABASE_ANON_KEY  the publishable key there (sb_publishable_...), never the secret one" \
    "     WEB_APP_URL        $default_web_app_url" \
    "" \
    "(Or install the tool from https://cli.github.com, run 'gh auth login' and run this again.)"
  backup_reminder
  exit 0
fi

# shellcheck disable=SC2154 # status is set inside the trap
trap 'status=$?; [ $status -eq 0 ] || say "" "Something went wrong. Your key is safe in $dir; fix the problem above and run this again." >&2' EXIT

say "" "Sending the key to GitHub (encrypted; it can't be read back)..."
base64 <"$keystore" | tr -d '\r\n' | gh secret set ANDROID_KEYSTORE_BASE64 --repo "$repo"
printf '%s' "$password" | gh secret set ANDROID_STORE_PASSWORD --repo "$repo"
printf '%s' "$password" | gh secret set ANDROID_KEY_PASSWORD --repo "$repo"

# --- App settings (public values) --------------------------------------------

# env_value FILE NAME: the value of NAME in a .env file, or nothing.
env_value() {
  [ -f "$1" ] || return 0
  sed -n "s/^$2=//p" "$1" | tail -n 1 | tr -d '\r"'\' | sed -e 's/^YOUR_.*//' -e 's/[[:space:]]*$//'
}

is_secret_key() {
  case "$1" in
    sb_secret_*) return 0 ;;
    *.*.*)
      local payload
      payload=$(printf '%s' "$1" | cut -d. -f2 | tr '_-' '/+')
      while [ $((${#payload} % 4)) -ne 0 ]; do payload="$payload="; done
      # -D is what older macOS calls -d.
      { printf '%s' "$payload" | base64 -d 2>/dev/null || printf '%s' "$payload" | base64 -D 2>/dev/null || true; } |
        grep -q '"role" *: *"service_role"'
      ;;
    *) return 1 ;;
  esac
}

on_github=$(gh variable list --repo "$repo" | cut -f1)
todo=""

# set_variable NAME VALUE_FROM_FILE DEFAULT HINT
set_variable() {
  local name="$1" value="$2"
  if [ -z "$value" ]; then
    if printf '%s\n' "$on_github" | grep -qx "$name"; then
      say "  $name is already set, keeping it."
      return 0
    fi
    value="$3"
  fi
  if [ -z "$value" ] && [ -t 0 ]; then
    say "" "$4" "Paste it and press Enter (it stays hidden), or just press Enter to skip:"
    IFS= read -rs value || value=""
    value=$(printf '%s' "$value" | tr -d '[:space:]')
  fi
  if [ -z "$value" ]; then
    todo="$todo $name"
    return 0
  fi
  if [ "$name" = SUPABASE_ANON_KEY ]; then
    if is_secret_key "$value"; then
      stop "That is Supabase's SECRET key. It must never go into the app." \
        "Use the publishable key (sb_publishable_...) and run this again."
    fi
  else
    if ! [[ $value =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?/?$ ]]; then
      stop "$name must be one address like https://example.com." \
        "Check it wasn't pasted twice, then run this again."
    fi
  fi
  printf '%s' "$value" | gh variable set "$name" --repo "$repo"
}

android_env="$root/apps/android/.env"
web_env="$root/apps/web/.env"
url=$(env_value "$android_env" SUPABASE_URL)
[ -n "$url" ] || url=$(env_value "$web_env" VITE_SUPABASE_URL)
key=$(env_value "$android_env" SUPABASE_ANON_KEY)
[ -n "$key" ] || key=$(env_value "$web_env" VITE_SUPABASE_ANON_KEY)

set_variable SUPABASE_URL "$url" "" \
  "Your Supabase Project URL (Supabase > Project Settings > API Keys)."
set_variable SUPABASE_ANON_KEY "$key" "" \
  "Your Supabase PUBLISHABLE key, starting sb_publishable_ (same page)."
set_variable WEB_APP_URL "$(env_value "$android_env" WEB_APP_URL)" "$default_web_app_url" \
  "The address of your web app."

if [ -n "$todo" ]; then
  say "" "Still missing:$todo" \
    "Add them at https://github.com/$repo/settings/variables/actions, or run this again."
else
  say "" "All set. To publish the first release:" \
    "open https://github.com/$repo/actions/workflows/android-release.yml" \
    "and press 'Run workflow'."
fi
backup_reminder
