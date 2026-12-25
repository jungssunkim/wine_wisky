#!/usr/bin/env bash
# Read-only physical-device preflight. Never installs, clears, exports user
# contents, changes settings, or requests ADB pairing.
set -euo pipefail
umask 077
if [ "$#" -ne 2 ]; then
  echo "Usage: CABINET_SIGNER_SHA256=<public-fingerprint> bash scripts/check-connected-android.sh <adb-serial> <stable-candidate.apk>" >&2
  exit 2
fi
script_dir="$(cd "$(dirname "$0")" && pwd)"
serial="$1"
candidate="$2"
test -s "$candidate"
command -v adb >/dev/null || { echo "ADB unavailable; use the connected phone's PC." >&2; exit 1; }
test -n "${CABINET_SIGNER_SHA256:-}" || { echo "Missing pinned public certificate SHA-256." >&2; exit 1; }
node -e 'require(process.argv[1]).normalizeFingerprint(process.env.CABINET_SIGNER_SHA256)' "$script_dir/android-signing-config.cjs"
device=(adb -s "$serial")
if [ "$("${device[@]}" get-state)" != device ]; then echo "Selected device is not authorized/connected." >&2; exit 1; fi
model="$("${device[@]}" shell getprop ro.product.model | tr -d '\r')"
android="$("${device[@]}" shell getprop ro.build.version.release | tr -d '\r')"
echo "Connected model: $model · Android $android"
# Only retrieve this app's installed executable (not any private app data).
paths="$("${device[@]}" shell pm path com.jungssunkim.whiskycabinet | tr -d '\r')"
if ! [[ "$paths" =~ ^package:/[^[:space:]]+/base\.apk$ ]]; then
  echo "No single installed base APK (missing app or split APK); verification stopped." >&2; exit 1
fi
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
"${device[@]}" pull "${paths#package:}" "$work/installed.apk" >/dev/null
bash "$script_dir/check-android-upgrade.sh" --stable "$work/installed.apk" "$candidate"
echo "Read-only device preflight PASS; no installation or user data changes performed."
