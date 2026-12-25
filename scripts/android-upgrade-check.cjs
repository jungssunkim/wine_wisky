const fs = require('node:fs');
const { normalizeFingerprint } = require('./android-signing-config.cjs');
const appId = 'com.jungssunkim.whiskycabinet';

function readIdentity(badging, signer) {
  const packageLine = badging.split(/\r?\n/).find(line => line.startsWith('package: '));
  const name = packageLine?.match(/\bname='([^']+)'/)?.[1];
  const versionText = packageLine?.match(/\bversionCode='([0-9]+)'/)?.[1];
  const versionCode = Number(versionText);
  if (!name || !versionText || !Number.isSafeInteger(versionCode) || versionCode < 1 || versionCode > 2100000000)
    throw new Error('Invalid APK package metadata');
  const fingerprints = [...signer.matchAll(/^Signer #[0-9]+ certificate SHA-256 digest:\s*([a-fA-F0-9:]+)\s*$/gm)];
  if (fingerprints.length !== 1) throw new Error('Expected exactly one verified APK signer');
  return { name, versionCode, debuggable:/^application-debuggable(?:\s|$)/m.test(badging), fingerprint: normalizeFingerprint(fingerprints[0][1]) };
}
function checkUpgrade(oldApk, newApk, options={}) {
  if (oldApk.name !== appId || newApk.name !== appId)
    throw new Error('Application ID mismatch; do not install');
  if (oldApk.fingerprint !== newApk.fingerprint)
    throw new Error('Signing certificate mismatch; do not uninstall or clear data');
  if (newApk.versionCode < oldApk.versionCode)
    throw new Error('APK version downgrade; do not install');
  if (options.stable) {
    if (newApk.debuggable) throw new Error('Stable update candidate is debuggable; do not install');
    const pin=normalizeFingerprint(options.pin);
    if (newApk.fingerprint!==pin || oldApk.fingerprint!==pin)
      throw new Error('Stable update does not match pinned owner certificate; do not install');
    if (newApk.versionCode<=oldApk.versionCode)
      throw new Error('Stable update requires a higher versionCode; do not install');
  }
  return {
    applicationId: appId,
    signerSha256: newApk.fingerprint,
    oldVersionCode: oldApk.versionCode,
    newVersionCode: newApk.versionCode,
    updateType: newApk.versionCode === oldApk.versionCode ? 'same-version replacement' : 'version upgrade'
  };
}
if (require.main === module) {
  try {
    const args=process.argv.slice(2),stable=args[0]==='--stable';
    if(stable)args.shift();
    if(args.length!==4)throw new Error('Expected old badging, old signer, new badging, new signer');
    const [oldBadging,oldSigner,newBadging,newSigner]=args.map(p=>fs.readFileSync(p,'utf8'));
    console.log(JSON.stringify(checkUpgrade(readIdentity(oldBadging,oldSigner),readIdentity(newBadging,newSigner),{stable,pin:process.env.CABINET_SIGNER_SHA256}),null,2));
    console.log('APK identity preflight PASS. Back up and verify your collection before installing. No installation performed.');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
module.exports = {readIdentity, checkUpgrade};
