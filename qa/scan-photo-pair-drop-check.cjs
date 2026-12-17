const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
const drop = source.slice(source.indexOf("function dropLabelPhoto("), source.indexOf("function allowLabelDrop("));
const pair = source.slice(source.indexOf("async function selectPhotoPair("), source.indexOf("async function selectPhoto(", source.indexOf("async function selectPhotoPair(")));
assert.match(drop, /files\.length === 2 && side === "front"/, "two-photo drop should be available only for front target");
assert.match(drop, /selectPhotoPair\(files\[0\], files\[1\]\)/, "drop order should determine front/rear");
assert.match(drop, /files\.length !== 1/, "other counts should remain rejected");
assert.match(pair, /Promise\.all\(\[prepareLabelPhoto\(front\), prepareLabelPhoto\(rear\)\]\)/, "both photos must validate before either is stored");
const validate = pair.indexOf("await Promise.all(");
for (const setter of ["setPhoto(first.photo)", "setBackPhoto(second.photo)", "setText(\"\")", "setBackText(\"\")"]) {
  assert.ok(pair.indexOf(setter) > validate, setter + " must happen after both validations");
}
assert.match(pair, /if \(token !== generation\.current\) return;/, "ignore stale results");
assert.match(pair, /if \(token === generation\.current\) setError/, "report invalid pair without discarding previous photos");
assert.match(pair, /setBackOpen\(true\)/, "reveal newly added rear photo");

// Android's system gallery can return one or two files; a pair must share the
// same atomic validation path as drag/drop, not overwrite the first image.
const gallery = source.match(/<input hidden ref=\{album\}[^\n]+/)?.[0] ?? "";
assert.match(gallery, /multiple/, "gallery must allow two-photo selection");
assert.match(gallery, /files\.length === 2/, "two selected photos must be recognized");
assert.match(gallery, /selectPhotoPair\(files\[0\], files\[1\]\)/, "gallery must preserve front/rear order");
assert.match(gallery, /files\.length === 1/, "single gallery selection must remain supported");
assert.match(gallery, /selectPhoto\(files\[0\]\)/, "single selection must use the original import path");
assert.match(gallery, /files\.length > 2/, "more than two images must be rejected");
assert.match(gallery, /e\.target\.value = ""/, "reselecting the same image must work");
console.log("front/rear gallery and drop atomic checks passed");


// On a packaged Android APK the primary camera/gallery buttons must invoke
// the native plugin. A missing plugin must retain a synchronous file chooser,
// while an asynchronous native failure offers a fresh-tap fallback.
const bridge = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
const picker = source.slice(source.indexOf("function pickPhoto("), source.indexOf("async function tryNativePhoto("));
const nativePicker = source.slice(source.indexOf("async function tryNativePhoto("), source.indexOf("async function selectPhotoPair("));
assert.match(bridge, /export function hasInstalledNativeCamera\(\)/, "native availability must have a dedicated check");
assert.match(bridge, /isPluginAvailable\?\.\("Camera"\)===true/, "a JS proxy must not be mistaken for a packaged Camera plugin");
assert.match(picker, /if \(hasInstalledNativeCamera\(\)\)/, "primary actions should prefer installed native Camera");
assert.match(picker, /tryNativePhoto\(source\)/, "native camera and gallery must share the validated import path");
assert.match(picker, /openFilePicker\(\(source===\"CAMERA\"\?camera:album\)\.current\)/, "missing native plugin must synchronously open the system chooser");
assert.match(nativePicker, /setNativeFallback\(\{source,side\}\)/, "native failures must offer a new-tap fallback");
assert.match(nativePicker, /if \(file\) await selectPhoto\(file, side\)/, "native photos must reach the existing registration pipeline");
console.log("Android native-first capture/gallery with safe system-picker fallback checks passed");
