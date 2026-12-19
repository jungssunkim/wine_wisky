const assert = require("node:assert/strict");
const fs = require("node:fs");
const editor = fs.readFileSync("src/components/BottleEditor.tsx", "utf8");
const photo = fs.readFileSync("src/lib/bottlePhoto.ts", "utf8");
const drop = editor.match(/onDrop=\{e=>\{[\s\S]*?\}\}/)?.[0];
const paste = editor.match(/onPaste=\{e=>\{[\s\S]*?\}\}/)?.[0];
assert.ok(drop, "Photo drop handler must exist");
assert.ok(paste, "Photo clipboard handler must exist");
for (const [name, handler] of [["drop", drop], ["paste", paste]]) {
 if (name === "drop") {
 assert.match(handler, /files\.find\(f=>f\.type\.startsWith/, "Drop must prioritize explicitly identified image files");
 assert.match(handler, /files\.find\(f=>!f\.type\|\|f\.type==="application\/octet-stream"\)/, "Drop must also accept metadata-free files for signature validation");
} else {
 assert.match(handler, /Array\.from\(e\.clipboardData\.files\?\?\[\]\)/, "Paste must inspect all clipboard files");
 assert.match(handler, /files\.find\(f=>f\.type\.startsWith/, "Paste must prioritize image files even when text is first");
 assert.match(handler, /files\.find\(f=>!f\.type\|\|f\.type==="application\/octet-stream"\)/, "Paste must retain signature-validated metadata-free fallback");
}
 assert.match(handler, /if\(file\).*selectPhoto\(file\)/, name + " must send selected file through validation");
 assert.match(handler, /selectPhoto\(file\)/, name + " must validate the selected file");
}
assert.match(editor, /const result = await prepareBottlePhoto\(file\)/);
assert.match(photo, /await supportedPhotoFile\(file\)/, "All photo input sources must validate actual bytes");
// Provider MIME may disagree with verified bytes. A supported MIME must not
// veto a genuine JPEG/PNG/WebP/HEIC; unsupported document MIME still fails.
assert.match(photo, /if \(type && type !== "application\/octet-stream" && !supported.includes\(type\)\) return false/);
assert.match(photo, /return jpeg \|\| png \|\| webp \|\| heic/);
assert.match(photo, /const heic = hasHeicBrand\(bytes\)/, "All photo entry paths must recognize HEIC compatible brands through the shared detector");
assert.match(photo, /const heicBrand = hasHeicBrand\(header\)/, "HEIC decode fallback must use the same verified signature as input validation");
assert.match(photo, /await supportedPhotoFile\(file\)/);
const pickerAccept = "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";
assert.ok(editor.includes(`accept="image/*,${pickerAccept}" capture="environment"`), "Camera picker must accept broad image MIME and Galaxy HEIC/HEIF alongside JPEG/PNG/WebP");
assert.ok(editor.includes(`aria-label="술병 사진 파일" accept="image/*,${pickerAccept}"`), "Gallery picker must accept generic image providers alongside validated formats");
assert.match(editor, /onChange=\{e => \{ void selectPhoto\(e\.target\.files\?\.\[0\]\)/, "Both system pickers must pass files to validated photo registration");
console.log("Drag/drop and clipboard metadata-free photo validation PASS");
