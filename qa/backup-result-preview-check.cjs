const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/BackupPage.tsx", "utf8");
assert.match(source, /mode === "merge" \? mergeBottles\(bottles, pending\.bottles\) : pending\.bottles/, "preview must use same deduplication as actual restore");
assert.match(source, /inspectBackup\(afterRestore\)/, "preview must validate merged backup size");
assert.match(source, /disabled=\{busy \|\| tooMany \|\| restoreInvalid/, "over-capacity merged data must not be submitted");
for (const status of ["owned", "wishlist", "finished"]) {
  assert.match(source, new RegExp('afterRestore\\.filter\\(b => b\\.status === "' + status + '"\\)\\.length'), "preview must count " + status);
}
assert.match(source, /복원 후 예상: 전체 \{afterRestore\.length\}병/, "show expected total before confirmation");
assert.match(source, /onRestore\(pending\.bottles, mode\)/, "do not modify restore payload");
console.log("backup resulting inventory preview checks passed");
