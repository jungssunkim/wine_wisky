import { parseBackup } from "./cabinetData";
import { hasHeicBrand } from "./bottlePhoto";
type Plugin = {stat?:(args:Record<string,unknown>)=>Promise<{size:number}>;appendFile?:(args:Record<string,unknown>)=>Promise<unknown>;writeFile:(args:Record<string,unknown>)=>Promise<{uri:string}>;share:(args:Record<string,unknown>)=>Promise<unknown>};
type CameraPlugin = {getPhoto:(args:Record<string,unknown>)=>Promise<{webPath?:string;path?:string;format?:string}>};
type Native = {isPluginAvailable?:(name:string)=>boolean;getPlatform?:()=>string;convertFileSrc?:(path:string)=>string;registerPlugin?:<T>(name:string)=>T;nativePromise?:(plugin:string,method:string,options:Record<string,unknown>)=>Promise<unknown>;Plugins?:{Filesystem?:Plugin;Share?:Plugin;Camera?:CameraPlugin}};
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
  if(name==="Filesystem")return {writeFile:(args:Record<string,unknown>)=>call("writeFile",args),appendFile:(args:Record<string,unknown>)=>call("appendFile",args),stat:(args:Record<string,unknown>)=>call("stat",args)} as T;
  return {share:(args:Record<string,unknown>)=>call("share",args)} as T;
 }
 if(existing && (name==="Camera" ? typeof (existing as CameraPlugin).getPhoto==="function" : name==="Filesystem" ? typeof (existing as Plugin).writeFile==="function" : typeof (existing as Plugin).share==="function"))return existing as T;
 if(bridge?.nativePromise){
  const call=(method:string,args:Record<string,unknown>)=>bridge.nativePromise!(name,method,args);
  if(name==="Camera")return {getPhoto:(args:Record<string,unknown>)=>call("getPhoto",args)} as T;
  if(name==="Filesystem")return {writeFile:(args:Record<string,unknown>)=>call("writeFile",args),appendFile:(args:Record<string,unknown>)=>call("appendFile",args),stat:(args:Record<string,unknown>)=>call("stat",args)} as T;
  return {share:(args:Record<string,unknown>)=>call("share",args)} as T;
 }
 if(bridge?.registerPlugin)return bridge.registerPlugin<T>(name);
 return undefined;
}
function cap():Native|undefined {return (window as unknown as {Capacitor?:Native}).Capacitor;}
export function isNativeAndroid(){return cap()?.getPlatform?.()==="android";}
// Only the native registry can confirm that Camera is packaged in the APK.
// A JS registerPlugin proxy can exist even when Android lacks the plugin.
export function hasInstalledNativeCamera(){return isNativeAndroid() && cap()?.isPluginAvailable?.("Camera")===true;}
// Used before an async boundary: Android file inputs require a direct user gesture.
export function hasNativeCameraBridge(){const bridge=cap();if(!bridge)return false;
 // Capacitor can expose a JS proxy even when the Android Camera plugin was not packaged.
 if(typeof bridge.isPluginAvailable==="function")return bridge.isPluginAvailable("Camera");
 return !!(bridge.Plugins?.Camera||bridge.registerPlugin||bridge.nativePromise);}
// Keep individual WebView bridge messages small, including JSON escaping overhead.
const CACHE_CHUNK_CHARS = 128 * 1024;
async function writeCacheText(fs:Plugin,path:string,contents:string):Promise<{uri:string}> {
 const options={path,directory:"CACHE",encoding:"utf8"};
 if(contents.length<=CACHE_CHUNK_CHARS)return fs.writeFile({...options,data:contents});
 if(!fs.appendFile||!fs.stat)throw new Error("대용량 파일을 저장할 수 있는 안드로이드 모듈이 필요합니다.");
 let offset=0;
 let saved:{uri:string}|undefined;
 while(offset<contents.length){
  let end=Math.min(contents.length,offset+CACHE_CHUNK_CHARS);
  // Never split a UTF-16 surrogate pair; Android encodes each chunk as UTF-8.
  if(end<contents.length && contents.charCodeAt(end-1)>=0xD800 && contents.charCodeAt(end-1)<=0xDBFF)end--;
  const data=contents.slice(offset,end);
  if(offset===0)saved=await fs.writeFile({...options,data});
  else await fs.appendFile({...options,data});
  offset=end;
 }
 if(!saved)throw new Error("백업 파일을 만들지 못했어요.");
 // A completed append call alone does not prove that all bytes were written.
 const info=await fs.stat({path,directory:"CACHE"});
 if(info?.size!==new Blob([contents]).size)throw new Error("백업 파일 크기가 일치하지 않습니다. 공유하지 않았어요.");
 return saved;
}

