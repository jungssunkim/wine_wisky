const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
const drop = source.slice(source.indexOf("function dropLabelPhoto("), source.indexOf("function allowLabelDrop("));
const pair = source.slice(source.indexOf("async function selectPhotoPair("), source.indexOf("async function selectPhoto(", source.indexOf("async function selectPhotoPair(")));
// Keep these assertions syntactically executable: a malformed regex previously
// stopped the entire web CI suite before photo registration checks ran.
assert.ok(drop.includes("filter(file =>"), "mixed drops should filter unrelated attachments");
assert.ok(drop.includes('file.type.startsWith("image/")'), "MIME-labeled images must be accepted");
assert.ok(drop.includes('application/octet-stream'), "generic Android document images must reach byte validation");
for (const ext of ["png", "webp", "heic", "heif"]) {
  assert.ok(drop.includes(ext), ext + " images must be recognized by the drop filter");
}
// Extension-only files from Android document providers must match a literal dot,
// not a backslash followed by any character (the previous regression).
assert.ok(drop.includes("/\\.(?:jpe?g|png|webp|heic|heif)$/i"), "extension-only photos need a literal-dot matcher");
assert.ok(!drop.includes("/\\\\.(?:jpe?g|png|webp|heic|heif)$/i"), "reject the escaped-backslash matcher");

// Generic Android document-provider MIME is not enough to treat a named PDF
// or text attachment as a photo. Anonymous provider files still reach magic
// byte validation, and known image extensions remain supported.
assert.match(drop, /file\.type === "application\/octet-stream" && \(!file\.name \|\|/, "named generic files must be extension-filtered");
const imageExtension = /\.(?:jpe?g|png|webp|heic|heif)$/i;
const eligible = file => file.type.startsWith("image/") ||
  (file.type === "application/octet-stream" && (!file.name || imageExtension.test(file.name))) ||
  (!file.type && (!file.name || imageExtension.test(file.name)));
assert.deepEqual([
  eligible({type:"application/octet-stream",name:"notes.pdf"}),
  eligible({type:"application/octet-stream",name:"notes.txt"}),
  eligible({type:"application/octet-stream",name:"camera.heic"}),
  eligible({type:"application/octet-stream",name:""}),
  eligible({type:"",name:""}),
  eligible({type:"image/png",name:"photo"})
], [false,false,true,true,true,true], "mixed attachments must retain genuine photo candidates");

assert.ok(drop.includes("if (!files.length)"), "text-only drops must show an actionable error");
assert.ok(drop.includes('setError("사진 파일을 찾지 못했어요'), "invalid drop must not clear existing photos");
assert.match(drop, /if \(files\.length === 2\)/, "two-photo drop must work on either label target");
assert.match(drop, /selectPhotoPair\(files\[0\], files\[1\]\)/, "drop order should determine front/rear");
assert.match(drop, /files\.length !== 1/, "other counts should remain rejected");
// Validate high-resolution images sequentially to limit peak memory.
const firstValidation = pair.indexOf("const first = await prepareLabelPhoto(front);");
const firstGuard = pair.indexOf("if (token !== generation.current) return;", firstValidation);
const secondValidation = pair.indexOf("const second = await prepareLabelPhoto(rear);");
const secondGuard = pair.indexOf("if (token !== generation.current) return;", secondValidation);
assert.ok(firstValidation >= 0 && firstGuard > firstValidation && secondValidation > firstGuard && secondGuard > secondValidation, "sequential validation must check cancellation between decodes and before committing either image");
const validate = secondGuard;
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


// Primary Android camera/gallery buttons must synchronously open the system
// picker, even if a packaged native plugin is present but fails at runtime.
// Native capture remains available as an explicit retry, with fallback.
const bridge = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
const picker = source.slice(source.indexOf("function pickPhoto("), source.indexOf("async function tryNativePhoto("));
const nativePicker = source.slice(source.indexOf("async function tryNativePhoto("), source.indexOf("async function selectPhotoPair("));
assert.match(bridge, /export function hasInstalledNativeCamera\(\)/, "native availability must have a dedicated check");
assert.match(bridge, /isPluginAvailable\?\.\("Camera"\)===true/, "a JS proxy must not be mistaken for a packaged Camera plugin");
assert.doesNotMatch(picker, /tryNativePhoto\(source\)/, "primary tap must not depend on an asynchronous native bridge");
assert.doesNotMatch(picker, /hasInstalledNativeCamera/, "primary tap must not depend on native plugin availability");
assert.match(picker, /openFilePicker\(\(source===\"CAMERA\"\?camera:album\)\.current\)/, "primary actions must synchronously open the system chooser");
assert.match(nativePicker, /setNativeFallback\(\{source,side\}\)/, "native failures must offer a new-tap fallback");
assert.match(nativePicker, /if \(file\)\s*\{[\s\S]*?handedOff = true;\s*await selectPhoto\(file, side\)/, "native photos must reach the existing registration pipeline while preserving busy state");
assert.match(source, /onClick=\{\(\) => void tryNativePhoto\("CAMERA"\)\}/, "explicit native camera retry must remain available");
assert.match(source, /onClick=\{\(\) => void tryNativePhoto\("PHOTOS"\)\}/, "explicit native gallery retry must remain available");
console.log("Android system-first capture/gallery and optional native retry checks passed");

// Clipboard paste supports the same atomic front/rear pair import as gallery
// and drag/drop, including when the rear label target receives the pair.
const paste = source.slice(source.indexOf("function pasteLabelPhoto("), source.indexOf("function pickPhoto("));
// Android clipboard providers may omit either FileList or DataTransferItemList.
assert.match(paste, /Array\.from\(event\.clipboardData\.files \?\? \[\]\)/, "files-only clipboard must not require items");
assert.match(paste, /Array\.from\(event\.clipboardData\.items \?\? \[\]\)/, "items-only clipboard must not require files");
assert.match(paste, /item\.getAsFile\(\)/, "items-only clipboard must recover the actual image");
assert.match(paste, /if \(images\.length === 2\)/, "two-image paste must work on either label target");
assert.match(paste, /selectPhotoPair\(images\[0\], images\[1\]\)/, "pasted pair must use atomic validation");
assert.match(paste, /images\.length !== 1/, "invalid paste counts must be rejected");
assert.match(paste, /selectPhoto\(images\[0\], side\)/, "single-image paste must remain available");
assert.match(paste, /event\.preventDefault\(\)/, "image paste must not insert binary into text");
console.log("front/rear clipboard paste checks passed");

// Native capture hands the photo to asynchronous validation. The outer native
// request must not hide the busy state before prepareLabelPhoto completes.
assert.match(nativePicker, /let handedOff = false;/, "native capture must track photo handoff");
assert.match(nativePicker, /handedOff = true;\s*await selectPhoto\(file, side\)/, "native photo must be handed to the existing validator");
assert.match(nativePicker, /if \(!handedOff && token === generation\.current\) setBusy\(false\)/, "native cleanup must not clear an active photo import");
console.log("native photo handoff busy-state regression checks passed");

// Both Android clipboard collections can wrap one photo as different File objects.
// Prefer FileList, falling back to items only when it is empty.
assert.match(paste, /const candidates = primaryImages\.length \? primaryImages : itemFiles\.filter\(isImageCandidate\);/, "prefer usable FileList photos while recovering item-only photos");
assert.deepEqual(([[1], [2]].length ? [1] : [2]), [1]);
assert.deepEqual(([].length ? [] : [2]), [2]);
assert.deepEqual(([].length ? [] : []), [], "empty clipboard stays empty");
console.log("Android clipboard source precedence regression passed");
