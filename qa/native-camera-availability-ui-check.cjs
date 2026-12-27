const assert = require("node:assert/strict");
const fs = require("node:fs");
const editor = fs.readFileSync("src/components/BottleEditor.tsx", "utf8");
const bridge = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
assert.match(editor, /import\s*\{[^}]*hasInstalledNativeCamera[^}]*\}\s*from\s*["']\.\.\/lib\/nativeBridge["']/);
assert.match(editor, /\{isNativeAndroid\(\)\s*&&\s*hasInstalledNativeCamera\(\)\s*&&\s*<>/);
assert.doesNotMatch(editor, /hasNativeCameraBridge\(\)/);
assert.match(bridge, /export function hasInstalledNativeCamera\(\)\{return isNativeAndroid\(\) && cap\(\)\?\.isPluginAvailable\?\.\("Camera"\)===true;\}/);
assert.match(editor, /onClick=\{\(\) => \{ if \(isNativeAndroid\(\) && hasInstalledNativeCamera\(\)\) void retryNativePhoto\("CAMERA"\); else pickPhoto\("CAMERA"\); \}\}/);
assert.match(editor, /onClick=\{\(\) => \{ if \(isNativeAndroid\(\) && hasInstalledNativeCamera\(\)\) void retryNativePhoto\("PHOTOS"\); else pickPhoto\("PHOTOS"\); \}\}/);
// A directly tappable gallery file input must remain available on Android even
// when the Camera plugin is installed but fails to launch. This path does not
// depend on a JavaScript input.click() gesture or a native plugin promise.
const picker = fs.readFileSync("src/components/SystemPhotoPicker.tsx", "utf8");
assert.match(editor, /<SystemPhotoPicker[^>]*inputLabel="안드로이드 기본 카메라 촬영" capture disabled=\{busy \|\| saving\}/);
assert.match(editor, /<SystemPhotoPicker[^>]*inputLabel="안드로이드 기본 갤러리 사진 선택" disabled=\{busy \|\| saving\}/);
assert.match(picker, /<input ref=\{input\} type="file"/);
assert.doesNotMatch(picker, /\.click\(/, "direct picker must not invoke synthetic click");
assert.match(editor, /async function selectPhoto\(file\?: File\) \{\s*if \(busy \|\| savingRef\.current\) return;/);
assert.match(editor, /if \(request\.current === token\) \{setReplacedPhoto[^\n]+setFallbackSource\(undefined\);\}/);
console.log("Android camera native availability and system picker fallback PASS");
