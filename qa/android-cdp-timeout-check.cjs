const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('qa/android-emulator-smoke.cjs','utf8');
assert.match(source,/const call=\(method,params=\{\},timeoutMs=12000\)/);
assert.match(source,/\},timeoutMs\);/);
assert.match(source,/const evaluate=async \(expression,timeoutMs\)/);
assert.match(source,/returnByValue:true,awaitPromise:true\},timeoutMs\)/);
assert.match(source,/language:'spa'\}\);return result\.text;\}\)\(\)",90000/);
console.log('CDP OCR timeout regression PASS');
