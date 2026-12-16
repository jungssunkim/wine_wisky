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

// Android WebView can supply a non-image placeholder in files and the actual
// image in items; neither source may mask the other.
assert.match(source, /new Set\(\[\.\.\.files, \.\.\.itemFiles\]\)/, "clipboard files and items must be combined and deduplicated");

// Generic binary MIME from Android providers must reach byte-signature validation.
assert.match(handler, /file\.type === "application\/octet-stream"/, "generic Android clipboard photos must be considered");
assert.match(handler, /selectPhoto\(images\[0\], side\)/, "generic binary data must still use the validated photo pipeline");
