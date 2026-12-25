#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p android-smoke-report
test -s artifacts/cabinet-debug.apk
if [ ! -e /dev/kvm ]; then echo "Android emulator requires runner hardware acceleration (/dev/kvm)." >&2; exit 1; fi
sudo chmod 666 /dev/kvm
sdkmanager "platform-tools" "emulator" "system-images;android-36;google_apis;x86_64"
# avdmanager and emulator must use the same explicit AVD home. The prior
# runner installed the image but emulator exited with "Unknown AVD name".
export ANDROID_AVD_HOME="$RUNNER_TEMP/cabinet-avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd --force -n cabinet-api36 -k "system-images;android-36;google_apis;x86_64" --device pixel_7 --path "$ANDROID_AVD_HOME/cabinet-api36.avd"
echo "Checking the generated AVD with the same emulator executable..."
test -f "$ANDROID_AVD_HOME/cabinet-api36.ini"
"$ANDROID_HOME/emulator/emulator" -list-avds | tee android-smoke-report/avd-list.txt
grep -Fx cabinet-api36 android-smoke-report/avd-list.txt
"$ANDROID_HOME/emulator/emulator" -avd cabinet-api36 -no-window -no-audio -no-boot-anim -no-snapshot -wipe-data -gpu swiftshader_indirect -camera-back emulated -camera-front emulated > android-smoke-report/emulator.log 2>&1 &
emulator_pid=$!
cleanup() {
  # Offline or crashed emulator must never hang diagnostics until CI times out.
  timeout 15 adb logcat -d -t 500 > android-smoke-report/logcat.txt 2>/dev/null || true
  timeout 10 adb exec-out screencap -p > android-smoke-report/last-screen.png 2>/dev/null || true
  timeout 10 adb emu kill >/dev/null 2>&1 || true
  kill "$emulator_pid" 2>/dev/null || true
  tail -n 60 android-smoke-report/emulator.log >&2 || true
}
trap cleanup EXIT
echo "Waiting for Android emulator ADB connection..."
if ! timeout 240 adb wait-for-device; then
  echo "ADB connection timed out; inspect emulator.log" >&2
  exit 1
fi
booted=false
for attempt in $(seq 1 90); do
  if ! kill -0 "$emulator_pid" 2>/dev/null; then echo "Emulator exited before boot completed" >&2; exit 1; fi
  if [ "$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" = "1" ]; then booted=true; break; fi
  sleep 3
done
if [ "$booted" != true ]; then echo "Android emulator did not finish booting" >&2; exit 1; fi
echo "Android boot completed."
timeout 15 adb shell input keyevent 82
timeout 15 adb shell settings put global window_animation_scale 0
timeout 15 adb shell settings put global transition_animation_scale 0
timeout 15 adb shell settings put global animator_duration_scale 0
timeout 90 adb install -r artifacts/cabinet-debug.apk
timeout 600 node qa/android-emulator-smoke.cjs 2>&1 | tee android-smoke-report/result.txt
