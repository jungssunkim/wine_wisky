import { parseBackup } from "./cabinetData";
type Plugin = {writeFile:(args:Record<string,unknown>)=>Promise<{uri:string}>;share:(args:Record<string,unknown>)=>Promise<unknown>};
type CameraPlugin = {getPhoto:(args:Record<string,unknown>)=>Promise<{webPath?:string;format?:string}>};
type Native = {isPluginAvailable?:(name:string)=>boolean;getPlatform?:()=>string;registerPlugin?:<T>(name:string)=>T;nativePromise?:(plugin:string,method:string,options:Record<string,unknown>)=>Promise<unknown>;Plugins?:{Filesystem?:Plugin;Share?:Plugin;Camera?:CameraPlugin}};
function nativePlugin<T>(name:"Camera"|"Filesystem"|"Share"):T|undefined {
 const bridge=cap();
 // Capacitor 7 does not populate Plugins until a JavaScript proxy is registered.
 // Keep pre-registered plugins usable in browser QA and older native shells.
 const existing=bridge?.Plugins?.[name];
 // On Android, a callable JavaScript proxy may still be stale or unimplemented.
 // Use the actual native bridge first rather than trusting the proxy's shape.
 if(bridge?.getPlatform?.()==="android" && bridge.nativePromise){
  const call=(method:string,args:Record<string,unknown>)=>bridge.nativePromise!(name,method,args);
  if(name==="Camera")return {getPhoto:(args:Record<string,unknown>)=>call("getPhoto",args)} as T;
  if(name==="Filesystem")return {writeFile:(args:Record<string,unknown>)=>call("writeFile",args)} as T;
  return {share:(args:Record<string,unknown>)=>call("share",args)} as T;
 }
 if(existing && (name==="Camera" ? typeof (existing as CameraPlugin).getPhoto==="function" : name==="Filesystem" ? typeof (existing as Plugin).writeFile==="function" : typeof (existing as Plugin).share==="function"))return existing as T;
 if(bridge?.nativePromise){
  const call=(method:string,args:Record<string,unknown>)=>bridge.nativePromise!(name,method,args);
  if(name==="Camera")return {getPhoto:(args:Record<string,unknown>)=>call("getPhoto",args)} as T;
  if(name==="Filesystem")return {writeFile:(args:Record<string,unknown>)=>call("writeFile",args)} as T;
  return {share:(args:Record<string,unknown>)=>call("share",args)} as T;
 }
 if(bridge?.registerPlugin)return bridge.registerPlugin<T>(name);
 return undefined;
}
function cap():Native|undefined {return (window as unknown as {Capacitor?:Native}).Capacitor;}
export function isNativeAndroid(){return cap()?.getPlatform?.()==="android";}
// Used before an async boundary: Android file inputs require a direct user gesture.
export function hasNativeCameraBridge(){const bridge=cap();if(!bridge)return false;
 // Capacitor can expose a JS proxy even when the Android Camera plugin was not packaged.
 if(typeof bridge.isPluginAvailable==="function")return bridge.isPluginAvailable("Camera");
 return !!(bridge.Plugins?.Camera||bridge.registerPlugin||bridge.nativePromise);}
