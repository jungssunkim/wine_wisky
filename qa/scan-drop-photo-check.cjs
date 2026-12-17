// Front/rear drag-and-drop must use the same validated photo import as file pickers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/pages/ScanPage.tsx","utf8");
const drop = source.slice(source.indexOf("  function dropLabelPhoto("),source.indexOf("  function pickPhoto("));
assert.match(drop,/if \(!event\.dataTransfer\.files\.length\) return/);
assert.match(drop,/if \(busy\) return/);
assert.match(drop,/files\.length !== 1/);
assert.doesNotMatch(drop,/files\[0\]\.type\.startsWith\("image\/"\)/, "missing MIME must not block Android photo imports");
assert.match(drop,/shared validation checks image bytes/, "photo bytes must be validated downstream");
assert.match(drop,/selectPhotoPair\(files\[0\], files\[1\]\)/, "two dropped labels should use atomic pair validation");
assert.match(drop,/selectPhoto\(files\[0\], side\)/);
assert.match(source,/onDrop=\{event => dropLabelPhoto\(event, "front"\)\}/);
assert.match(source,/onDrop=\{event => dropLabelPhoto\(event, "back"\)\}/);
assert.match(source,/function allowLabelDrop/);
console.log("scan photo drop wiring PASS");
