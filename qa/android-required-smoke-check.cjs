const assert=require('node:assert/strict');
const fs=require('node:fs');
const workflow=fs.readFileSync('.github/workflows/android.yml','utf8');
const job=workflow.slice(workflow.indexOf('\n  native-smoke:'));
assert.match(job,/^\n  native-smoke:\n    needs: debug-apk\n    runs-on:/,'Every successful APK build must run the native smoke job');
assert.doesNotMatch(job,/^    if:/m,'No conditional native smoke skip');
assert.match(job,/name: cabinet-android-debug/);
assert.match(job,/run: bash qa\/android-emulator-smoke.sh/);
assert.doesNotMatch(workflow,/native-changes|native_smoke/);

// Capacitor Camera cancellation must not be surfaced as a broken camera module.
// Android Camera.getPhoto rejects with OS-PLUG-CAMR-0006 when the user backs out.
const bridge=fs.readFileSync('src/lib/nativeBridge.ts','utf8');
assert.match(bridge,/OS-PLUG-CAMR-0006/,'Android camera cancellation code must be recognized');
assert.match(bridge,/if\(\/\^\(\?:OS-PLUG-CAMR-0006[\s\S]*?\.test\(code\)[\s\S]*?return undefined;/,'A cancelled native photo must leave the existing label unchanged');
console.log('Required Android emulator gate PASS');
