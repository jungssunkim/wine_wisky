const assert = require("node:assert/strict");
const fs = require("node:fs");
const editor = fs.readFileSync("src/components/BottleEditor.tsx", "utf8");
const photo = fs.readFileSync("src/lib/bottlePhoto.ts", "utf8");
const drop = editor.match(/onDrop=\{e=>\{[\s\S]*?\}\}/)?.[0];
const paste = editor.match(/onPaste=\{e=>\{[\s\S]*?\}\}/)?.[0];
assert.ok(drop, "Photo drop handler must exist");
assert.ok(paste, "Photo clipboard handler must exist");
for (const [name, handler] of [["drop", drop], ["paste", paste]]) {
 assert.match(handler, /files\?\.\[0\]/, name + " must accept files without MIME or filename metadata");
 assert.match(handler, /if\(file\).*selectPhoto\(file\)/, name + " must send selected file through validation");
 assert.doesNotMatch(handler, /\.type\.startsWith|\.name\)/, name + " must not silently discard invalid or metadata-free files");
}
assert.match(editor, /const result = await prepareBottlePhoto\(file\)/);
assert.match(photo, /await supportedPhotoFile\(file\)/, "All photo input sources must validate actual bytes");
assert.match(photo, /if \(!type \|\| type === "application\/octet-stream"\) return jpeg \|\| png \|\| webp/);
assert.match(editor, /accept="image\/jpeg,image\/png,image\/webp" capture="environment"/);
console.log("Drag/drop and clipboard metadata-free photo validation PASS");
