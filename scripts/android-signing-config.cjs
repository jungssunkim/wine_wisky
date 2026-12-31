const fs=require('node:fs');
const keys=['CABINET_SIGNING_KEYSTORE_B64','CABINET_SIGNING_STORE_PASSWORD','CABINET_SIGNING_KEY_ALIAS','CABINET_SIGNING_KEY_PASSWORD','CABINET_SIGNER_SHA256'];
function normalizeFingerprint(value) {
 const normalized=String(value??'').trim().replace(/:/g,'').toLowerCase();
 if(!/^[a-f0-9]{64}$/.test(normalized))throw new Error('Invalid expected signer SHA-256 fingerprint');
 return normalized;
}
function signingConfig(env) {
 const count=keys.filter(key=>typeof env[key]==='string'&&env[key].length>0).length;
 // Whitespace-only credentials are configuration errors, not valid secrets.
 // Preserve nonblank passwords verbatim because spaces may be intentional.
 if(keys.some(key=>typeof env[key]==='string'&&env[key].length>0&&!env[key].trim()))throw new Error('Incomplete Android signing configuration; blank credential');
 if(count===0)return {enabled:false};
 if(count!==keys.length)throw new Error('Incomplete Android signing configuration; no stable APK will be published');
 return {enabled:true,fingerprint:normalizeFingerprint(env.CABINET_SIGNER_SHA256)};
}
function verifyCertificate(text,expected) {
 const fingerprints=[...text.matchAll(/^Signer #[0-9]+ certificate SHA-256 digest:\s*([a-fA-F0-9:]+)\s*$/gm)].map(m=>normalizeFingerprint(m[1]));
 if(fingerprints.length!==1||fingerprints[0]!==normalizeFingerprint(expected))
  throw new Error('APK signer does not match the pinned certificate; refusing to publish');
}
if(require.main===module){
 const config=signingConfig(process.env);
 if(process.argv[2]==='--verify'){
  if(!config.enabled)throw new Error('Stable signing is not configured');
  verifyCertificate(fs.readFileSync(process.argv[3],'utf8'),config.fingerprint);
 }else{
  const output='enabled='+String(config.enabled)+'\n';
  if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,output);else process.stdout.write(output);
 }
}
module.exports={signingConfig,normalizeFingerprint,verifyCertificate};
