const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/BackupPage.tsx", "utf8");
const restore = source.slice(source.indexOf('onClick={async () => {', source.indexOf('이 내용으로 복원') - 1300));
assert.match(source, /disabled=\{busy \|\| tooMany/);
assert.match(source, /if \(busy\) return;\s*setBusy\(true\);\s*try \{/);
assert.match(source, /finally \{ setBusy\(false\); \}/);
assert.match(source, /catch \(e\) \{\s*setError\(e instanceof Error \? e.message/);
console.log("backup restore submission guard PASS");
