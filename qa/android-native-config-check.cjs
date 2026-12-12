const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {prepareAndroid}=require('../scripts/prepare-android.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'cabinet-native-config-'));
try{
 const main=path.join(root,'android/app/src/main');
 fs.mkdirSync(path.join(main,'assets'),{recursive:true});
 const manifest=path.join(main,'AndroidManifest.xml');
 const registry=path.join(main,'assets/capacitor.plugins.json');
 const original='<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application /></manifest>';
 fs.writeFileSync(manifest,original);
 const plugins=['camera','filesystem','share'].map((name,i)=>({pkg:'@capacitor/'+name,classpath:'com.capacitorjs.plugins.'+name+'.'+['CameraPlugin','FilesystemPlugin','SharePlugin'][i]}));
 fs.writeFileSync(registry,JSON.stringify(plugins));
 assert.equal(prepareAndroid(root).length,3);
 const result=fs.readFileSync(manifest,'utf8');
 assert.match(result,/<queries>[\s\S]*android\.media\.action\.IMAGE_CAPTURE[\s\S]*<\/queries>/);
 prepareAndroid(root);
 assert.equal(fs.readFileSync(manifest,'utf8'),result,'Preparation must be idempotent');
 fs.writeFileSync(registry,JSON.stringify(plugins.slice(1)));
 assert.throws(()=>prepareAndroid(root),/Missing Android plugin: @capacitor\/camera/);
 fs.writeFileSync(registry,JSON.stringify(plugins));
 fs.writeFileSync(manifest,original.replace('</manifest>','<uses-permission android:name="android.permission.READ_MEDIA_IMAGES"/></manifest>'));
 assert.throws(()=>prepareAndroid(root),/Unexpected broad media permission/);
 console.log('Android plugin registry, camera visibility and permission guard PASS');
}finally{fs.rmSync(root,{recursive:true,force:true});}
