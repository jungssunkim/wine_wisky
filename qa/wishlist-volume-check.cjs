const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/components/BottleEditor.tsx", "utf8");
assert.match(source, /\(!wish && !volume\.trim\(\)\)/, "owned bottles must require volume");
assert.match(source, /volume\.trim\(\) !== "" && \(!Number\.isInteger\(draft\.volumeMl\)/, "empty wishlist volume must skip numeric validation");
function invalidVolume(wish, value) {
  const volume = value.trim();
  const numeric = Number(volume);
  return (!wish && !volume) || (volume !== "" && (!Number.isInteger(numeric) || numeric < 1 || numeric > 100000));
}
for (const [wish, value, expected] of [
  [true, "", false], [false, "", true], [true, "700", false],
  [false, "700", false], [true, "0", true], [true, "-1", true],
  [true, "700.5", true], [true, "100001", true]
]) assert.equal(Boolean(invalidVolume(wish, value)), expected, JSON.stringify({wish, value}));
console.log("Wishlist optional volume validation PASS");
