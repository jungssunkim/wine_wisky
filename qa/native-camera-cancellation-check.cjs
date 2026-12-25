const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
const match = source.match(/if\((\/\^\(\?:OS-PLUG-CAMR-0006[\s\S]*?\/i)\.test\(code\)\|\|(\/\^\(\?:user[\s\S]*?\/i)\.test\(message\.trim\(\)\)\)return undefined;/);
assert.ok(match, "Native Camera cancellation must use explicit code and anchored message checks");
const codes = Function("return " + match[1])();
const messages = Function("return " + match[2])();
for (const value of ["CANCELLED", "USER_CANCELLED", "OS-PLUG-CAMR-0006"]) assert.equal(codes.test(value), true);
for (const value of ["Cancelled", "User cancelled", "User cancelled the picker", "User cancelled camera", "User canceled picker", "User canceled the camera", "사용자 취소", "취소됨"]) assert.equal(messages.test(value), true);
for (const value of [
  "Camera cancelled due to permission denied",
  "Cancelled because the camera plugin is missing",
  "사용자 취소가 아닌 권한 오류",
  "Permission denied",
  "Unable to launch camera",
  "User cancelled the picker due to missing permissions",
  "User cancelled the picker because Camera plugin failed"
]) assert.equal(messages.test(value), false, "Must surface real camera failures: " + value);
console.log("Native Camera cancellation classification PASS");
