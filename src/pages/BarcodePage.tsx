import { useRef,useState,useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { detectBarcode,normalizeBarcode,validBarcode,barcodeKey } from "../lib/barcode";
import { isNativeAndroid,nativePhoto } from "../lib/nativeBridge";
import { useConfirmLeave,useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { BottleEditor } from "../components/BottleEditor";
import type { Bottle } from "../types";
export function BarcodePage({bottles,onSave,onBack}:{bottles:Bottle[];onSave:(b:Bottle)=>Promise<boolean>;onBack:()=>void}){
 const [code,setCode]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [seed,setSeed]=useState<Bottle>();const file=useRef<HTMLInputElement>(null);const token=useRef(0);const leave=useConfirmLeave();
 useUnsavedChanges(!!code||busy);useEffect(()=>()=>{token.current++},[]);
 async function scan(photo?:File){if(!photo)return;const n=++token.current;setBusy(true);setError("");try{const v=await detectBarcode(photo);if(n===token.current)setCode(v);}catch(e){if(n===token.current)setError(e instanceof Error?e.message:"인식 실패");}finally{if(n===token.current)setBusy(false);}}
 async function capture(){if(!isNativeAndroid()){file.current?.click();return;}const n=++token.current;setBusy(true);setError("");try{const p=await nativePhoto("CAMERA");if(n===token.current&&p)await scan(p);}catch(e){if(n===token.current)setError(e instanceof Error?e.message:"촬영 실패");}finally{if(n===token.current)setBusy(false);}}
 const normalized=normalizeBarcode(code);const match=validBarcode(normalized)?bottles.find(b=>b.barcode&&barcodeKey(b.barcode)===barcodeKey(normalized)):undefined;
 function choose(){if(!validBarcode(normalized)){setError("8·12·13·14자리 바코드와 체크 숫자를 확인해 주세요.");return;}setError("");setSeed({id:"barcode-draft",name:match?.name??"",shortName:match?.shortName??"",brand:match?.brand??"",category:match?.category??"other",country:match?.country??"",region:match?.region,abv:match?.abv??0,volumeMl:match?.volumeMl??0,price:0,priceIsUnknown:true,status:"owned",note:match?.note??"",pairings:match?.pairings??[],shape:match?.shape??"classic",tone:match?.tone??"clear",barcode:normalized,entrySource:"manual"});}
 return <main className="page"><header className="topbar"><h1>바코드로 등록</h1><button className="icon-button" aria-label="등록 메뉴로 돌아가기" onClick={()=>leave(onBack)}><ChevronLeft/></button></header>
 {seed?<><p className="intro-copy">같은 코드라도 실제 병의 도수와 용량을 확인하고 등록해 주세요. 기존 보유 기록은 변경되지 않습니다.</p><BottleEditor seed={seed} onSave={onSave} onCancel={()=>setSeed(undefined)}/></>:<>
 <p className="intro-copy">바코드로 내 술장에 저장한 제품 정보를 다시 사용할 수 있어요. 외부 상품 DB 검색은 아직 지원하지 않습니다.</p>
 <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp" capture="environment" aria-label="바코드 사진" onChange={e=>{void scan(e.target.files?.[0]);e.target.value="";}}/>
 <button className="secondary-button" disabled={busy} onClick={()=>void capture()}>바코드 촬영</button>
 <form className="confirm-form" onSubmit={e=>{e.preventDefault();choose();}}><label>바코드 숫자<input inputMode="numeric" maxLength={20} value={code} onChange={e=>{setCode(e.target.value);setError("");}}/></label>
 {match&&<p>내 술장 등록 제품: {match.name}</p>}<button type="submit" className="camera-button" disabled={busy}>제품 정보 확인</button></form>{busy&&<p role="status">바코드 확인 중…</p>}{error&&<p role="alert" className="form-error">{error}</p>}</>}
 </main>;
}
