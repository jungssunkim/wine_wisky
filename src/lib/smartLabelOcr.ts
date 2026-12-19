import { readLabel, type OcrLanguage, type OcrLayout } from "./labelOcr";
import { labelQuality, labelIsAdequate, reconcileLabelEvidence, type LabelSide } from "./labelQuality";
import { autoScriptModels, supportsScript, autoScriptScore, type OcrSelection } from "./labelScript";

type NativeOcr = { getPlatform?:()=>string; isPluginAvailable?:(name:string)=>boolean;
  nativePromise?:(plugin:string,method:string,options:Record<string,unknown>)=>Promise<unknown>;
  Plugins?:{ LabelText?:{ recognize:(options:Record<string,unknown>)=>Promise<unknown> } } };
function bridge():NativeOcr|undefined {return (window as unknown as {Capacitor?:NativeOcr}).Capacitor;}
export function hasNativeLabelOcr():boolean {
 const cap=bridge();
 return cap?.getPlatform?.()==="android" &&
   !!(cap.Plugins?.LabelText?.recognize || (cap.isPluginAvailable?.("LabelText") && cap.nativePromise));
}
export type LabelOcrReport = {
 engine: "ML Kit" | "Tesseract" | "ML Kit + Tesseract" | "none";
 nativeAttempts: number;
 nativeModelReuses?:number;
 nativeStatus: "not-attempted" | "ok" | "weak" | "error" | "timeout";
 webAttempted: boolean;
 elapsedMs: number;
 selectedModel?: OcrLanguage;
 autoModels?: OcrLanguage[];
 failedModels?:OcrLanguage[];
};
export function formatLabelOcrReport(report:LabelOcrReport):string {
 const elapsed=(report.elapsedMs/1000).toFixed(1)+"초";
 const engine=report.engine==="ML Kit"?"기기 내장 OCR (ML Kit)":report.engine==="Tesseract"?"보조 OCR (Tesseract)":report.engine==="ML Kit + Tesseract"?"내장 + 보조 OCR 보완":"인식 결과 없음";
 const details=[engine,elapsed];
 if(report.autoModels?.length)details.push("자동 문자 모델: "+(report.selectedModel??"eng")+" ("+report.autoModels.length+"개 비교)");
 if(report.failedModels?.length)details.push("오류 모델 건너뜀: "+report.failedModels.join(", "));
 if(report.nativeModelReuses)details.push("내장 모델 재사용 "+report.nativeModelReuses+"회");
 if(report.nativeAttempts>1)details.push("내장 재인식 "+report.nativeAttempts+"회");
 if(report.webAttempted&&report.nativeAttempts)details.push("보조 엔진 비교");
 if(report.nativeStatus==="timeout")details.push("내장 인식 시간 초과");
 else if(report.nativeStatus==="error")details.push("내장 인식 오류");
 return details.join(" · ");
}
/** OCR passes can repeat the same recognized line. Keep the first occurrence
 * so duplicated grape/vintage text does not pollute the editable label. */
