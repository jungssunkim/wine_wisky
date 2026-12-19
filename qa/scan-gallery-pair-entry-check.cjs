const assert = require("node:assert/strict");
const fs = require("node:fs");
const scan = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");

// The Android system gallery must be reachable directly from a tap, even when
// the Capacitor Camera plugin is absent or throws.
assert.match(scan, /앞면·뒷면 사진 2장 선택<\/button>/);
assert.match(scan, /onClick=\{\(\) => openFilePicker\(album\.current\)\}><ImagePlus size=\{18\} \/>앞면·뒷면 사진 2장 선택/);
assert.match(scan, /ref=\{album\}[^\n]*multiple onChange=/);
assert.match(scan, /files\.length === 2\) void selectPhotoPair\(files\[0\], files\[1\]\)/);
assert.match(scan, /files\.length === 1\) void selectPhoto\(files\[0\]\)/);
assert.match(scan, /files\.length > 2\) setError\("앞면·뒷면 사진은 최대 두 장까지 선택해 주세요\."/);
assert.match(scan, /두 사진 모두 확인된 뒤 적용하며 기존 사진은 실패 시 유지됩니다/);
// Keep the two-photo transaction and its cancellation guard intact.
assert.match(scan, /async function selectPhotoPair\(front: File, rear: File\)/);
assert.match(scan, /const token = \+\+generation\.current/);
console.log("scan gallery pair entry point: OK");
