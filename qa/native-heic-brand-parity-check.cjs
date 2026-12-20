const assert = require("node:assert/strict");
const fs = require("node:fs");
const bridge = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
const photo = fs.readFileSync("src/lib/bottlePhoto.ts", "utf8");

// Native Camera and Android's document picker must agree on HEIC signatures.
// In particular, Galaxy images can put heic in compatible brands, while
// generic HEIF (mif1/msf1) must not be accepted as HEIC.
assert.match(bridge, /import \{ hasHeicBrand \} from "\.\/bottlePhoto"/);
assert.match(bridge, /blob\.slice\(0,4096\)\.arrayBuffer\(\)/);
assert.match(bridge, /const heic=hasHeicBrand\(header\)/);
assert.doesNotMatch(bridge, /\["heic","heix","hevc","hevx","mif1","msf1"\]/);
assert.match(photo, /const HEIC_BRANDS = new Set\(\["heic", "heix", "hevc", "hevx"\]\)/);
assert.match(photo, /if \(i === 12\) continue/);
console.log("Native Galaxy HEIC compatible-brand parity PASS");
