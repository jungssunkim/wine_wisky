const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/BackupPage.tsx", "utf8");
assert.match(source, /newBottles = pending\?\.bottles\.filter\(b => !existingIds\.has\(b\.id\)\)/, "merge should exclude duplicate IDs");
assert.match(source, /mode === "merge" \? \[\.\.\.bottles, \.\.\.newBottles\] : pending\?\.bottles \?\? \[\]/, "preview should use merge or replacement result");
for (const status of ["owned", "wishlist", "finished"]) {
  assert.match(source, new RegExp('afterRestore\\.filter\\(b => b\\.status === "' + status + '"\\)\\.length'), "preview must count " + status);
}
assert.match(source, /복원 후 예상: 전체 \{afterRestore\.length\}병/, "show expected total before confirmation");
assert.match(source, /onRestore\(pending\.bottles, mode\)/, "do not modify restore payload");
console.log("backup resulting inventory preview checks passed");
