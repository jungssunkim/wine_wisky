# 나의 술장 Android — first device build

## Scope
Package the existing React/Vite cabinet as an offline-capable Capacitor Android debug APK for Galaxy S24 Ultra testing. No API keys, backend, login or paid AI API. Existing web code is retained; the separate review PR #8 is not merged here.

App ID: com.jungssunkim.whiskycabinet. Display name: 나의 술장 (provisional).
Capacitor 7.4.3, Node 22, JDK 21, Android SDK 35.

## Build
On a machine with the Android SDK configured:
```sh
bash scripts/build-android.sh
```
The native project is generated locally and synced from dist. The GitHub Actions Android APK workflow builds and verifies the APK signature, and publishes an artifact named cabinet-android-debug. Download it, extract the ZIP, and transfer cabinet-debug.apk to the phone. This is a debug build, not a Play Store release.

Do not install a different-signed APK over existing data; CI-generated debug keys may change between runs. Export/verify backups before any uninstall. Use a privately held stable signing key for subsequent distribution; never commit that key.

## Physical device acceptance checklist
- App launches with airplane mode enabled, except network-dependent OCR and external links.
- Status bar/navigation bar do not cover controls, including gesture and three-button navigation.
- Register a bottle, edit purchase metadata, save a note, restart and confirm persistence.
- Select a photo from gallery; test rear-camera capture and cancellation. Existing HTML file-picker implementation is retained; native camera plugin is not yet integrated.
- Mark a bottle finished, restore it, and verify pairing excludes finished bottles.
- Test English label OCR online; four supported products only.
- Export/import a JSON backup. WebView downloads may require a native filesystem/share bridge; verify before using real collection data.
- Verify Android back navigation and app resume; native back handling is not yet customized.
- First launch currently includes existing demo bottles. Use test data only.
- Browser storage and app storage are independent. Import a verified backup to migrate if supported. Uninstall/clear app data can erase records.

## Next gate
Resolve PR #8 regressions, verify APK CI and physical S24 Ultra testing, then improve native backup/share, durable storage, camera, stable app signing and safe-area/back behavior before real use. No cloud sync or full AI recognition is included.

## Benchmark
See BENCHMARK.md for independent feature priorities. The existing commercial app Whiskiki is a reference, not our brand.

## Broader drink categories
19 category IDs, optional style, ingredients, storage, label date and makgeolli pasteurization. Older v1 backups import into this version; backups with new categories may not import into older releases. No expiry alerts or new automatic product recognition yet.

## Native photo and backups
Android builds include Camera, Filesystem and Share plugins. Camera/gallery return a resized image to the existing validation pipeline. Backups are shared from the app cache. Web keeps the file input/download path. Physical tests remain required. Native storage is still WebView localStorage, not SQLite.
