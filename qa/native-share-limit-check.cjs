const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
// Both valid JSON backup and raw recovery exports use the same 20MB byte cap.
// The user-facing error must agree with the actual accepted size.
assert.match(source, /if\(new Blob\(\[contents\]\)\.size>20\*1024\*1024\)throw new Error\("20MB 이하의 백업 파일만 공유할 수 있어요\."\)/);
assert.match(source, /if\(new Blob\(\[contents\]\)\.size>20\*1024\*1024\)throw new Error\("20MB 이하의 복구 원본만 공유할 수 있어요\."\)/);
assert.doesNotMatch(source, /10MB 이하의 (백업 파일|복구 원본)만 공유/);
console.log("Android backup and recovery share limits PASS");
