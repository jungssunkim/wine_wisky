import { readLabel, type OcrLanguage } from "./labelOcr";
import { extractLabelFields } from "./labelFields";

type NativeOcr = { getPlatform?:()=>string; isPluginAvailable?:(name:string)=>boolean;
  nativePromise?:(plugin:string,method:string,options:Record<string,unknown>)=>Promise<unknown>;
  Plugins?:{ LabelText?:{ recognize:(options:Record<string,unknown>)=>Promise<unknown> } } };
function bridge():NativeOcr|undefined {return (window as unknown as {Capacitor?:NativeOcr}).Capacitor;}
export function hasNativeLabelOcr():boolean {
 const cap=bridge();
 return cap?.getPlatform?.()==="android" &&
   !!(cap.Plugins?.LabelText?.recognize || (cap.isPluginAvailable?.("LabelText") && cap.nativePromise));
}
function textScore(text:string):number {
 const hints=extractLabelFields(text);
 const count=(text.match(/[\p{L}\p{N}]/gu)??[]).length;
 return Math.min(count,100) + 25*[hints.category,hints.ingredients,hints.country,hints.region,hints.vintage,hints.abv,hints.volumeMl].filter(v=>v!==undefined).length;
}
function adequate(text:string):boolean {
 const count=(text.match(/[\p{L}\p{N}]/gu)??[]).length;
 const hints=extractLabelFields(text);
 return count>=24 && !!hints.category && !!(hints.ingredients||hints.abv||hints.volumeMl||hints.ageYears||hints.country||hints.vintage);
}
export function readSmartLabel(primary:string,retry:string,onProgress:(message:string)=>void,language:OcrLanguage,preferNative=true) {
 let canceled=false;
 let child:ReturnType<typeof readLabel>|undefined;
 let rejectCancel:(error:Error)=>void=()=>{};
 let timer:ReturnType<typeof setTimeout>|undefined;
 const cancelSignal=new Promise<never>((_,reject)=>{rejectCancel=reject});
 const check=()=>{if(canceled)throw new Error("인식을 취소했어요.");};
 const run=async()=>{
  let nativeText="";
  if(preferNative&&hasNativeLabelOcr()){
   try{
    onProgress("기기 내장 문자 인식으로 라벨을 읽고 있어요…");
    const cap=bridge()!;
    const nativePass=async(image:string)=>{
     const args={image,language};
     const native=cap.nativePromise?cap.nativePromise("LabelText","recognize",args):cap.Plugins!.LabelText!.recognize(args);
     try{
      const response=await Promise.race([native,cancelSignal,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("native OCR timeout")),15000)})]) as {text?:unknown};
      check();
      return typeof response?.text==="string"?response.text.slice(0,2000).trim():"";
     }finally{clearTimeout(timer);}
    };
    nativeText=await nativePass(primary);
    if(adequate(nativeText))return nativeText;
    if(retry!==primary){
     onProgress("기기에서 라벨 대비를 높여 다시 읽고 있어요…");
     const enhanced=await nativePass(retry);
     if(textScore(enhanced)>textScore(nativeText))nativeText=enhanced;
     if(adequate(nativeText))return nativeText;
    }
   }catch{check();}
   finally{clearTimeout(timer);}
   onProgress("다른 인식 방식으로 글자를 보완하고 있어요…");
  }
  check();
  child=readLabel(primary,onProgress,language,retry);
  try{
   const webText=await child.promise;
   check();
   return nativeText&&textScore(nativeText)>textScore(webText)?nativeText:webText;
  }catch(error){
   check();
   if(nativeText)return nativeText;
   throw error;
  }
 };
 const promise=Promise.race([run(),cancelSignal]);
 return {promise,cancel:()=>{
  if(canceled)return;
  canceled=true;
  clearTimeout(timer);
  child?.cancel();
  rejectCancel(new Error("인식을 취소했어요."));
 }};
}
