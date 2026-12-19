const fs=require('node:fs');
const path=require('node:path');

function prepareAndroid(root=process.cwd()) {
 const android=path.join(root,'android','app','src','main');
 const manifestPath=path.join(android,'AndroidManifest.xml');
 const manifest=fs.readFileSync(manifestPath,'utf8');
 // Capacitor 7.4.3 resolves ACTION_IMAGE_CAPTURE before launching it.
 // Android 11+ restricts this query unless the intent is visible.
 const action='android.media.action.IMAGE_CAPTURE';
 let updated=manifest;
 if(!manifest.includes(action)){
  const query='\n        <intent><action android:name="'+action+'" /></intent>\n';
  if(updated.includes('</queries>')) updated=updated.replace('</queries>',query+'    </queries>');
  else if(updated.includes('<application')) updated=updated.replace('<application','<queries>'+query+'    </queries>\n\n    <application');
  else throw new Error('Generated Android manifest has no application element');
 }
 const registry=JSON.parse(fs.readFileSync(path.join(android,'assets','capacitor.plugins.json'),'utf8'));
 if(!Array.isArray(registry))throw new Error('Invalid Capacitor plugin registry');
 for(const [pkg,classpath] of [
  ['@capacitor/camera','com.capacitorjs.plugins.camera.CameraPlugin'],
  ['@capacitor/filesystem','com.capacitorjs.plugins.filesystem.FilesystemPlugin'],
  ['@capacitor/share','com.capacitorjs.plugins.share.SharePlugin']
 ]){
  if(!registry.some(p=>p.pkg===pkg&&p.classpath===classpath))
   throw new Error('Missing Android plugin: '+pkg);
 }
 // The system camera/photo picker does not require broad media access.
 // Keep the optional native bridge registered without requesting storage access.
 if(/android:name=["']android\.permission\.(?:READ_MEDIA_IMAGES|READ_MEDIA_VIDEO|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE)["']/.test(updated))
  throw new Error('Unexpected broad media permission in generated app manifest');
 const config=JSON.parse(fs.readFileSync(path.join(root,'capacitor.config.json'),'utf8'));
 if(config.appId!=='com.jungssunkim.whiskycabinet')throw new Error('Unexpected app ID: refusing to change installation identity');
 const activityPath=path.join(android,'java',...config.appId.split('.'),'MainActivity.java');
 if(!fs.existsSync(activityPath))throw new Error('Generated Android Activity missing');
 const template=fs.readFileSync(path.join(__dirname,'android','MainActivity.java'),'utf8');
 const gradlePath=path.join(root,'android','app','build.gradle');
 const gradle=fs.readFileSync(gradlePath,'utf8');
 const code=process.env.CABINET_VERSION_CODE||'1';
 if(!/^[1-9]\d{0,9}$/.test(code)||Number(code)>2100000000)throw new Error('Invalid Android versionCode');
 if(!/applicationId\s+["']com\.jungssunkim\.whiskycabinet["']/.test(gradle))throw new Error('Unexpected Gradle applicationId');
 const packageVersion=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
 if(typeof packageVersion!=='string'||!/^\d+\.\d+\.\d+$/.test(packageVersion))throw new Error('Invalid app version');
 const codePattern=/^([ \t]*versionCode[ \t]+)\d+[ \t]*$/m;
 const namePattern=/^([ \t]*versionName[ \t]+)["'][^"'\r\n]+["'][ \t]*$/m;
 if(!codePattern.test(gradle)||!namePattern.test(gradle))throw new Error('Generated Gradle version fields missing');
 let versioned=gradle.replace(codePattern,(_,prefix)=>prefix+code)
  .replace(namePattern,(_,prefix)=>prefix+'"'+packageVersion+'-android.'+code+'"');
 // Bundle recognition models for offline use.
 const models=['text-recognition','text-recognition-korean','text-recognition-japanese','text-recognition-chinese'];
 const missing=models.filter(name=>!versioned.includes("com.google.mlkit:"+name+":16.0.1"));
 if(missing.length){
  if(!/^dependencies\s*\{/m.test(versioned))throw new Error('Generated Gradle dependencies block missing');
  versioned=versioned.replace(/^dependencies\s*\{/m,match=>match+'\n'+missing.map(name=>"    implementation 'com.google.mlkit:"+name+":16.0.1'").join('\n'));
 }
 const labelPlugin=fs.readFileSync(path.join(__dirname,'android','LabelTextPlugin.java'),'utf8');
 fs.writeFileSync(path.join(path.dirname(activityPath),'LabelTextPlugin.java'),labelPlugin);
 if(updated!==manifest)fs.writeFileSync(manifestPath,updated);
 fs.writeFileSync(activityPath,template);
 if(gradle!==versioned)fs.writeFileSync(gradlePath,versioned);
 return registry.map(p=>p.pkg);
}
if(require.main===module)console.log('Android plugin registry verified:',prepareAndroid().join(', '));
module.exports={prepareAndroid};
