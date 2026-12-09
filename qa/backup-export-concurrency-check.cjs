const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/BackupPage.tsx", "utf8");
assert.match(source, /const exportInFlight = useRef\(false\)/);
assert.match(source, /async function exportData\(\) \{\s*if \(exportInFlight\.current\) return;\s*exportInFlight\.current = true;/);
assert.match(source, /finally \{ exportInFlight\.current = false; setBusy\(false\); \}/);
assert.match(source, /disabled=\{blocked \|\| busy\} onClick=\{exportData\}/);
console.log("backup export concurrent invocation guard PASS");