export async function shareBackup(filename:string,contents:string):Promise<boolean>{
 if(!isNativeAndroid())return false;
 // A backup must stay inside the cache directory and within the JSON import limit.
 if(!/^[a-zA-Z0-9가-힣._-]{1,120}\.json$/.test(filename)||filename.startsWith("."))throw new Error("백업 파일 이름이 올바르지 않습니다.");
 if(new Blob([contents]).size>20*1024*1024)throw new Error("20MB 이하의 백업 파일만 공유할 수 있어요.");
 // Do not present truncated or malformed JSON as a successful backup export.
 try{parseBackup(contents);}catch{throw new Error("공유할 술장 백업의 형식이나 데이터가 올바르지 않습니다.");}
 const fs=nativePlugin<Plugin>("Filesystem");const share=nativePlugin<Plugin>("Share");
 if(!fs||!share)throw new Error("안드로이드 파일 공유 모듈을 사용할 수 없어요.");
 // A repeated export must not overwrite a still-pending share target in the cache.
 const uniqueFilename=filename.replace(/\.json$/, "-"+crypto.randomUUID()+".json");
 const saved=await writeCacheText(fs,uniqueFilename,contents);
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
 const saved=await writeCacheText(fs,"wine-wisky-unreadable-"+crypto.randomUUID()+".txt",contents);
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
 // Some Capacitor Android Camera providers return only a native file path.
 // Convert it through Capacitor's local file server; never fetch a raw file:// URI.
 // Some Android providers expose an unusable content:// webPath alongside a
 // valid native path. Prefer only a fetchable local URL and convert the path
 // when the first candidate cannot be loaded by the WebView.
 const usableLocalPath=(candidate?:string) => {
  if(!candidate)return undefined;
  try {
   const url=new URL(candidate,window.location.href);
   if(url.username||url.password)return undefined;
   if(url.origin===window.location.origin || (url.protocol==="capacitor:"&&url.hostname==="localhost"))return candidate;
  } catch { /* Try the converted native path instead. */ }
  return undefined;
 };
 // Some Android providers return only a content:// webPath without path.
 // Convert that URI too, so the native picker can still register the photo.
 // Some Android providers return a content:// webPath which looks local but
 // cannot be fetched by WebView. Try the converted native path on fetch failure.
 // Keep every candidate app-local and refuse redirects before reading bytes.
 const candidates=[usableLocalPath(photo?.webPath),usableLocalPath(photo?.path && cap()?.convertFileSrc?.(photo.path)),usableLocalPath(photo?.webPath && cap()?.convertFileSrc?.(photo.webPath))]
  .filter((value):value is string=>!!value);
 if(!candidates.length)throw new Error("카메라에서 사진 경로를 전달하지 않았어요. 기본 사진 선택 버튼을 이용해 주세요.");
 let fetchError:unknown;
 // A successful HTTP status is not enough: providers can serve truncated or
 // corrupt bytes. Validate each local candidate fully before accepting it.
 for(const candidate of new Set(candidates)){
  try{
   const response=await fetch(candidate,{redirect:"error"});
   if(response.redirected)throw new Error("카메라 사진의 리디렉션 경로를 확인하지 못했어요.");
   if(!response.ok)throw new Error("사진을 읽지 못했어요.");
   if(response.url&&!usableLocalPath(response.url))throw new Error("카메라 사진 경로가 올바르지 않습니다.");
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
  // Older Android WebViews can expose a valid local Camera response without
  // ReadableStream. Allow a bounded Blob read only when Content-Length is known;
  // never buffer an unbounded response. The byte count and magic bytes are
  // verified below before the photo can enter the bottle editor.
  if(reportedSize===undefined || reportedSize===0)throw new Error("사진 크기를 확인할 수 없어요. 기본 사진 선택 버튼을 이용해 주세요.");
  blob=await response.blob();
  if(blob.size!==reportedSize)throw new Error("사진 데이터가 일부만 전송되었습니다.");
 }
 if(!blob.size||blob.size>limit)throw new Error("20MB 이하의 사진을 선택해 주세요.");
 // Some Android content providers return HTML or damaged bytes with an image MIME.
 // Check the actual file signature before the photo reaches the bottle editor.
 const header=new Uint8Array(await blob.slice(0,4096).arrayBuffer());
 const jpeg=header.length>=3&&header[0]===0xff&&header[1]===0xd8&&header[2]===0xff;
 const png=header.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>header[i]===v);
 const webp=header.length>=12&&String.fromCharCode(...header.slice(0,4))==="RIFF"&&String.fromCharCode(...header.slice(8,12))==="WEBP";
 // Share the strict HEIC brand check with gallery/file selection: generic HEIF is not HEIC.
 const heic=hasHeicBrand(header);

 // A truncated camera response must never be accepted as a complete photo.
 if(reportedSize!==undefined&&blob.size!==reportedSize)throw new Error("사진 데이터가 일부만 전송되었습니다.");
 const format=photo.format?.toLowerCase();
 // Android document providers sometimes report the requested output format
 // instead of the actual encoded image. Verified bytes are authoritative.
 // Accept a supported image when the provider's metadata is stale, but never
 // relabel its bytes as a different format.
 const signatureMime=jpeg?"image/jpeg":png?"image/png":webp?"image/webp":heic?"image/heic":undefined;
 if(!signatureMime)throw new Error("사진 데이터가 손상되었거나 지원하지 않는 형식입니다.");
 const declaredMime=format==="png"?"image/png":format==="webp"?"image/webp":format==="heic"||format==="heif"?"image/heic":format==="jpeg"||format==="jpg"?"image/jpeg":undefined;
 // Prefer the actual signature even when Camera.getPhoto.format or the
 // response Content-Type is inaccurate (common with gallery content URIs).
 // The earlier response MIME allowlist still rejects HTML and other payloads.
 const normalizedMime=signatureMime;
 if((declaredMime&&declaredMime!==signatureMime)||(responseType&&!genericType&&responseType!=="image/heif"&&responseType!==signatureMime)){
  // Metadata disagrees; the magic bytes determine the safe file extension.
 }
 return new File([blob],"bottle."+ (normalizedMime==="image/jpeg"?"jpg":normalizedMime.split("/")[1]),{type:normalizedMime});
  }catch(error){fetchError=error;}
 }
 throw fetchError instanceof Error?fetchError:new Error("사진을 읽지 못했어요.");
 }catch(e){
  // Android Camera reports a user-dismissed picker as a rejected promise.
  // Treat only explicit cancellation codes/messages as cancellation; real
  // plugin and permission errors must still reach the fallback UI.
  const error=e as {code?:unknown;message?:unknown}|null;
  const code=typeof error?.code==="string"?error.code:"";
  const message=typeof error?.message==="string"?error.message:"";
  if(/^(?:OS-PLUG-CAMR-0006|OS-PLUG-CANC|USER_CANCELLED|CANCELED|CANCELLED)$/i.test(code)||/^(?:user\s+cancel(?:led|ed)?(?:\s+(?:the\s+)?(?:picker|camera|photo\s+picker))?|cancel(?:led|ed)?|(?:사용자\s*취소(?:했어요|됨)?|취소됨))\.?$/i.test(message.trim()))return undefined;
  throw e;
 }
}
