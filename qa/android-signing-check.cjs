const assert=require('node:assert/strict');
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const {signingConfig,verifyCertificate}=require('../scripts/android-signing-config.cjs');
const pin='ab'.repeat(32);
assert.deepEqual(signingConfig({}),{enabled:false});
assert.throws(()=>signingConfig({CABINET_SIGNER_SHA256:pin}),/Incomplete/);
const env={CABINET_SIGNING_KEYSTORE_B64:'fixture',CABINET_SIGNING_STORE_PASSWORD:'fixture',CABINET_SIGNING_KEY_ALIAS:'fixture',CABINET_SIGNING_KEY_PASSWORD:'fixture',CABINET_SIGNER_SHA256:pin};
assert.deepEqual(signingConfig(env),{enabled:true,fingerprint:pin});
assert.throws(()=>signingConfig({...env,CABINET_SIGNER_SHA256:'not-a-fingerprint'}),/Invalid/);
verifyCertificate('Signer #1 certificate SHA-256 digest: '+pin+'\n',pin);
assert.throws(()=>verifyCertificate('Signer #1 certificate SHA-256 digest: '+'cd'.repeat(32),pin),/does not match/);
assert.throws(()=>verifyCertificate('Signer #1 certificate SHA-256 digest: '+pin+'\nSigner #2 certificate SHA-256 digest: '+pin,pin),/does not match/);
assert.throws(()=>verifyCertificate('No certificate',pin),/does not match/);
const workflow=fs.readFileSync('.github/workflows/android.yml','utf8');
assert.match(workflow,/DEBUG APK ONLY: CI debug signing identity is not stable/);
assert.match(workflow,/apksigner" verify --print-certs artifacts\/cabinet-debug\.apk > artifacts\/SIGNER-CERTIFICATE\.txt/);
assert.match(workflow,/name: cabinet-android-stable/);
assert.match(workflow,/path: stable-artifacts\//);
assert.match(workflow,/steps\.signing\.outputs\.enabled == 'true'/);
assert.match(workflow,/CABINET_VERSION_CODE: \$\{\{ github\.run_number \}\}/);
assert.match(workflow,/CABINET_SIGNING_KEYSTORE_B64: \$\{\{ secrets\.CABINET_SIGNING_KEYSTORE_B64 \}\}/);
assert.match(workflow,/CABINET_SIGNER_SHA256: \$\{\{ vars\.CABINET_SIGNER_SHA256 \}\}/);
assert.match(workflow,/bash qa\/android-signing-smoke\.sh/);
for(const script of ['scripts/sign-android.sh','qa/android-signing-smoke.sh']){
 const syntax=spawnSync('bash',['-n',script],{encoding:'utf8'});
 assert.equal(syntax.status,0,syntax.stderr);
}
console.log('Debug/stable separation, mandatory certificate pin, partial configuration rejection and signing script syntax PASS');
