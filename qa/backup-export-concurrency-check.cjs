const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/BackupPage.tsx", "utf8");
assert.match(source, /const exportInFlight = useRef\(false\)/);
assert.match(source, /async function exportData\(\) \{\s*if \(importInFlight\.current \|\| exportInFlight\.current \|\| restoreInFlight\.current\) return;\s*exportInFlight\.current = true;/);
assert.match(source, /finally \{ exportInFlight\.current = false; setBusy\(false\); \}/);
assert.match(source, /disabled=\{blocked \|\| busy\} onClick=\{exportData\}/);
// All four export paths share the same synchronous lock and release it on errors.
assert.match(source, /onExportOriginal=\{async \(key\) => \{\s*if \(importInFlight\.current \|\| exportInFlight\.current \|\| restoreInFlight\.current\) throw new Error/);
assert.equal((source.match(/if\s*\(importInFlight\.current\s*\|\|\s*exportInFlight\.current\s*\|\|\s*restoreInFlight\.current\)\s*return;/g) || []).length, 3);
assert.equal((source.match(/exportInFlight\.current\s*=\s*true;/g) || []).length, 4);
assert.equal((source.match(/exportInFlight\.current\s*=\s*false;/g) || []).length, 4);
assert.match(source, /recoveryBottles && <button className="secondary-button" disabled=\{busy\}/);
assert.match(source, /typeof originalData === "string" && <button className="secondary-button" disabled=\{busy\}/);
// File reads must not complete after a restore begins or overlap active exports.
assert.match(source, /async function chooseFile\(file\?: File, builtIn = false\) \{\s*if \(builtIn && \(blocked \|\| bottles\.length !== 0\)\) return;\s*if \(!file \|\| importInFlight\.current \|\| restoreInFlight\.current \|\| exportInFlight\.current\) return;/);
assert.match(source, /restoreInFlight\.current = true;\s*\/\/ Invalidate any pending asynchronous file read before changing the cabinet\.\s*request\.current \+= 1;/);
assert.match(source, /if \(importInFlight\.current \|\| restoreInFlight\.current \|\| exportInFlight\.current \|\| busy\) return;/);
assert.match(source, /const importInFlight = useRef\(false\)/);
assert.match(source, /importInFlight\.current = true;\s*const token = \+\+request\.current;/);
assert.match(source, /finally \{\s*importInFlight\.current = false;/);
console.log("backup export concurrent invocation guard PASS");
