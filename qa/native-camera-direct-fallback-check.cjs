const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
const bridge = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
const handler = source.match(/async function tryNativePhoto\([\s\S]*?\n  async function selectPhoto\(/)?.[0];
assert.ok(handler, "native camera handler must exist");
const guard = handler.indexOf("if (!hasNativeCameraBridge())");
const awaitNative = handler.indexOf("await nativePhoto(source)");
assert.ok(guard >= 0 && guard < awaitNative, "missing plugin must be handled before awaiting native camera");
assert.match(handler.slice(guard, awaitNative), /openFilePicker\(input\.current\)/, "fallback must open from original user gesture");
assert.match(handler.slice(guard, awaitNative), /side === "back"/, "rear label needs its own fallback");
assert.match(handler.slice(guard, awaitNative), /source === "CAMERA" \? backCamera : backAlbum/, "rear capture and gallery inputs must stay separate");
assert.match(handler.slice(guard, awaitNative), /source === "CAMERA" \? camera : album/, "front capture and gallery inputs must stay separate");
assert.match(handler.slice(guard, awaitNative), /return;/, "missing native bridge must not also invoke plugin");
assert.match(bridge, /export function hasNativeCameraBridge\(/);
assert.match(source, /function openFilePicker\(input: HTMLInputElement \| null\)/);
assert.match(source, /input\.value = "";\s*input\.click\(\)/, "file picker must reset and open synchronously");
assert.match(source, /카메라 없이 직접 등록하기/, "manual registration remains available when camera is unavailable");
assert.match(source, /disabled=\{busy\} onClick=\{\(\) => choose\(\)\}/, "manual registration must open the existing editor");
for (const input of ["camera", "album", "backCamera", "backAlbum"]) {
  assert.match(source, new RegExp("ref=\\{" + input + "\\}"), input + " picker must exist");
}
console.log("native missing-camera direct picker fallback PASS");