function uniqueEvidenceLines(value:string):string {
 const seen=new Set<string>();
 return value.split(/\r?\n/).filter(line=>{
  const key=line.trim().replace(/\s+/g," ").toLocaleUpperCase();
  if(!key)return false;
  if(seen.has(key))return false;
  seen.add(key);return true;
 }).join("\n");
}
export function readSmartLabel(primary:string,retry:string|(()=>string),onProgress:(message:string)=>void,language:OcrSelection,preferNative=true,side:LabelSide="front",layout:OcrLayout="sparse") {
 const started=performance.now();
 const auto=language==="auto";
 let selectedModel:OcrLanguage=auto?"eng":language as OcrLanguage;
 const nativeDeadline=started+25000;
 let report:LabelOcrReport={engine:"none",nativeAttempts:0,nativeStatus:"not-attempted",webAttempted:false,elapsedMs:0,...(auto?{autoModels:[]}: {})};
 const finish=(text:string,engine:LabelOcrReport["engine"])=>{
  report={...report,engine:text.trim()?engine:"none",selectedModel,elapsedMs:Math.max(0,Math.round(performance.now()-started))};
  return uniqueEvidenceLines(text);
 };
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
    const nativePass=async(image:string,model:OcrLanguage=selectedModel)=>{
     if(auto&&performance.now()>=nativeDeadline)throw Error("native OCR timeout");
     report.nativeAttempts++;
     if(auto&&!report.autoModels!.includes(model))report.autoModels!.push(model);
     const args={image,language:model};
     const native=cap.nativePromise?cap.nativePromise("LabelText","recognize",args):cap.Plugins!.LabelText!.recognize(args);
     try{
      const response=await Promise.race([native,cancelSignal,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("native OCR timeout")),auto?Math.max(1,Math.min(15000,nativeDeadline-performance.now())):15000)})]) as {text?:unknown;modelReused?:boolean};
      if(response?.modelReused===true)report.nativeModelReuses=(report.nativeModelReuses??0)+1;
      check();
      return typeof response?.text==="string"?response.text.slice(0,2000).trim():"";
     }finally{clearTimeout(timer);}
    };
    const autoPass=async(model:OcrLanguage)=>{
     try{return await nativePass(primary,model);}
     catch(error){
      check();
      // A timed-out native task may still own the single-flight guard.
      // Do not start another native task until it completes.
      if(error instanceof Error&&error.message==="native OCR timeout")throw error;
      report.failedModels=[...new Set([...(report.failedModels??[]),model])];
      return "";
     }
    };
    nativeText=auto?await autoPass("eng"):await nativePass(primary);
    if(auto&&!labelIsAdequate(nativeText,side)){
     for(const model of autoScriptModels){
      check();
      onProgress("한국어·일본어·중국어 문자 모델을 비교하고 있어요…");
      const candidate=await autoPass(model);
      if(!supportsScript(candidate,model))continue;
      if(autoScriptScore(candidate,model,side)>autoScriptScore(nativeText,selectedModel,side)){
       nativeText=candidate;selectedModel=model;
      }
      if(labelIsAdequate(nativeText,side))break;
     }
    }
    report.nativeStatus=labelIsAdequate(nativeText,side)?"ok":!nativeText&&report.failedModels?.length?"error":"weak";
    if(report.nativeStatus==="ok")return finish(nativeText,"ML Kit");
    if(retry!==primary&&!(auto&&report.failedModels?.includes(selectedModel))){
     onProgress("기기에서 라벨 대비를 높여 다시 읽고 있어요…");
     const retrySource=typeof retry==="function"?retry():retry;
     const enhanced=retrySource===primary?nativeText:await nativePass(retrySource);
     const previous=nativeText;
     if(labelQuality(enhanced,side)>labelQuality(nativeText,side))nativeText=enhanced;
     nativeText=reconcileLabelEvidence(nativeText,nativeText===enhanced?previous:enhanced,side);
     if(labelIsAdequate(nativeText,side)){
      report.nativeStatus="ok";return finish(nativeText,"ML Kit");
     }
    }
   }catch(error){
    check();
    report.nativeStatus=error instanceof Error&&error.message==="native OCR timeout"?"timeout":"error";
   }
   finally{clearTimeout(timer);}
   onProgress("다른 인식 방식으로 글자를 보완하고 있어요…");
  }
  check();
  report.webAttempted=true;
  child=readLabel(primary,onProgress,selectedModel,retry,side,layout);
  try{
   const webText=await child.promise;
   check();
   const useNative=!!nativeText&&labelQuality(nativeText,side)>=labelQuality(webText,side);
   const best=useNative?nativeText:webText;
   const combined=reconcileLabelEvidence(best,useNative?webText:nativeText,side);
   return finish(combined,combined!==best?"ML Kit + Tesseract":useNative?"ML Kit":"Tesseract");
  }catch(error){
   check();
   if(nativeText)return finish(nativeText,"ML Kit");
   throw error;
  }
 };
 const promise=Promise.race([run(),cancelSignal]);
 return {promise,getReport:():LabelOcrReport=>({...report,autoModels:report.autoModels?.slice(),failedModels:report.failedModels?.slice()}),cancel:()=>{
  if(canceled)return;
  canceled=true;
  clearTimeout(timer);
  child?.cancel();
  rejectCancel(new Error("인식을 취소했어요."));
 }};
}
