const assert = require("node:assert/strict");
const fs = require("node:fs");
const editor = fs.readFileSync("src/components/BottleEditor.tsx", "utf8");
const drop = editor.match(/onDrop=\{e=>\{[\s\S]*?\}\}/)?.[0];
assert.ok(drop, "Photo drop handler must exist");
const pattern = drop.match(/\/((?:\\.|[^/])+)\/i\.test\(f\.name\)/);
assert.ok(pattern, "Dropped files without MIME need a filename fallback");
assert.equal(pattern[1].startsWith(String.raw`\.`), true, "Extension regex must use one escaped dot, not a literal backslash");
const extension = new RegExp(pattern[1], "i");
for (const name of ["bottle.jpg", "bottle.JPEG", "bottle.png", "bottle.webp"]) {
 assert.equal(extension.test(name), true, name);
}
for (const name of ["bottle.heic", "bottle.gif", "bottle.jpg.exe", "bottlepng", "bottle\\jpg", "bottle.jpeg.tmp"]) {
 assert.equal(extension.test(name), false, name);
}
assert.match(editor, /accept="image\/jpeg,image\/png,image\/webp" capture="environment"/,
 "Camera picker should advertise formats the editor can decode");
assert.match(drop, /if\(file\)void selectPhoto\(file\)/);
assert.match(drop, /else setError\("JPG, PNG, WebP 사진을 끌어놓아 주세요\."\)/);
console.log("MIME-less drag-and-drop photo fallback PASS");
