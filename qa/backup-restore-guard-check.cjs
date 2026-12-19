const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/BackupPage.tsx", "utf8");
assert.match(source, /const restoreInFlight = useRef\(false\)/);
assert.match(source, /if \(importInFlight\.current \|\| restoreInFlight\.current \|\| exportInFlight\.current \|\| busy\) return;\s*restoreInFlight\.current = true;/);
// Restoring must invalidate any still-pending file read before state changes.
assert.match(source, /restoreInFlight\.current = true;\s*\/\/ Invalidate any pending asynchronous file read before changing the cabinet\.\s*request\.current \+= 1;/);
assert.match(source, /finally \{ restoreInFlight\.current = false; setBusy\(false\); \}/);
assert.match(source, /disabled=\{busy \|\| tooMany/);
assert.match(source, /disabled=\{busy\} onClick=\{\(\) => \{ setPending\(null\); setConfirmed\(false\); setError\(""\); \}\}>복원 취소/);
assert.match(source, /catch \(e\) \{\s*setError\(e instanceof Error \? e.message/);
console.log("backup restore synchronous guard PASS");
