const assert = require("node:assert/strict");
const fs = require("node:fs");
const editor = fs.readFileSync("src/components/BottleEditor.tsx", "utf8");

// Photo processing, ready-to-save and empty states must be distinguishable.
// Selecting a photo must not silently imply that the bottle was persisted.
assert.match(editor, /role="status"[^>]*>\{busy \? "사진 크기를 줄이고 있어요…" : photo \?/);
assert.match(editor, /사진 준비 완료! 위 미리보기를 확인하고 아래 저장 버튼을 눌러 술과 함께 등록해 주세요/);
assert.match(editor, /사진을 바꾸거나 제거해도 저장 전까지 기존 술 정보는 변경되지 않아요/);
assert.match(editor, /사진 촬영 또는 사진 선택 버튼으로 술병 사진을 추가할 수 있어요/);
assert.match(editor, /if \(busy \|\| savingRef\.current \|\| saveDisabled \|\| cutout\) return/);
assert.match(editor, /const saved = await onSave\(/);
console.log("Bottle photo save guidance PASS");
