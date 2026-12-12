import { useAndroidBack } from "../hooks/useAndroidBack";
import { lookupExternalProduct,type ExternalProduct } from "../lib/externalProduct";
import { useRef,useState,useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { detectBarcode,normalizeBarcode,validBarcode,barcodeKey } from "../lib/barcode";
import { useConfirmLeave,useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { BottleEditor } from "../components/BottleEditor";
import type { Bottle } from "../types";
export function BarcodePage({bottles,onSave,onBack}:{bottles:Bottle[];onSave:(b:Bottle)=>Promise<boolean>;onBack:()=>void}){
 const [external,setExternal]=useState<ExternalProduct>();const [externalMessage,setExternalMessage]=useState("");const lookup=useRef<AbortController>();
 const [code,setCode]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [seed,setSeed]=useState<Bottle>();const file=useRef<HTMLInputElement>(null);const token=useRef(0);const leave=useConfirmLeave();
 useUnsavedChanges(!!code||busy);useEffect(()=>()=>{token.current++;lookup.current?.abort()},[]);
 function handleBack(){
  if(busy){token.current++;lookup.current?.abort();lookup.current=undefined;setBusy(false);setError("");setExternalMessage("바코드 확인을 취소했어요.");}
  else if(seed)leave(()=>setSeed(undefined));
  else leave(onBack);
  return true;
 }
 useAndroidBack(20,handleBack);
 async function scan(photo?:File){if(!photo)return;const n=++token.current;setBusy(true);setError("");try{const v=await detectBarcode(photo);if(n===token.current){setCode(v);setExternal(undefined);setExternalMessage("");}}catch(e){if(n===token.current)setError(e instanceof Error?e.message:"인식 실패");}finally{if(n===token.current)setBusy(false);}}
 function capture(){setError("");file.current?.click();}
 const normalized=normalizeBarcode(code);const match=validBarcode(normalized)?bottles.find(b=>b.barcode&&barcodeKey(b.barcode)===barcodeKey(normalized)):undefined;
 async function searchExternal(){if(busy||!validBarcode(normalized))return;const n=++token.current;lookup.current?.abort();const ctrl=new AbortController();lookup.current=ctrl;const timer=window.setTimeout(()=>ctrl.abort(),10000);setBusy(true);setExternal(undefined);setExternalMessage("");setError("");try{const result=await lookupExternalProduct(normalized,ctrl.signal);if(n===token.current){setExternal(result);setExternalMessage(result?"외부 등록 정보입니다. 실제 주류인지 라벨과 비교해 주세요.":"검색된 제품이 없습니다. 직접 등록해 주세요.");}}catch(e){if(n===token.current)setExternalMessage("외부 검색을 완료하지 못했어요. 직접 등록할 수 있습니다.");}finally{clearTimeout(timer);if(n===token.current)setBusy(false);}}
 function choose(useExternal=false){if(!validBarcode(normalized)){setError("8·12·13·14자리 바코드와 체크 숫자를 확인해 주세요.");return;}setError("");setSeed({id:"barcode-draft",name:useExternal?external?.name??"":match?.name??"",shortName:useExternal?external?.name??"":match?.shortName??"",brand:useExternal?external?.brand??"":match?.brand??"",category:useExternal?"other":match?.category??"other",country:useExternal?"":match?.country??"",region:useExternal?undefined:match?.region,abv:useExternal?0:match?.abv??0,volumeMl:useExternal?0:match?.volumeMl??0,price:0,priceIsUnknown:true,status:"owned",note:useExternal?"":match?.note??"",pairings:useExternal?[]:match?.pairings??[],shape:useExternal?"classic":match?.shape??"classic",tone:useExternal?"clear":match?.tone??"clear",barcode:normalized,entrySource:"manual",sourceLinks:useExternal&&external?[{title:"Open Food Facts · 사용자 등록 정보 (ODbL)",url:external.source}]:undefined});}
 return <main className="page"><header className="topbar"><h1>바코드로 등록</h1><button className="icon-button" aria-label="등록 메뉴로 돌아가기" onClick={handleBack}><ChevronLeft/></button></header>
 {seed?<><p className="intro-copy">같은 코드라도 실제 병의 도수와 용량을 확인하고 등록해 주세요. 기존 보유 기록은 변경되지 않습니다.</p><BottleEditor seed={seed} onSave={onSave} onCancel={()=>setSeed(undefined)}/></>:<>
 <p className="intro-copy">바코드로 내 술장에 저장한 제품 정보를 다시 사용할 수 있어요. 외부 검색은 선택 사항입니다. 검색 버튼을 누르면 바코드만 Open Food Facts에 전송됩니다.</p>
 <input hidden type="file" ref={file} accept="image/*" capture="environment" aria-label="바코드 사진" onChange={e=>{void scan(e.target.files?.[0]);e.target.value="";}}/>
 <button className="secondary-button" disabled={busy} onClick={capture}>바코드 촬영</button>
 <form className="confirm-form" onSubmit={e=>{e.preventDefault();choose();}}><label>바코드 숫자<input inputMode="numeric" maxLength={20} value={code} disabled={busy} onChange={e=>{setCode(e.target.value);setError("");setExternal(undefined);setExternalMessage("");}}/></label>
 {match&&<p>내 술장 등록 제품: {match.name}</p>}<button type="submit" className="camera-button" disabled={busy}>제품 정보 확인</button></form><button className="secondary-button" disabled={busy||!validBarcode(normalized)} onClick={()=>void searchExternal()}>외부 상품 DB 검색</button>{externalMessage&&<p role="status">{externalMessage}</p>}{external&&<section className="detail-section"><h2>{external.name}</h2><p>{external.brand} {external.quantity}</p><a className="source-link" href={external.source} target="_blank" rel="noopener noreferrer">Open Food Facts 원문 (ODbL)</a><button className="camera-button" onClick={()=>choose(true)}>이 외부 후보 사용</button></section>}{busy&&<p role="status">바코드 확인 중…</p>}{error&&<p role="alert" className="form-error">{error}</p>}</>}
 </main>;
}
