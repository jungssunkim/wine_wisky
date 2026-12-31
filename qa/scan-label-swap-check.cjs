// Regression: correcting a front/back mix-up must preserve both images,
// OCR sources and texts without reusing stale product matches or undo history.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const source = fs.readFileSync("src/pages/ScanPage.tsx", "utf8");
const start = source.indexOf("  function swapLabelSides() {");
const end = source.indexOf("  async function recognize(", start);
assert(start >= 0 && end > start, "swap handler must be implemented");
const swap = source.slice(start, end);
for (const part of [
  "if (!photo || !backPhoto || busy) return",
  "const previousFront = photo",
  "const previousFrontOcr = ocrSource.current",
  "const previousText = text",
  "setPhoto(backPhoto)",
  "ocrSource.current = backOcrSource.current",
  "setText(backText)",
  "setQuery(backText.trim())",
  "setBackPhoto(previousFront)",
  "backOcrSource.current = previousFrontOcr",
  "setBackText(previousText)",
  "setCrop({...fullLabelCrop})",
  "setSearched(false)",
  "setRemovedFront(undefined)",
  "setRemovedBack(undefined)"
]) assert(swap.includes(part), "missing swap invariant: " + part);
assert(source.includes("photo && backPhoto && <button"), "swap only available when both sides exist");
assert(source.includes("onClick={swapLabelSides}"), "swap must be wired to a user action");
console.log("scan label swap regression passed");
