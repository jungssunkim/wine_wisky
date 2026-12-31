const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/lib/bottlePhoto.ts", "utf8");

// Galaxy HEIC can fail HTMLImageElement decoding even when ImageBitmap works.
assert.match(source, /if \(!heicBrand \|\| typeof createImageBitmap !== "function"\) throw error/);
// Missing and application/octet-stream MIME must still use verified HEIC bytes.
assert.match(source, /file\.slice\(0, 4096\)\.arrayBuffer\(\)/);
assert.match(source, /const heicBrand = hasHeicBrand\(header\)/);
assert.match(source, /export function hasHeicBrand/);
// Brand verification now lives in hasHeicBrand, including compatible brands.
assert.match(source, /file\.slice\(0, 4096\)\.arrayBuffer\(\)/);
assert.doesNotMatch(source, /if \(file\.type !== "image\/heic" && file\.type !== "image\/heif"/);
assert.match(source, /bitmap = await createImageBitmap\(file\)/);
assert.match(source, /image = bitmap;\s*width = bitmap\.width;\s*height = bitmap\.height/);
assert.match(source, /context\.drawImage\(image, 0, 0, canvas\.width, canvas\.height\)/);
assert.match(source, /finally \{ bitmap\?\.close\(\); \}/);
assert.match(source, /HEIC 사진을 읽을 수 없어요\. 갤러리에서 JPG로 변환/);
// Existing validation and size limits must remain in place for both decode paths.
assert.match(source, /supportedPhotoFile\(file\)/);
assert.match(source, /width \* height > 50000000/);
assert.match(source, /URL\.revokeObjectURL\(url\)/);
console.log("HEIC ImageBitmap fallback regression checks passed");
