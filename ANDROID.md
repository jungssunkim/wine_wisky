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
- Select a photo from gallery; test rear-camera capture and cancellation. Camera and gallery use the system file-picker path. The build verifies Camera, Filesystem and Share plugin registration and camera intent visibility; physical testing is still required.
- Mark a bottle finished, restore it, and verify pairing excludes finished bottles.
- Test English label OCR online; four supported products only.
- Export/import a JSON backup. WebView downloads may require a native filesystem/share bridge; verify before using real collection data.
- Verify Android system Back (gesture and button), draft cancellation, keyboard dismissal, nested registration and app resume. MainActivity delegates Back to the React navigation guard.
- First launch currently includes existing demo bottles. Use test data only.
- Browser storage and app storage are independent. Import a verified backup to migrate if supported. Uninstall/clear app data can erase records.

## Next gate
Resolve PR #8 regressions, verify APK CI and physical S24 Ultra testing, then improve native backup/share, durable storage, camera, stable app signing and safe-area/back behavior before real use. No cloud sync or full AI recognition is included.

## Benchmark
See BENCHMARK.md for independent feature priorities. The existing commercial app Whiskiki is a reference, not our brand.

## Broader drink categories
19 category IDs, optional style, ingredients, storage, label date and makgeolli pasteurization. Older v1 backups import into this version; backups with new categories may not import into older releases. No expiry alerts or new automatic product recognition yet.

## Native photo and backups