export async function shareBackup(filename:string,contents:string):Promise<boolean>{
 if(!isNativeAndroid())return false;
 // A backup must stay inside the cache directory and within the legacy JSON import limit.
 if(!/^[a-zA-Z0-9가-힣._-]{1,120}\.json$/.test(filename)||filename.startsWith("."))throw new Error("백업 파일 이름이 올바르지 않습니다.");
 if(new Blob([contents]).size>20*1024*1024)throw new Error("20MB 이하의 백업 파일만 공유할 수 있어요.");
 // Do not present truncated or malformed JSON as a successful backup export.
 try{parseBackup(contents);}catch{throw new Error("공유할 술장 백업의 형식이나 데이터가 올바르지 않습니다.");}
 const fs=nativePlugin<Plugin>("Filesystem");const share=nativePlugin<Plugin>("Share");
 if(!fs||!share)throw new Error("안드로이드 파일 공유 모듈을 사용할 수 없어요.");
 // A repeated export must not overwrite a still-pending share target in the cache.
 const uniqueFilename=filename.replace(/\.json$/, "-"+crypto.randomUUID()+".json");
 const saved=await fs.writeFile({path:uniqueFilename,data:contents,directory:"CACHE",encoding:"utf8"});
 // Never pass a remote or executable URL into Android's file sharing intent.
 if(typeof saved?.uri!=="string"||!(/^(?:file:\/\/\/[^\s?#]+|content:\/\/[^\s/?#]+\/[^\s?#]+)$/.test(saved.uri)))throw new Error("백업 파일 경로를 확인하지 못했어요.");
 await share.share({title:"술장 백업",files:[saved.uri],dialogTitle:"백업 파일 보관"});
 return true;
}


// Export unreadable legacy bytes for recovery without requiring valid backup JSON.
// This is deliberately separate from shareBackup: normal backups stay validated.
export async function shareUnreadableRecovery(contents:string):Promise<boolean>{
 if(!isNativeAndroid())return false;
 if(new Blob([contents]).size>20*1024*1024)throw new Error("20MB 이하의 복구 원본만 공유할 수 있어요.");
 const fs=nativePlugin<Plugin>("Filesystem"),share=nativePlugin<Plugin>("Share");
 if(!fs||!share)throw new Error("안드로이드 파일 공유 모듈을 사용할 수 없어요.");
 const saved=await fs.writeFile({path:"wine-wisky-unreadable-"+crypto.randomUUID()+".txt",data:contents,directory:"CACHE",encoding:"utf8"});
 if(typeof saved?.uri!=="string"||!(/^(?:file:\/\/\/[^\s?#]+|content:\/\/[^\s/?#]+\/[^\s?#]+)$/.test(saved.uri)))throw new Error("복구 원본 파일 경로를 확인하지 못했어요.");
 await share.share({title:"술장 복구 원본 (정상 백업 아님)",files:[saved.uri],dialogTitle:"복구 원본 별도 보관"});
 return true;
}

export async function nativePhoto(source:"CAMERA"|"PHOTOS"):Promise<File|undefined>{
 if(!hasNativeCameraBridge())throw new Error("카메라 모듈을 사용할 수 없어요. 기본 사진 선택 버튼을 이용해 주세요.");
 const camera=nativePlugin<CameraPlugin>("Camera");
 if(!camera)throw new Error("카메라 모듈을 사용할 수 없어요.");
 try {
 const photo=await camera.getPhoto({source,resultType:"uri",quality:85,width:1600,height:1600,correctOrientation:true,saveToGallery:false});
 if(!photo?.webPath)throw new Error("카메라에서 사진 경로를 전달하지 않았어요. 기본 사진 선택 버튼을 이용해 주세요.");
 // Camera paths must be local to the app; never fetch an arbitrary remote URL.
 const photoUrl=new URL(photo.webPath,window.location.href);
 const sameOrigin=photoUrl.origin===window.location.origin;
 const capacitorLocal=photoUrl.protocol==="capacitor:"&&photoUrl.hostname==="localhost";
 if((!sameOrigin&&!capacitorLocal)||photoUrl.username||photoUrl.password)throw new Error("카메라 사진 경로가 올바르지 않습니다.");
 // Never silently rename an unsupported native camera format to JPEG.
 if(photo.format&&!["jpeg","jpg","png","webp","heic","heif"].includes(photo.format.toLowerCase()))throw new Error("지원하지 않는 사진 형식입니다. JPEG, PNG 또는 WebP를 선택해 주세요.");
 // Refuse redirects before following them: a local photo URL must never fetch a remote destination.
 const response=await fetch(photo.webPath,{redirect:"error"});
 if(!response.ok)throw new Error("사진을 읽지 못했어요.");
 // fetch follows redirects by default; reject a redirected remote destination.
 if(response.redirected)throw new Error("카메라 사진의 리디렉션 경로를 확인하지 못했어요.");
 if(response.url){
  const finalUrl=new URL(response.url,window.location.href);
  if((finalUrl.origin!==window.location.origin&&!(finalUrl.protocol==="capacitor:"&&finalUrl.hostname==="localhost"))||finalUrl.username||finalUrl.password)throw new Error("카메라 사진 경로가 올바르지 않습니다.");
 }
 // HTTP 206 is an incomplete range, even if its declared length matches the bytes received.
 if(response.status===206)throw new Error("사진 데이터가 일부만 전송되었습니다.");
 // Reject an HTML/error response masquerading as a camera image before storing it.
 const responseType=response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
 // Some Android document providers serve valid images as application/octet-stream.
 // Trust verified magic bytes for this generic type, but reject unrelated MIME types.
 const genericType=responseType==="application/octet-stream";
 if(responseType&&!genericType&&!["image/jpeg","image/png","image/webp","image/heic","image/heif"].includes(responseType))throw new Error("사진 파일 형식이 올바르지 않습니다.");
 const lengthHeader=response.headers.get("content-length");
 const reportedSize=lengthHeader===null?undefined:Number(lengthHeader);
 if(lengthHeader!==null&&(reportedSize===undefined||!Number.isSafeInteger(reportedSize)||reportedSize<0))throw new Error("사진 크기 정보가 올바르지 않습니다.");
 if(reportedSize!==undefined&&reportedSize>20*1024*1024)throw new Error("20MB 이하의 사진을 선택해 주세요.");
 // Stream with a hard cap: a missing/incorrect Content-Length must not
 // force the WebView to buffer an arbitrarily large camera response.
 const limit=20*1024*1024;
 let blob:Blob;
 if(response.body){
  const reader=response.body.getReader();
  const chunks:ArrayBuffer[]=[];
  let size=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>limit)throw new Error("20MB 이하의 사진을 선택해 주세요.");
    // A hostile stream of tiny chunks can exhaust memory despite the byte cap.
    if(chunks.length>=4096)throw new Error("사진 데이터가 너무 잘게 나뉘어 전송되었습니다.");
    // Copy into an owned ArrayBuffer; BlobPart rejects SharedArrayBuffer-backed views.
    chunks.push(Uint8Array.from(value).buffer);
   }
  }catch(e){await reader.cancel().catch(()=>{});throw e;}
  finally{reader.releaseLock();}
  blob=new Blob(chunks);
 }else {
  // Without a readable stream we cannot enforce a hard byte limit while buffering.
  // Fail closed rather than trusting an absent or forged Content-Length.
  throw new Error("사진 데이터 스트림을 읽을 수 없어요. 다른 사진으로 시도해 주세요.");
 }
 if(!blob.size||blob.size>limit)throw new Error("20MB 이하의 사진을 선택해 주세요.");
 // Some Android content providers return HTML or damaged bytes with an image MIME.
 // Check the actual file signature before the photo reaches the bottle editor.
 const header=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const jpeg=header.length>=3&&header[0]===0xff&&header[1]===0xd8&&header[2]===0xff;
 const png=header.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>header[i]===v);
 const webp=header.length>=12&&String.fromCharCode(...header.slice(0,4))==="RIFF"&&String.fromCharCode(...header.slice(8,12))==="WEBP";
 const brand=header.length>=12?String.fromCharCode(...header.slice(8,12)):"";
 const heic=header.length>=12&&String.fromCharCode(...header.slice(4,8))==="ftyp"&&["heic","heix","hevc","hevx","mif1","msf1"].includes(brand);

 // A truncated camera response must never be accepted as a complete photo.
 if(reportedSize!==undefined&&blob.size!==reportedSize)throw new Error("사진 데이터가 일부만 전송되었습니다.");
 const format=photo.format?.toLowerCase();
 // Some Android gallery providers omit both the format and Content-Type. Infer
 // the image type from validated magic bytes so those photos remain importable.
 const signatureMime=jpeg?"image/jpeg":png?"image/png":webp?"image/webp":heic?"image/heic":undefined;
 const mime=format==="png"?"image/png":format==="webp"?"image/webp":format==="heic"||format==="heif"?"image/heic":format==="jpeg"||format==="jpg"?"image/jpeg":(genericType?signatureMime:responseType??signatureMime);
 // HEIF and HEIC share a validated HEIF container; normalize MIME before decoding.
 const normalizedMime=mime==="image/heif"?"image/heic":mime;
 if(!normalizedMime||!["image/jpeg","image/png","image/webp","image/heic"].includes(normalizedMime))throw new Error("사진 파일 형식을 확인하지 못했어요.");
 // Never label a response as a different image format than the bytes served.
 if(responseType&&!genericType&&responseType!==mime&&!(responseType==="image/heif"&&normalizedMime==="image/heic"))throw new Error("사진 파일 형식이 일치하지 않습니다.");
 if(!(normalizedMime==="image/jpeg"?jpeg:normalizedMime==="image/png"?png:normalizedMime==="image/heic"?heic:webp))throw new Error("사진 데이터가 손상되었거나 파일 형식이 일치하지 않습니다.");
 return new File([blob],"bottle."+ (normalizedMime==="image/jpeg"?"jpg":normalizedMime.split("/")[1]),{type:normalizedMime});
 }catch(e){if(e instanceof Error&&/cancel|cancelled|canceled/i.test(e.message))return undefined;throw e;}
}
