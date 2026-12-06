#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Keep the web lockfile unchanged; native dependencies are installed for this build only.
npm ci
npm install --no-save --package-lock=false @capacitor/core@7.4.3 @capacitor/android@7.4.3 @capacitor/cli@7.4.3 @capacitor/filesystem@7 @capacitor/share@7 @capacitor/camera@7
npm run build
if [ ! -d android ]; then
  npx --no-install cap add android
fi
npx --no-install cap sync android
# Keep user data on the device; the debug build has no cloud backend.
(cd android && chmod +x gradlew && for attempt in 1 2 3; do
  if ./gradlew --no-daemon assembleDebug; then exit 0; fi
  if [ "$attempt" -eq 3 ]; then exit 1; fi
  sleep $((attempt * 20))
done)
mkdir -p artifacts
cp android/app/build/outputs/apk/debug/app-debug.apk artifacts/cabinet-debug.apk
