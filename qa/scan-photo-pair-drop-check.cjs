const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
const drop = source.slice(source.indexOf("function dropLabelPhoto("), source.indexOf("function allowLabelDrop("));
const pair = source.slice(source.indexOf("async function selectPhotoPair("), source.indexOf("async function selectPhoto(", source.indexOf("async function selectPhotoPair(")));
assert.match(drop, /files\.length === 2 && side === "front"/, "two-photo drop should be available only for front target");
assert.match(drop, /selectPhotoPair\(files\[0\], files\[1\]\)/, "drop order should determine front/rear");
assert.match(drop, /files\.length !== 1/, "other counts should remain rejected");
assert.match(pair, /Promise\.all\(\[prepareLabelPhoto\(front\), prepareLabelPhoto\(rear\)\]\)/, "both photos must validate before either is stored");
const validate = pair.indexOf("await Promise.all(");
for (const setter of ["setPhoto(first.photo)", "setBackPhoto(second.photo)", "setText(\"\")", "setBackText(\"\")"]) {
  assert.ok(pair.indexOf(setter) > validate, setter + " must happen after both validations");
}
assert.match(pair, /if \(token !== generation\.current\) return;/, "ignore stale results");
assert.match(pair, /if \(token === generation\.current\) setError/, "report invalid pair without discarding previous photos");
assert.match(pair, /setBackOpen\(true\)/, "reveal newly added rear photo");
console.log("front/rear two-photo atomic drop checks passed");