In the bottle editor, **사진 용량 줄이기** previews a smaller representative photo and its portable JSON payload savings. Applying changes only the editor draft; the previous preview can be restored until saving. Existing original/restore photos are not changed. This is optional lossy compression (not a lossless migration or a device storage measurement). The normal Android snapshot publication and backup checks remain in force.
Android builds require Camera, Filesystem and Share in the generated plugin registry and APK assets. The camera file input uses image/* with capture=environment, as required by Capacitor's Android capture path. Manual registration and front/rear label scanning also expose directly tappable system camera and gallery inputs, independent of synthetic picker clicks and the Camera bridge. After a native capture or gallery failure, that source stays on the system-picker path in the current editor until an explicit native retry succeeds. Cancelled or invalid selections preserve the existing draft. Photos are validated/resized on-device. No broad media-storage permissions are requested. Backups use native cache/share where available. Physical tests remain required; storage is local to the device, not cloud-synced.

## Stable APK updates (optional owner configuration)

The application ID remains `com.jungssunkim.whiskycabinet`; the HTTPS WebView origin and stored data are retained. The Android workflow uses its increasing run number as versionCode; a rerun retains the same number. Local unsigned/debug builds default to 1 unless CABINET_VERSION_CODE is set.

The default debug artifact is NOT a reliable update for an APK from a different CI runner. The separate `cabinet-android-stable` artifact is emitted only when all four GitHub Actions repository Secrets and one repository Variable are configured:

| Type | Name | Value |
| --- | --- | --- |
| Secret | CABINET_SIGNING_KEYSTORE_B64 | Base64 of the owner's existing keystore |
| Secret | CABINET_SIGNING_STORE_PASSWORD | Keystore password |
| Secret | CABINET_SIGNING_KEY_ALIAS | Signing key alias |
| Secret | CABINET_SIGNING_KEY_PASSWORD | Signing key password |
| Variable | CABINET_SIGNER_SHA256 | Public SHA-256 digest of the intended signing certificate (64 hex digits, optional colon separators) |

Configure under Repository Settings → Secrets and variables → Actions. Never paste private keys/passwords into chat, commit them or include them in artifacts. If the original installed APK's key is available, use that exact key and fingerprint. A new signing identity cannot normally upgrade a different-signed existing app. If the original signing key cannot be recovered, keep the installed app, export and independently verify a complete backup first; only then plan an intentional migration with the user's approval.

CI builds both debug and unsigned release variants, verifies signing and rejection of an incorrect certificate using an isolated disposable test key, then signs the release with the configured owner key if present. The test key and test APK are never uploaded. Partial signing configuration fails closed; the stable certificate must match the configured pin, and the APK must be non-debuggable with the correct app ID and versionCode. The stable artifact contains the APK, public certificate fingerprint, permissions, native plugin list, package/version metadata, checksum and installation instructions, never the key. This is private sideloading, not Play Store publication.

Before updating on the phone, export and verify a complete backup. Obtain the currently installed base APK (for example, inspect `adb shell pm path com.jungssunkim.whiskycabinet` and use `adb pull` on the reported base APK path). Then run the read-only preflight:

```sh
bash scripts/check-android-upgrade.sh current-installed-base.apk cabinet-stable.apk
```

This verifies both APK signatures, exact app ID, single signer certificate equality and non-decreasing versionCode. A mismatch is a hard failure, not an instruction to uninstall. It does not install anything or verify database migration on a physical phone. Check the distribution SHA-256 separately and export/verify the backup. With matching signing identity and a non-decreasing versionCode, use `adb install -r cabinet-stable.apk` or Android's normal update installer; never uninstall to bypass a signature mismatch. Reopen and verify bottle count, photos, notes and backups. The actual S24 Ultra acceptance test remains outstanding until performed on the device.

## Android 16 emulator gate

Every successful Android APK build runs the API 36 emulator gate, including changes outside OCR code. A successful compile alone is not a verified APK. The native-smoke job must also succeed. It installs the debug APK, verifies the runtime Camera/Filesystem/Share plugins, launches/cancels the Android camera and gallery activities through both the primary controls and directly tappable file inputs, exercises the real system Back action, injects synthetic front/rear photos into the same direct gallery inputs, registers a bottle, replaces the same-version APK with adb install -r and verifies the saved photo survives. This is an emulator test, not proof of physical camera exposure, S24 Ultra compatibility or an owner-signed version upgrade. No emulator user data or keys are uploaded, only transient test logs/screenshots.
## On-device label recognition

The generated Android app registers LabelText before Capacitor initializes. Bundled ML Kit Latin, Korean, Japanese and Chinese text models (16.0.1) operate on bounded image data, without sending the label photo to an OCR server. The web/Tesseract fallback can require an internet connection to download language models. A synthetic wine-label emulator test invokes the actual native plugin. The OCR result is an editable draft, not product authentication. The bundled models increase APK size; check CI and physical-device performance before distribution.

## OCR correction and paired reading

The scan view supports optional, bounded fine-angle correction, symmetric trapezoid width correction, cylindrical edge expansion and local illumination balancing. The stored bottle photo is not changed. Preview and adjust manually; this is not automatic perspective detection and cannot recover clipped or saturated highlights. Android automatic character-model comparison is optional: it tries Latin first, then Korean, Japanese and Simplified Chinese models when needed, with a 25-second native comparison budget. It selects based on recognized script and structured label evidence, not guaranteed language identification. Two photos can be read sequentially with a single action; cancel preserves completed text, and resume reads only missing sides. Existing corrected text is never silently replaced.

## Private real-photo OCR benchmark

Keep your own photos and manifest under the gitignored `ocr-local-private/` directory or outside the repository. Start `npm run dev -- --host 127.0.0.1`, then run `node qa/local-photo-ocr-benchmark.cjs ocr-local-private/manifest.json`. The manifest is an array of `{id,photo,side,language,expected,crop?,correction?}` entries, with relative image paths and independently confirmed expected label fields. Example: `[{"id":"wine-1","photo":"front.jpg","side":"front","language":"eng","expected":{"vintage":2024,"ingredients":"Cabernet Sauvignon"},"correction":{"localLight":true}}]`. It compares the browser OCR baseline with optional corrections; reports per-field match/mismatch and decode/preprocessing/OCR times without including image contents, paths or raw text. Tesseract can download its model from its existing CDNs. This is not the Android native ML Kit benchmark, and no personal photos belong in CI or GitHub. The UI also provides top-brand and lower-label crop presets with explicit insertion into existing OCR text.

### OCR resource lifetime

The Android plugin retains at most one recognizer for 30 seconds of idle time. Latin languages share the same model, and changing script closes the previous model. Activity destruction releases the idle model; active inference releases its bitmap before completing the JS call. The app computes the contrast-enhanced retry image only when an engine needs it, and memoizes it for the current request. Native smoke tests verify reuse and timings without requiring a device-specific speed threshold.

Focused upper/lower OCR crops use block segmentation first in the browser fallback, with sparse segmentation as the retry. The optional photo quality check samples the selected region to provide size, brightness and contrast guidance; it does not infer actual OCR accuracy, focus or glare from brightness alone.

The crop controls may retain a narrow vertical band of at least 15% of the recognition source. The optional footer preset focuses on small bottom label text; it may miss the desired region on a differently framed photo, so adjust the crop visually. Narrow crops cannot restore detail lost in the original image. Numeric label conflicts are displayed rather than resolved using catalog defaults.


## Collection list and storage diagnostics

The default wood shelf remains unchanged. The list view shows the active bottle's recorded remaining ml, quantity, and purchase price; filters combine with category, search and sorting. Missing opening information is not treated as proof that a bottle is sealed. The direct remaining-volume field accepts an integer between zero and bottle capacity, preserves quantity/status/opening date, and does not auto-finish the bottle.

Backup → 저장공간 점검 → 저장 상태 확인 estimates the current portable JSON file size, validates the same format used by export, and reports current/previous Android snapshots, independent photo references, preserved original count and estimated photo migration capacity. These results are a diagnostic, not an external backup.

### Android photo migration and recovery

Android now persists compact version-2 metadata snapshots when a record contains photos. The image bytes live as immutable blobs in the separate `cabinet-photo-v1` database. References contain a full SHA-256 digest; the manifest also has a count and digest so a missing or changed link is detected. Identical images reuse stored bytes. When reading, the app rehydrates and verifies every referenced photo before returning the usual version-1 domain records. Portable JSON still includes inline photos (20 MiB / 1,000 bottles). It uses version 1 for classic records and version 2 when purchase price history is present, so older apps reject that file rather than silently stripping history. Both versions import in the current app. Android writes large export files to cache in bounded 128 Ki UTF-16 code unit chunks without splitting surrogate pairs, then opens the share sheet only after all chunks succeed and the native file byte count matches. A failed export does not change any cabinet snapshot; an incomplete cache file may remain, but is not shared. Older APKs reject version-2 backups and may reject backups above 10 MiB. Export a separate backup before upgrading; do not downgrade into a split snapshot. Web browsers still depend on localStorage quota.

Existing version-1 inline snapshots still open without migration on launch. New photo saves and ordinary edits publish the new format after copying and verifying blobs. For a legacy snapshot, Backup → 저장공간 점검 → 저장 상태 확인 → 사진 분리 저장 적용 performs an explicit migration without changing bottle content or rotating the previous snapshot. Export an external backup first and acknowledge the confirmation. The original inline snapshot is archived, and an export button is available after the storage check.

The metadata change, previous-snapshot rotation (on an ordinary save), and archive write are atomic within IndexedDB. Blob staging happens first; the metadata transaction rechecks unchanged current/previous records, so interrupted or competing writes cannot publish unverified references. Abandoned blobs or archived originals are intentionally retained; there is no automatic garbage collection, and storage usage may initially increase. Missing or altered blobs block normal storage operations. Explicit restore from a verified backup may create an alternate immutable blob while keeping the corrupted one; an unreadable previous snapshot is archived before establishing a usable recovery checkpoint. A healthy previous snapshot is retained. Keep backups before APK updates: older builds cannot read the on-device version-2 format.

This is storage separation, not an increased backup limit. Larger portable backups and safe cleanup of unreferenced blobs still need a separate design and verified physical-device testing.

## Safe unused-photo cleanup

The backup storage screen can preview and explicitly remove only unreferenced, verified primary content-addressed photo blobs. It takes an exclusive origin-wide Web Lock; snapshot reads/writes take shared locks, with metadata compare-and-swap still protecting concurrent writes. Current, previous and all recognized preserved snapshots must be readable and exportable. Unknown records and unreadable recovery archives stop cleanup. Random legacy keys, alternate recovery blobs and unverified bytes are retained. The confirmed candidate set is recalculated under the exclusive lock before one deletion transaction. No automatic deletion runs, and no archived snapshot or linked photo is removed. If Web Locks are unavailable, the app can still save but cleanup is disabled by the safety gate. A separate externally stored backup is required before confirming. The Android emulator smoke test seeds one synthetic orphan and checks actual deletion and preservation of the referenced photo digest.

## S24 Ultra: physical-device release checklist

The CI emulator is not a Galaxy S24 Ultra. No physical-device pass is implied by a successful build. Verify the following with the user's connected phone and a verified external backup.

1. Download the **stable** APK artifact (not a debug APK); verify its provided SHA-256 checksum. If no stable artifact is available, stop instead of uninstalling an older app.
2. On a PC with Android SDK platform/build tools, enable USB debugging on the phone only if desired, connect it, and run `adb devices`. Select the serial explicitly. Use the owner's pinned *public certificate fingerprint*, never a private key or password in chat.
3. In this repository run:
   ```bash
   CABINET_SIGNER_SHA256=<public-certificate-sha256> bash scripts/check-connected-android.sh <adb-serial> /path/to/cabinet-stable.apk
   ```
   This reads model/Android version and pulls only the installed APK into a temporary folder, verifies both APK signatures, app ID, matching pinned certificate, a higher candidate versionCode and a non-debuggable candidate, then removes the temporary APK. No installation or application data access occurs. A missing or split installation, mismatch or downgrade stops the check.
4. Only after a verified external backup and successful read-only preflight, the owner may install the stable APK as an **update**, not uninstall/reinstall. Check the original bottle count, original photos, purchase history and notes after relaunch.
5. Physical test cases: camera allow/deny/cancel; front/rear photo gallery, HEIC/JPEG and rotation; English/Korean/Japanese/Chinese label review; scan/save and app force-stop/reopen; duplicate choice (cancel, add quantity, separate bottle), remaining volume and completed bottle; tasting 30/90-day filters; 20 MiB bounded backup, real Android Share chooser and file restore preview; storage diagnostics and confirmed orphan cleanup using a disposable test collection; airplane-mode registration, screen rotation/back, accessibility/touch targets. Do not deliberately corrupt or delete the owner's real data.
6. Record pass/fail, model, Android and app version, screenshots only where needed without personal information. Stop on data loss, mismatched signer or backup failure. Do not mark the S24 Ultra acceptance test passed until performed on the actual device.
