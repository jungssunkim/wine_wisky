#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p android-smoke-report
test -s artifacts/cabinet-debug.apk
if [ ! -e /dev/kvm ]; then echo "Android emulator requires runner hardware acceleration (/dev/kvm)." >&2; exit 1; fi
sudo chmod 666 /dev/kvm
sdkmanager "platform-tools" "emulator" "system-images;android-36;google_apis;x86_64"
echo no | avdmanager create avd --force -n cabinet-api36 -k "system-images;android-36;google_apis;x86_64" --device pixel_7
"$ANDROID_HOME/emulator/emulator" -avd cabinet-api36 -no-window -no-audio -no-boot-anim -no-snapshot -wipe-data -gpu swiftshader_indirect -camera-back emulated -camera-front emulated > android-smoke-report/emulator.log 2>&1 &
emulator_pid=$!
cleanup() {
  adb logcat -d -t 500 > android-smoke-report/logcat.txt 2>/dev/null || true
  adb exec-out screencap -p > android-smoke-report/last-screen.png 2>/dev/null || true
  adb emu kill >/dev/null 2>&1 || true
  kill "$emulator_pid" 2>/dev/null || true
}
trap cleanup EXIT
timeout 240 adb wait-for-device
booted=false
for attempt in $(seq 1 90); do
  if [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; then booted=true; break; fi
  sleep 3
done
if [ "$booted" != true ]; then echo "Android emulator did not finish booting" >&2; exit 1; fi
adb shell input keyevent 82
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install -r artifacts/cabinet-debug.apk
node qa/android-emulator-smoke.cjs | tee android-smoke-report/result.txt
