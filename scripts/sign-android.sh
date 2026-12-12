#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
source_apk="$1"
destination="$2"
if [ -e "$destination" ]; then echo "Refusing to overwrite an existing signed artifact directory" >&2; exit 1; fi
node -e 'if(!require("./scripts/android-signing-config.cjs").signingConfig(process.env).enabled)throw Error("Stable signing is not configured")'
if ! [[ "$CABINET_VERSION_CODE" =~ ^[1-9][0-9]{0,9}$ ]] || (( CABINET_VERSION_CODE > 2100000000 )); then
  echo "Invalid Android version code" >&2; exit 1
fi
test -s "$source_apk"
tools="$ANDROID_HOME/build-tools/35.0.0"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir "$work/output"
# Never echo or upload the signing key.
printf '%s' "$CABINET_SIGNING_KEYSTORE_B64" | base64 --decode > "$work/signing-key"
"$tools/zipalign" -P 16 -f 4 "$source_apk" "$work/aligned.apk"
"$tools/apksigner" sign \
  --ks "$work/signing-key" --ks-key-alias "$CABINET_SIGNING_KEY_ALIAS" \
  --ks-pass env:CABINET_SIGNING_STORE_PASSWORD --key-pass env:CABINET_SIGNING_KEY_PASSWORD \
  --out "$work/output/cabinet-stable.apk" "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$work/output/cabinet-stable.apk" > "$work/output/SIGNER-CERTIFICATE.txt"
node scripts/android-signing-config.cjs --verify "$work/output/SIGNER-CERTIFICATE.txt"
"$tools/zipalign" -c -P 16 4 "$work/output/cabinet-stable.apk"
"$tools/aapt" dump badging "$work/output/cabinet-stable.apk" > "$work/output/PACKAGE.txt"
grep -F "package: name='com.jungssunkim.whiskycabinet' versionCode='$CABINET_VERSION_CODE' " "$work/output/PACKAGE.txt"
if grep -Fq 'application-debuggable' "$work/output/PACKAGE.txt"; then
  echo "Refusing to label a debuggable APK as stable" >&2; exit 1
fi
"$tools/aapt" dump xmltree "$work/output/cabinet-stable.apk" AndroidManifest.xml > "$work/manifest.txt"
grep -F 'android.media.action.IMAGE_CAPTURE' "$work/manifest.txt"
"$tools/aapt" dump permissions "$work/output/cabinet-stable.apk" > "$work/output/APK-PERMISSIONS.txt"
if grep -Eq 'android.permission.(READ_MEDIA_IMAGES|READ_MEDIA_VIDEO|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE)' "$work/output/APK-PERMISSIONS.txt"; then
  echo "Unexpected broad media permission" >&2; exit 1
fi
unzip -p "$work/output/cabinet-stable.apk" assets/capacitor.plugins.json > "$work/output/NATIVE-PLUGINS.json"
node -e 'const p=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")); for(const n of ["camera","filesystem","share"]) if(!p.some(x=>x.pkg==="@capacitor/"+n)) throw Error("Missing plugin "+n)' "$work/output/NATIVE-PLUGINS.json"
(cd "$work/output" && sha256sum cabinet-stable.apk > SHA256SUMS.txt)
printf '%s\n' \
  'Signed with the configured pinned certificate; not a Play Store release.' \
  'Update an existing install only if its application ID and signing certificate match.' \
  'Use a non-decreasing versionCode and back up collection data before installing.' \
  'Do not uninstall or clear app data to work around a certificate mismatch.' \
  > "$work/output/INSTALL-INSTRUCTIONS.txt"
mkdir -p "$(dirname "$destination")"
mv "$work/output" "$destination"
echo "Verified stable APK and public certificate metadata."
