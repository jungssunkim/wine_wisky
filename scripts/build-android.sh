#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Capacitor discovers plugins from declared package.json dependencies, not
# arbitrary node_modules. --no-save previously produced an empty Android
# plugin registry even though npm installed the packages.
# Save into a temporary local manifest/lock and restore the tracked originals
# on every exit, keeping web-only builds and the repository unchanged.
manifest_backup="$(mktemp -d)"
cp package.json package-lock.json "$manifest_backup/"
restore_manifest() {
  cp "$manifest_backup/package.json" "$manifest_backup/package-lock.json" .
  rm -rf "$manifest_backup"
}
trap restore_manifest EXIT
npm ci
npm install --save --save-exact @capacitor/core@7.4.3 @capacitor/android@7.4.3 @capacitor/cli@7.4.3 @capacitor/filesystem@7.1.9 @capacitor/share@7.0.4 @capacitor/camera@7.0.5
npm ls --depth=0 @capacitor/core @capacitor/android @capacitor/cli @capacitor/filesystem @capacitor/share @capacitor/camera
npm run build
if [ ! -d android ]; then
  npx --no-install cap add android
fi
npx --no-install cap sync android
node scripts/prepare-android.cjs
# Keep user data on the device; the debug build has no cloud backend.
# Maven Central can return HTTP 429 on fresh CI runners. Retry only that
# transient failure, with increasing delays; fail immediately for real build errors.
(cd android && chmod +x gradlew && for attempt in 1 2 3 4 5; do
  log_file="$(mktemp)"
  # Use a separate Maven Central mirror after the default host returns 429.
  if [ "$attempt" -ge 2 ]; then
    cat > /tmp/cabinet-maven-mirror.init.gradle <<'GRADLE'
allprojects {
  repositories {
    maven { url "https://maven-central.storage-download.googleapis.com/maven2/" }
  }
}
GRADLE
    gradle_args=(--init-script /tmp/cabinet-maven-mirror.init.gradle)
  else
    gradle_args=()
  fi
  if ./gradlew --no-daemon "${gradle_args[@]}" assembleDebug assembleRelease 2>&1 | tee "$log_file"; then
    rm -f "$log_file"
    exit 0
  fi
  if ! grep -Eq 'Received status code 429|Too Many Requests' "$log_file"; then
    rm -f "$log_file"
    exit 1
  fi
  rm -f "$log_file"
  if [ "$attempt" -eq 5 ]; then exit 1; fi
  echo "Gradle dependency server rate-limited this build; retrying after backoff (attempt $attempt/5)." >&2
  sleep $((attempt * 60))
done)
mkdir -p artifacts
cp android/app/build/outputs/apk/debug/app-debug.apk artifacts/cabinet-debug.apk
test -s android/app/build/outputs/apk/release/app-release-unsigned.apk
