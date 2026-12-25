const fs = require("node:fs");
const assert = require("node:assert/strict");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
assert.match(source, /const \[removedFront, setRemovedFront\] = useState/);
assert.match(source, /setRemovedFront\(\{photo,ocr:ocrSource\.current,text,query,backPhoto,backOcr:backOcrSource\.current,backText,backOpen,crop:\{\.\.\.crop\},searched\}\)/);
assert.match(source, /사진 제거 취소 · 라벨 정보 복원/);
for (const restore of ["setPhoto(removedFront.photo)", "ocrSource.current=removedFront.ocr", "setText(removedFront.text)", "setQuery(removedFront.query)", "setBackPhoto(removedFront.backPhoto)", "backOcrSource.current=removedFront.backOcr", "setBackText(removedFront.backText)", "setBackOpen(removedFront.backOpen)", "setCrop(removedFront.crop)", "setSearched(removedFront.searched)"]) assert.ok(source.includes(restore), "missing restore: " + restore);
assert.match(source, /setRemovedFront\(undefined\);\s*ocrSource\.current = prepared\.ocrSource/);
console.log("Scan front removal undo guards OK");
