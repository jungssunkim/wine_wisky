#!/usr/bin/env bash
set -euo pipefail
umask 077
mode=()
if [ "${1:-}" = "--stable" ]; then mode=(--stable); shift; fi
if [ "$#" -ne 2 ]; then
  echo "Usage: bash scripts/check-android-upgrade.sh [--stable] current-installed-base.apk candidate.apk" >&2
  exit 2
fi
old="$1"
new="$2"
script_dir="$(cd "$(dirname "$0")" && pwd)"
tools="$ANDROID_HOME/build-tools/35.0.0"
test -s "$old"
test -s "$new"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# Verification is read-only; never invoke adb install, uninstall, or pm clear.
"$tools/apksigner" verify --verbose --print-certs "$old" > "$work/old-signer"
"$tools/apksigner" verify --verbose --print-certs "$new" > "$work/new-signer"
"$tools/aapt" dump badging "$old" > "$work/old-package"
"$tools/aapt" dump badging "$new" > "$work/new-package"
node "$script_dir/android-upgrade-check.cjs" "${mode[@]}" "$work/old-package" "$work/old-signer" "$work/new-package" "$work/new-signer"
