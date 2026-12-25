const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"cabinet-device-qa-"));
try{
 const bin=path.join(tmp,"bin"),tools=path.join(tmp,"sdk","build-tools","35.0.0");
 fs.mkdirSync(bin,{recursive:true});fs.mkdirSync(tools,{recursive:true});
 const put=(file,content)=>{fs.writeFileSync(file,content,{mode:0o700});};
 const candidate=path.join(tmp,"candidate.apk");fs.writeFileSync(candidate,"fake candidate");
 put(path.join(bin,"adb"),`#!/bin/bash
set -eu
[[ "$1" == "-s" && "$2" == "TEST-S24" ]] || exit 9
shift 2
case "$*" in
 get-state) echo device ;;
 "shell getprop ro.product.model") echo SM-S928N ;;
 "shell getprop ro.build.version.release") echo 16 ;;
 "shell pm path com.jungssunkim.whiskycabinet") echo package:/data/app/test/base.apk; if [[ "\${MOCK_SPLIT:-0}" == "1" ]]; then echo package:/data/app/test/split.apk; fi ;;
 pull*) [[ "$2" == /data/app/test/base.apk ]] || exit 9; echo installed > "$3" ;;
 *) echo "unexpected ADB operation" >&2; exit 9 ;;
esac
`);
 put(path.join(tools,"apksigner"),`#!/bin/bash
set -eu
if [[ "\${@: -1}" == *candidate.apk && "\${MOCK_MISMATCH:-0}" == "1" ]]; then printf 'Signer #1 certificate SHA-256 digest: %064d\\n' 0;
else echo 'Signer #1 certificate SHA-256 digest: ${"a".repeat(64)}'; fi
`);
 put(path.join(tools,"aapt"),`#!/bin/bash
set -eu
if [[ "\${@: -1}" == *candidate.apk ]];then v=2;else v=1;fi
echo "package: name='com.jungssunkim.whiskycabinet' versionCode='$v' versionName='fake'"
`);
 const run=extra=>spawnSync("bash",["scripts/check-connected-android.sh","TEST-S24",candidate],{encoding:"utf8",env:{...process.env,PATH:bin+":"+process.env.PATH,ANDROID_HOME:path.join(tmp,"sdk"),CABINET_SIGNER_SHA256:"a".repeat(64),...extra}});
 const success=run({});assert.equal(success.status,0,success.stderr);assert.match(success.stdout,/SM-S928N/);assert.match(success.stdout,/preflight PASS/);
 const split=run({MOCK_SPLIT:"1"});assert.notEqual(split.status,0);assert.match(split.stderr,/split APK/);
 const mismatch=run({MOCK_MISMATCH:"1"});assert.notEqual(mismatch.status,0);assert.match(mismatch.stderr,/certificate mismatch/);
 const missing=run({CABINET_SIGNER_SHA256:""});assert.notEqual(missing.status,0);assert.match(missing.stderr,/Missing pinned/);
 console.log("Connected-device read-only preflight, explicit serial, split and mismatched signer rejection PASS (mocked ADB)");
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
