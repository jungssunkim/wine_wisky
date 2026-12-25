#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# Disposable TEST key only. Never publish either this key or the signed test APK.
export CABINET_SIGNING_STORE_PASSWORD="$(openssl rand -hex 16)"
export CABINET_SIGNING_KEY_PASSWORD="$CABINET_SIGNING_STORE_PASSWORD"
export CABINET_SIGNING_KEY_ALIAS="cabinet-ci-test"
keytool -genkeypair -keyalg RSA -keysize 2048 -validity 2 \
  -dname "CN=Cabinet disposable CI verification only" \
  -alias "$CABINET_SIGNING_KEY_ALIAS" -keystore "$work/test.p12" -storetype PKCS12 \
  -storepass:env CABINET_SIGNING_STORE_PASSWORD -keypass:env CABINET_SIGNING_KEY_PASSWORD \
  >/dev/null 2>&1
export CABINET_SIGNING_KEYSTORE_B64="$(base64 -w0 "$work/test.p12")"
export CABINET_SIGNER_SHA256="$(keytool -exportcert -alias "$CABINET_SIGNING_KEY_ALIAS" \
  -keystore "$work/test.p12" -storepass:env CABINET_SIGNING_STORE_PASSWORD | sha256sum | cut -d' ' -f1)"
unsigned="android/app/build/outputs/apk/release/app-release-unsigned.apk"
if CABINET_SIGNER_SHA256="$(printf '0%.0s' {1..64})" bash scripts/sign-android.sh "$unsigned" "$work/rejected"; then
  echo "Signer pin mismatch was incorrectly accepted" >&2; exit 1
fi
test ! -e "$work/rejected"
bash scripts/sign-android.sh "$unsigned" "$work/verified"
test -s "$work/verified/cabinet-stable.apk"
(cd "$work/verified" && sha256sum -c SHA256SUMS.txt)
test ! -e "$work/verified/signing-key"
# Check actual verified APKs without installing or modifying device data.
bash scripts/check-android-upgrade.sh "$work/verified/cabinet-stable.apk" "$work/verified/cabinet-stable.apk"
if bash scripts/check-android-upgrade.sh artifacts/cabinet-debug.apk "$work/verified/cabinet-stable.apk" > "$work/rejection.txt" 2>&1; then
  echo "Different APK certificate was incorrectly accepted" >&2; exit 1
fi
grep -F 'Signing certificate mismatch' "$work/rejection.txt"
# Same-version test APK must never qualify as a new stable upgrade.
if bash scripts/check-android-upgrade.sh --stable "$work/verified/cabinet-stable.apk" "$work/verified/cabinet-stable.apk" > "$work/stable-same.txt" 2>&1; then
  echo "Same version incorrectly accepted as stable upgrade" >&2; exit 1
fi
grep -F 'higher versionCode' "$work/stable-same.txt"
echo "Read-only APK update preflight PASS (same certificate accepted, different certificate rejected)"
echo "Actual APK signing, wrong-certificate rejection and checksum verification PASS (disposable test key; no uploaded APK)"
