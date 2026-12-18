const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
const start = source.indexOf("function pasteLabelPhoto(");
const end = source.indexOf("function pickPhoto(", start);
assert.ok(start >= 0 && end > start, "clipboard handler must exist");
const handler = source.slice(start, end);
assert.match(handler, /if \(busy\) return;/, "paste must not interrupt processing");
assert.match(handler, /clipboardData\.files/, "paste must read clipboard files");
assert.match(handler, /clipboardData\.items/, "item-only clipboard images must be supported");
assert.match(handler, /getAsFile\(\)/, "clipboard item must be converted to File");
assert.match(handler, /images\.length !== 1/, "multiple pasted photos must be rejected");
assert.match(handler, /file\.type\.startsWith\("image\/"\)/, "paste must accept image MIME files");
assert.ok(handler.includes("!file.type") && handler.includes("heic|heif"), "Android clipboard photos with missing MIME must be accepted by extension");
assert.match(handler, /!file\.name/, "anonymous Android clipboard images without MIME or filename must be imported");
assert.match(handler, /!file\.type/, "anonymous clipboard fallback must only apply to missing MIME");
assert.match(handler, /prepareLabelPhoto|byte-signature validation/, "anonymous clipboard payloads must still be verified downstream");
assert.match(handler, /selectPhoto\(images\[0\], side\)/, "signature validation pipeline must receive candidate");
assert.match(handler, /if \(!images\.length\) return;/, "text paste must remain unmodified");
assert.match(handler, /event\.preventDefault\(\)/, "image paste must not insert file text");
assert.match(handler, /selectPhoto\(images\[0\], side\)/, "pasted image must use validated registration pipeline");
assert.match(source, /onPaste=\{event => pasteLabelPhoto\(event, "front"\)\} tabIndex=\{0\} role="group"/, "front paste target must be keyboard focusable and accessible");
assert.match(source, /onPaste=\{event => pasteLabelPhoto\(event, "back"\)\}/, "rear label must accept pasted photos");
assert.match(source, /onPaste=\{event => pasteLabelPhoto\(event, "back"\)\} tabIndex=\{0\}/, "rear label paste target must be keyboard focusable");
console.log("scan clipboard image registration checks passed");

// Android WebView may expose a non-image placeholder in files and the actual
// image in items. Prefer validated file candidates, then fall back to items.
assert.match(handler, /const primaryImages = files\.filter\(isImageCandidate\)/, "clipboard must filter unusable FileList placeholders");
assert.match(handler, /primaryImages\.length \? primaryImages : itemFiles\.filter\(isImageCandidate\)/, "clipboard must recover item images without duplicating file images");
const eligible = f => f.type.startsWith("image/") || (["application/octet-stream", ""].includes(f.type) && (!f.name || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(f.name)));
const choose = (files, items) => { const first=files.filter(eligible); return first.length ? first : items.filter(eligible); };
assert.deepEqual(choose([{type:"application/pdf",name:"placeholder.pdf"}],[{type:"image/jpeg",name:"label.jpg"}]).map(f=>f.name),["label.jpg"]);
assert.deepEqual(choose([{type:"image/png",name:"label.png"}],[{type:"image/png",name:"label.png"}]).map(f=>f.name),["label.png"]);
assert.deepEqual(choose([],[{type:"application/octet-stream",name:"photo.heic"}]).map(f=>f.name),["photo.heic"]);

// Generic binary MIME from Android providers must reach byte-signature validation.
assert.match(handler, /file\.type === "application\/octet-stream"/, "generic Android clipboard photos must be considered");
assert.match(handler, /selectPhoto\(images\[0\], side\)/, "generic binary data must still use the validated photo pipeline");


// Regression: a doubled backslash in the TS regex matches a backslash plus
// any character, silently rejecting normal Android clipboard filenames.
const clipboardHandler = source.slice(source.indexOf("function pasteLabelPhoto("), source.indexOf("function pickPhoto("));
const literalDot = String.raw`/\.(?:jpe?g|png|webp|heic|heif)$/i`;
const escapedBackslash = String.raw`/\\.(?:jpe?g|png|webp|heic|heif)$/i`;
assert.equal(clipboardHandler.split(literalDot).length - 1, 3, "generic and absent-MIME clipboard filtering and validation must match image extensions");
assert.ok(!clipboardHandler.includes(escapedBackslash), "clipboard image extension must not match an escaped backslash");
for (const name of ["photo.jpg", "photo.JPEG", "label.png", "bottle.webp", "image.heic", "image.heif"]) {
  assert.ok(/\.(?:jpe?g|png|webp|heic|heif)$/i.test(name), name + " must be eligible");
}
for (const name of ["document.pdf", "notes.txt", "fake.jpg.exe"]) {
  assert.ok(!/\.(?:jpe?g|png|webp|heic|heif)$/i.test(name), name + " must be rejected");
}
console.log("Android clipboard extension matcher regression passed");
