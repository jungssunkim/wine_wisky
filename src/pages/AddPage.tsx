import { useAndroidBack } from "../hooks/useAndroidBack";
import { categories } from "../data/categories";
import { BarcodePage } from "./BarcodePage";
import { useConfirmLeave, useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { productCatalog, makeScanDraft, searchCatalog } from "../data/productCatalog";
import { ScanPage } from "./ScanPage";
import { BottleEditor } from "../components/BottleEditor";
import { useEffect, useState } from "react";
import { Camera, ChevronLeft, Wine } from "lucide-react";
import { BottleFigure } from "../components/BottleFigure";
import { bottles } from "../data/mockBottles";
import type { Bottle } from "../types";

export function AddPage({ onSave,bottles:collection }: { bottles:Bottle[];onSave: (bottle: Bottle) => Promise<boolean> }) {
  const [step, setStep] = useState<"camera" | "analyzing" | "candidates" | "confirm" | "manual" | "scan" | "search" | "barcode">("camera");
  const [catalogCategory,setCatalogCategory]=useState("all");
  const [query, setQuery] = useState("");
  const [seed, setSeed] = useState<Bottle>();
  const [selected, setSelected] = useState(bottles[0]);
  const [name, setName] = useState(bottles[0].name);
  const [price, setPrice] = useState(String(bottles[0].price));
  const leave=useConfirmLeave();
  useUnsavedChanges(step==="confirm"&&(name!==selected.name||price!==String(selected.price)));
  useAndroidBack(10, () => {
    if (step==="camera" || step==="scan" || step==="barcode") return false;
    leave(() => {
      if (step==="confirm") setStep("candidates");
      else if (step==="search" && seed) setSeed(undefined);
      else { setSeed(undefined); setStep("camera"); }
    });
    return true;
  });
  useEffect(() => {
    if (step !== "analyzing") return;
    const timer = window.setTimeout(() => setStep("candidates"), 900);
    return () => window.clearTimeout(timer);
  }, [step]);
  if (step === "barcode") return <BarcodePage bottles={collection} onSave={onSave} onBack={()=>setStep("camera")} />;
  if (step === "scan") return <ScanPage bottles={collection} onSave={onSave} onBack={() => setStep("camera")} />;
  if (step === "search") return <main className="page"><header className="topbar"><h1>제품명 검색</h1><button className="icon-button" aria-label="등록 메뉴로 돌아가기" onClick={() => leave(()=>{setSeed(undefined);setStep("camera");})}><ChevronLeft /></button></header>
    {seed ? <BottleEditor seed={seed} onSave={onSave} onCancel={() => setSeed(undefined)} /> : <><p className="intro-copy">앱에 등록된 공식 출처 제품 {productCatalog.length}종을 검색합니다. 전체 웹 검색이 아닙니다.</p><label className="cabinet-search"><input aria-label="제품명 검색" value={query} onChange={e => setQuery(e.target.value)} placeholder="제품명 또는 브랜드" /></label><label>주류 분류<select aria-label="검색 주류 분류" value={catalogCategory} onChange={e=>setCatalogCategory(e.target.value)}><option value="all">전체</option>{categories.filter(c=>productCatalog.some(p=>(p.category??"whisky")===c.value)).map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>{searchCatalog(query,catalogCategory).length===0&&<p role="status">일치하는 제품이 없어요. 직접 등록해 주세요.</p>}{searchCatalog(query,catalogCategory).map(p => <div className="scan-candidate" key={p.id}><h3>{p.name}</h3><a className="source-link" href={p.source} target="_blank" rel="noopener noreferrer">공식 정보</a><button className="camera-button" onClick={() => setSeed(makeScanDraft("",undefined,p))}>이 제품 선택</button></div>)}<button className="secondary-button" onClick={() => setStep("manual")}>직접 등록</button></>}
    </main>;
  if (step === "manual") return <main className="page"><header className="topbar"><div><span className="eyebrow">YOUR OWN BOTTLE</span><h1>내 술 직접 등록</h1></div><button className="icon-button" aria-label="등록 메뉴로 돌아가기" onClick={() => leave(()=>setStep("camera"))}><ChevronLeft /></button></header><BottleEditor onSave={onSave} onCancel={() => setStep("camera")} /></main>;
  return <main className="page">
    <header className="topbar"><div><span className="eyebrow">CAMERA FIRST</span><h1>새로운 한 병</h1></div>{step !== "camera" && <button className="icon-button" aria-label="촬영으로 돌아가기" onClick={() => leave(()=>setStep("camera"))}><ChevronLeft /></button>}</header>
    <p className="intro-copy">사진 없이도 제품명·종류·도수·용량만 입력해 바로 등록할 수 있어요. 카메라나 사진 인식은 선택 기능입니다.</p>
    {step === "camera" && <section className="camera-stage">
      <button className="camera-button" onClick={() => setStep("scan")}><Camera size={24} />사진으로 술 찾기 · 영문 라벨</button>
      <button className="secondary-button" onClick={()=>setStep("barcode")}>바코드로 등록</button>
      <button className="secondary-button" onClick={() => setStep("search")}>제품명으로 검색</button>
      <button className="camera-button" onClick={() => setStep("manual")}><Camera size={24} />내 술 직접 등록 · 사진 첨부</button>
      <p className="intro-copy demo-caption">아래는 예시 제품으로 진행하는 사진 인식 데모입니다.</p>
      <div className="scan-frame"><div className="scan-corner tl" /><div className="scan-corner tr" /><div className="scan-corner bl" /><div className="scan-corner br" /><div className="scan-placeholder"><Wine size={72} strokeWidth={1} /><p>라벨이 잘 보이도록<br />술병 전체를 맞춰주세요</p></div><div className="scan-line" /></div>
      <button className="camera-button" onClick={() => setStep("analyzing")}><Camera size={24} />예시 사진으로 촬영 체험</button>
      <button className="secondary-button" onClick={() => setStep("candidates")}>예시 제품 목록에서 선택</button>
    </section>}
    {step === "analyzing" && <section className="scan-frame analyzing" role="status"><Wine size={56} /><h2>라벨을 살펴보는 중…</h2><p>예시 제품 후보를 준비하고 있어요.</p><button className="secondary-button" onClick={() => leave(()=>setStep("camera"))}>취소</button></section>}
    {step === "candidates" && <section><h2>어떤 제품인가요?</h2><p className="intro-copy">라벨과 용량을 비교한 뒤 선택해 주세요.</p>{bottles.slice(0, 3).map(bottle => <button className="candidate" key={bottle.id} onClick={() => { setSelected(bottle); setName(bottle.name); setPrice(String(bottle.price)); setStep("confirm"); }}><BottleFigure bottle={bottle} /><span><strong>{bottle.name}</strong><small>{bottle.country} · {bottle.abv}% · {bottle.volumeMl} ml</small><small>출처: 앱에 포함된 예시 데이터</small></span></button>)}</section>}
    {step === "confirm" && <form className="confirm-form" onSubmit={async e => { e.preventDefault(); if (!name.trim()) return; await onSave({...selected, id: crypto.randomUUID(), name: name.trim(), shortName: name.trim() === selected.name ? selected.shortName : name.trim(), price: Number(price), status: "owned", rating: undefined, tastingNote: undefined, finishedAt: undefined}); }}>
      <BottleFigure bottle={selected} /><h2>내 술장에 들이기</h2>
      <label>제품명<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>구매 가격 (원)<input type="number" required min="0" max="1000000000" step="1" value={price} onChange={e => setPrice(e.target.value)} /></label>
      <p>{selected.country} · {selected.abv}% · {selected.volumeMl} ml</p><p className="intro-copy">{selected.note}<br />출처: 앱 예시 데이터. 실제 제품 식별 결과나 실시간 가격이 아닙니다.</p>
      <button className="camera-button" type="submit">이 제품이 맞아요 · 술장에 추가</button><button className="secondary-button" type="button" onClick={() => leave(()=>setStep("candidates"))}>다른 후보 선택</button>
    </form>}
  </main>;
}
