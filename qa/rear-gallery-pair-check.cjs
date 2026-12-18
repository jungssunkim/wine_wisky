const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
const rearInput = source.match(/<input hidden ref=\{backAlbum\}[^\n]+/);
assert.ok(rearInput, "rear gallery picker must exist");
assert.match(rearInput[0], /accept="image\/\*,\.heic,\.heif" multiple/, "rear picker should allow a two-photo selection");
assert.match(rearInput[0], /files\.length === 2\) void selectPhotoPair\(files\[0\], files\[1\]\)/, "two selected images must be prepared atomically as a front/back pair");
assert.match(rearInput[0], /files\.length === 1\) void selectPhoto\(files\[0\], "back"\)/, "one selected image must still replace only the rear photo");
assert.match(rearInput[0], /files\.length > 2\) setError/, "reject ambiguous selections above two");
assert.match(source, /Promise\.all\(\[prepareLabelPhoto\(front\), prepareLabelPhoto\(rear\)\]\)/, "both images must be validated before either changes");
const pairHandler = source.slice(source.indexOf("async function selectPhotoPair("), source.indexOf("async function selectPhoto("));
assert.match(pairHandler, /setNativeFallback\(undefined\)/, "a new pair selection must dismiss stale native retry controls");
assert.ok(pairHandler.indexOf("setNativeFallback(undefined)") < pairHandler.indexOf("Promise.all([prepareLabelPhoto(front), prepareLabelPhoto(rear)])"), "native fallback must clear before pair decoding");
assert.ok(pairHandler.indexOf("Promise.all([prepareLabelPhoto(front), prepareLabelPhoto(rear)])") < pairHandler.indexOf("setPhoto(first.photo)"), "failed second image must preserve previously selected photos");

assert.match(source, /if \(files\.length === 2\) \{[\s\S]*?selectPhotoPair\(files\[0\], files\[1\]\)/, "two dropped photos on either target must register as a pair");
const dropHandler = source.slice(source.indexOf("function dropLabelPhoto("), source.indexOf("function allowLabelDrop("));
assert.match(dropHandler, /files\.length !== event\.dataTransfer\.files\.length/, "mixed file drops must not silently discard non-image attachments");
assert.match(dropHandler, /사진 이외의 파일이 포함되어 있어요/, "mixed drops must explain how to retry");
assert.ok(dropHandler.indexOf("files.length !== event.dataTransfer.files.length") < dropHandler.indexOf("selectPhotoPair(files[0], files[1])"), "mixed-drop rejection must precede registration");
assert.match(source, /if \(images\.length === 2\) \{[\s\S]*?selectPhotoPair\(images\[0\], images\[1\]\)/, "two pasted photos on either target must register as a pair");
assert.doesNotMatch(source, /(?:files|images)\.length === 2 && side === "front"/, "rear drop and paste must not reject a valid photo pair");
assert.equal((source.match(/function swapLabelSides\(\)/g) || []).length, 1, "only one swap handler may exist (TypeScript TS2393 regression)");
assert.match(source, /function swapLabelSides\(\) \{[\s\S]*?if \(!photo \|\| !backPhoto \|\| busy\) return;/, "swap must require two photos and no pending operation");
assert.match(source, /setPhoto\(backPhoto\);[\s\S]*?setBackPhoto\(previousFront\)/, "swap must exchange both photos");
assert.match(source, /ocrSource\.current = backOcrSource\.current;[\s\S]*?backOcrSource\.current = previousFrontOcr;/, "swap must preserve each photo's OCR source");
assert.match(source, /setText\(backText\);[\s\S]*?setBackText\(previousText\)/, "swap must preserve each photo's recognized text");
assert.match(source, /onClick=\{swapLabelSides\}>앞면·뒷면 사진 바꾸기<\/button>/, "swap must be accessible in the scan UI");
assert.match(source, /setQuery\(backText\.trim\(\)\)/, "swap must refresh query from the new front OCR text");
for (const ref of ["camera", "album", "backCamera", "backAlbum"]) {
  const input = source.match(new RegExp('<input hidden ref=\\{' + ref + '\\}[^\\n]+'));
  assert.ok(input, ref + " photo input must exist");
  assert.match(input[0], /accept="image\/\*,\.heic,\.heif"/, ref + " must offer HEIC and HEIF images to Android document providers");
}
// Android file chooser cancellation must preserve both photos and OCR drafts.
assert.match(source, /function onPickerCancel\(\)/, "picker cancellation handler exists");
const cancelHandler = source.slice(source.indexOf("function onPickerCancel()"), source.indexOf("function openFilePicker("));
assert.match(cancelHandler, /setMessage\("사진 선택을 취소했어요/, "cancellation reports a friendly status");
assert.doesNotMatch(cancelHandler, /setPhoto\(|setBackPhoto\(|setText\(|setBackText\(|ocrSource\.current\s*=|backOcrSource\.current\s*=/, "cancellation must preserve both labels and OCR drafts");
assert.match(source, /\[camera\.current, album\.current, backCamera\.current, backAlbum\.current\]/, "all four pickers must register cancel listeners");
assert.match(source, /input\.addEventListener\("cancel", onCancel\)/, "native cancel event is registered");
assert.match(source, /input\.removeEventListener\("cancel", onCancel\)/, "native cancel listener is cleaned up");
assert.doesNotMatch(source, /onCancel=\{onPickerCancel\}/, "unsupported React input onCancel prop must not break TypeScript build");
const pasteHandler = source.slice(source.indexOf("function pasteLabelPhoto("), source.indexOf("function pickPhoto("));
assert.match(pasteHandler, /primaryAttachments\.length > candidates\.length/, "mixed clipboard attachments must be rejected");
assert.match(pasteHandler, /사진 이외의 첨부파일이 포함되어 있어요/, "mixed clipboard rejection must explain retry");
assert.ok(pasteHandler.indexOf("primaryAttachments.length > candidates.length") < pasteHandler.indexOf("selectPhotoPair(images[0], images[1])"), "clipboard validation must run before either photo is registered");
assert.match(pasteHandler, /primaryImages\.length \? primaryImages : itemFiles\.filter\(isImageCandidate\)/, "provider placeholder fallback must remain available");
console.log("Rear gallery, drop and paste pair registration regression checks passed");
