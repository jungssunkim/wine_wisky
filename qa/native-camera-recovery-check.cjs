const fs = require("node:fs");
const assert = require("node:assert/strict");
const scan = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
assert.match(scan, /setNativeFallback\(\{source,side\}\)/, "native failures must expose recovery");
assert.match(scan, /nativeFallback && <button/, "recovery must be an actionable button");
assert.match(scan, /const input = side === "back" \? \(source === "CAMERA" \? backCamera : backAlbum\) : \(source === "CAMERA" \? camera : album\)/, "recovery must preserve front and back camera/gallery routing");
assert.match(scan, /openFilePicker\(input\.current\)/, "picker must open synchronously on the new tap");
assert.match(scan, /setNativeFallback\(undefined\);\s*setError\(""\); setBusy\(true\)/, "new attempts must clear stale recovery");
console.log("native camera recovery check passed");
