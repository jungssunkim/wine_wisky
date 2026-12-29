import { DuplicateReview, type DuplicateChoice } from "./components/DuplicateReview";
import { StockQuantity } from "./components/StockQuantity";
import { BottleLifecycle } from "./components/BottleLifecycle";
import { hasCompletionHistory, latestCompletionDate } from "./lib/bottleLifecycle";
import { duplicateCandidates, mergeAdditionalPurchase } from "./lib/duplicateBottle";
import { PurchaseHistory } from "./components/PurchaseHistory";
import { AndroidBackProvider, useAndroidBack } from "./hooks/useAndroidBack";
import { ExpiryPanel } from "./components/ExpiryPanel";
import { MyPage } from "./pages/MyPage";
import { UnsavedChangesProvider, useConfirmLeave } from "./hooks/useUnsavedChanges";
import { DeleteBottle } from "./components/DeleteBottle";
import { SortControl } from "./components/SortControl";
import { matchesBottle, matchesInventory, sortBottles, type SortOrder, type InventoryFilter } from "./lib/collection";
import { RemainingVolumeEditor } from "./components/RemainingVolumeEditor";
import { InventoryList } from "./components/InventoryList";
import { isNativeAndroid } from "./lib/nativeBridge";
import { PairingPage } from "./pages/PairingPage";
import { BackupPage } from "./pages/BackupPage";
import { BottleEditor } from "./components/BottleEditor";
import { categories } from "./data/categories";
import { BottleFigure } from "./components/BottleFigure";
import { AddPage } from "./pages/AddPage";
import { useRef, useState } from "react";
import {
  Camera, ChevronLeft, ChevronRight, GlassWater, History, Home,
  Search, Sparkles, UtensilsCrossed, Wine, UserRound
} from "lucide-react";
import { useCabinet } from "./hooks/useCabinet";
import { useDemoCabinet } from "./hooks/useDemoCabinet";
import { BottleJournal } from "./components/BottleJournal";
import type { Bottle } from "./types";

type Tab = "cabinet" | "history" | "add" | "pairing" | "backup" | "my";
type Screen = { type: "tab"; tab: Tab } | { type: "detail"; bottle: Bottle; from: Tab };

export function Header({ title, eyebrow, onBack }: { title: string; eyebrow?: string; onBack?: () => void }) {
  return (
    <header className="topbar">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
      </div>
      {onBack ? (
        <button className="icon-button" onClick={onBack} aria-label="뒤로"><ChevronLeft size={20} /></button>
      ) : <Wine size={22} className="header-mark" aria-hidden="true" />}
    </header>
  );
}

type CabinetView = {query:string;order:SortOrder;category:string;layout:"shelf"|"list";inventory:InventoryFilter};
type HistoryView = {query:string;order:SortOrder};
function Cabinet({ onBottle, bottles, onBackup, view, onView, trial }: { onBottle: (bottle: Bottle) => void; bottles: Bottle[]; onBackup: () => void; view:CabinetView;onView:(v:CabinetView)=>void; trial:boolean }) {
  const {query,order,category,layout,inventory}=view;
  const setQuery=(query:string)=>onView({...view,query});
  const setOrder=(order:SortOrder)=>onView({...view,order});
  const setCategory=(category:string)=>onView({...view,category});
  const owned = bottles.filter((b) => b.status === "owned");
  const filtered = sortBottles(owned.filter(b => (category === "all" || b.category === category) && matchesInventory(b, inventory) && matchesBottle(b, query)), order);
  const shelves = Array.from({length: Math.ceil(filtered.length / 3)}, (_, i) => filtered.slice(i * 3, i * 3 + 3));

  return (
    <main className="page">
      <Header title="나의 술장" eyebrow="PRIVATE COLLECTION" />
      <div className="cabinet-save-row"><p className="local-save-note">{trial ? "체험용 임시 데이터" : isNativeAndroid() ? "이 기기에 저장됩니다" : "이 브라우저에 저장됩니다"}</p><button className="text-button" onClick={onBackup}>백업·복원</button></div>
      <section className="collection-summary">
        <div><span>현재 보유</span><strong>{owned.reduce((sum,b)=>sum+(b.quantity??1),0)}병의 컬렉션</strong></div>
        <div className="summary-badge"><Sparkles size={16} /> 취향을 담은 선반</div>
      </section>
      <label className="cabinet-search"><Search size={18} /><input aria-label="술 검색" placeholder="술 이름, 브랜드, 원산지 검색" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="filter-row" aria-label="술 종류">{[{value: "all", label: "전체"}, ...categories.filter(c => owned.some(b => b.category === c.value))].map(({value, label}) => <button key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>{label}</button>)}</div>
      <div className="inventory-controls">
        <div className="inventory-view-toggle" role="group" aria-label="술장 보기">
          <button type="button" aria-pressed={layout === "shelf"} onClick={() => onView({...view,layout:"shelf"})}>선반 보기</button>
          <button type="button" aria-pressed={layout === "list"} onClick={() => onView({...view,layout:"list"})}>목록 보기</button>
        </div>
        <label className="inventory-filter">재고 상태<select aria-label="재고 상태" value={inventory} onChange={e => onView({...view,inventory:e.target.value as InventoryFilter})}>
          <option value="all">모든 재고</option><option value="opened">개봉 기록 있음</option><option value="unrecorded">개봉 정보 없음</option><option value="low">잔량 25% 이하</option><option value="favorite">즐겨찾기</option>
        </select></label>
      </div>
      <div className="inventory-results">
        <span role="status">검색 결과 {filtered.length}종 · {filtered.reduce((n,b)=>n+(b.quantity??1),0)}병</span>
        <SortControl value={order} onChange={setOrder} />
        {(query || category!=="all" || inventory!=="all" || order!=="default") && <button type="button" className="text-button" onClick={()=>onView({...view,query:"",category:"all",inventory:"all",order:"default"})}>필터 초기화</button>}
      </div>
      <ExpiryPanel bottles={bottles} onBottle={onBottle}/>
      {layout === "list" ? (filtered.length ? <InventoryList bottles={filtered} onBottle={onBottle} /> : <p className="empty-state">조건에 맞는 술이 없어요.<br />다른 이름이나 종류로 찾아보세요.</p>) : <section className="cabinet-shell" aria-label="보유 술 선반">
        {!filtered.length && <p className="empty-state">조건에 맞는 술이 없어요.<br />다른 이름이나 종류로 찾아보세요.</p>}
        <div className="cabinet-top-glow" />
        {shelves.map((shelf, i) => (
          <div className="shelf" key={i}>
            <div className="shelf-bottles">
              {shelf.map((bottle) => (
                <BottleFigure bottle={bottle} key={bottle.id} onClick={() => onBottle(bottle)} />
              ))}
            </div>
            <div className="shelf-board" />
          </div>
        ))}
      </section>}
      {owned.length > 0 && <section className="section-block">
        <div className="section-title-row">
          <div><span className="eyebrow">QUICK PICK</span><h2>오늘 한 잔</h2></div>
          <button className="text-button" onClick={() => onBottle(owned[0])}>자세히 보기 <ChevronRight size={16} /></button>
        </div>
        <div className="recommend-card">
          <div>
            <span className="recommend-kicker">Tonight's pick</span>
            <h3>{owned[0].shortName}</h3>
            <p>{owned[0].note}</p>
          </div>
          <GlassWater size={34} />
        </div>
      </section>}
    </main>
  );
}

function HistoryPage({ onBottle, bottles,view,onView }: { onBottle: (bottle: Bottle) => void; bottles: Bottle[];view:HistoryView;onView:(v:HistoryView)=>void }) {
  const {query,order}=view;
  const setQuery=(query:string)=>onView({...view,query});
  const setOrder=(order:SortOrder)=>onView({...view,order});
  const allFinished = bottles.filter(hasCompletionHistory);
  const finished = sortBottles(allFinished.filter(b => matchesBottle(b, query)), order);
  return (
    <main className="page">
      <Header title="비워낸 기록" eyebrow="TASTED & REMEMBERED" />
      <p className="intro-copy">다 마신 술도 사라지지 않아요. 당신의 취향이 쌓인 선반입니다.</p>
      <label className="cabinet-search"><Search size={18} /><input aria-label="기록 검색" value={query} onChange={e => setQuery(e.target.value)} placeholder="술 이름, 브랜드, 원산지, 시음 메모 검색" /></label>
      <SortControl value={order} onChange={setOrder} />
      {allFinished.length > 0 && !finished.length && <p className="empty-state">검색에 맞는 기록이 없어요.</p>}
      {!allFinished.length && <p className="empty-state">아직 비워낸 병이 없어요.<br />술 상세에서 다 마신 술을 기록해 보세요.</p>}
      <section className="empty-grid">
        {finished.map((bottle) => (
          <div className="empty-card" key={bottle.id}>
            <BottleFigure bottle={bottle} empty onClick={() => onBottle(bottle)} />
            <div className="empty-meta">
              <strong>{bottle.name}</strong>
              <span>{latestCompletionDate(bottle) ?? bottle.finishedAt}</span>
              {!!bottle.completionHistory?.length && <span>완병 기록 {bottle.completionHistory.length}병{bottle.status === "owned" ? " · 현재 보유 "+(bottle.quantity??1)+"병" : ""}</span>}
              {bottle.rating !== undefined && <span>★ {bottle.rating.toFixed(1)}</span>}
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}

function DetailPage({ bottle, onBack, onUpdate, onDelete }: { bottle: Bottle; onBack: () => void; onUpdate: (bottle: Bottle) => Promise<boolean>; onDelete: () => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [pourSaving, setPourSaving] = useState(false);
  const leave=useConfirmLeave();
  async function recordPour(ml: 30 | 50) {
    if (pourSaving || bottle.status !== "owned") return;
    const remaining = bottle.remainingMl ?? bottle.volumeMl;
    if (!Number.isFinite(remaining) || remaining <= 0) return;
    setPourSaving(true);
    try {
      // A pour never marks a bottle finished automatically; the user decides
      // when to close the bottle and keep its tasting history.
      await onUpdate({...bottle, openedAt: bottle.openedAt || new Date().toISOString().slice(0,10),
        remainingMl: Math.max(0, remaining - ml)});
    } finally { setPourSaving(false); }
  }
  useAndroidBack(10, () => {
    if (!editing) return false;
    leave(() => setEditing(false));
    return true;
  });
  if (editing) return <main className="page"><Header title="술 정보 수정" eyebrow="EDIT BOTTLE" onBack={() => leave(()=>setEditing(false))} /><BottleEditor initial={bottle} onCancel={() => setEditing(false)} onSave={async updated => { const saved = await onUpdate(updated); if (saved) setEditing(false); return saved; }} /></main>;
  return (
    <main className="page detail-page">
      <Header title="한 병의 이야기" eyebrow={bottle.category.toUpperCase()} onBack={onBack} />
      <button className="text-button edit-bottle-button" onClick={() => leave(()=>setEditing(true))}>술 정보 수정</button>
      <section className="detail-hero">
        <div className="detail-bottle-stage"><BottleFigure bottle={bottle} empty={bottle.status === "finished"} /></div>
        <div className="detail-headline">
          <span>{bottle.brand}</span>
          <p className="bottle-status">{bottle.status === "finished" ? `완병 · ${bottle.finishedAt ?? "날짜 미입력"}` : bottle.status === "wishlist" ? "구매 예정" : "보유 중"}</p>
          <h2>{bottle.name}</h2>
          <div className="detail-tags">
            <span>{bottle.country || "원산지 미입력"}</span><span>{bottle.region ?? categories.find(c => c.value === bottle.category)?.label ?? bottle.category}</span><span>{bottle.abv}%</span>
          </div>
        </div>
      </section>
      <section className="detail-section">
        <span className="eyebrow">PROFILE</span>
        <p className="detail-note">{bottle.note}</p>
        <div className="stat-grid">
          <div><span>보유 수량</span><strong>{bottle.status!=="owned"?0:bottle.quantity??1}병</strong></div>
          <div><span>용량</span><strong>{bottle.volumeMl} ml</strong></div>
          <div><span>도수</span><strong>{bottle.abv}%</strong></div>
          <div><span>{bottle.entrySource === "manual" ? "구매 가격" : "예시 구매 가격"}</span><strong>{bottle.priceIsUnknown ? "미입력" : "₩" + bottle.price.toLocaleString()}</strong></div>
          <div><span>내 평점</span><strong>{bottle.rating !== undefined ? "★ " + bottle.rating : "—"}</strong></div>
        </div>
      </section>
      <section className="detail-section">
        <span className="eyebrow">PAIRING</span>
        <div className="chip-row">{bottle.pairings.map((p) => <span className="chip" key={p}>{p}</span>)}</div>
      </section>
      <section className="detail-section">
        <span className="eyebrow">PURCHASE & AGE</span>
        <dl className="purchase-details">
          <div><dt>구매일</dt><dd>{bottle.purchaseDate ?? "미입력"}</dd></div>
          <div><dt>구매처</dt><dd>{bottle.purchasePlace || "미입력"}</dd></div>
          <div><dt>숙성 연수</dt><dd>{bottle.ageYears === undefined ? "미입력" : bottle.ageYears + "년"}</dd></div>
          <div><dt>빈티지</dt><dd>{bottle.vintage ?? "미입력"}</dd></div>
        </dl>
      </section>
      {bottle.entrySource === "manual" && bottle.status !== "wishlist" && <PurchaseHistory key={"purchase-"+bottle.id} bottle={bottle} onUpdate={onUpdate} />}
      {(bottle.style || bottle.ingredients || bottle.storageMethod || bottle.bestBefore || bottle.pasteurization) && <section className="detail-section">
        <span className="eyebrow">주류별 정보</span>
        <dl className="purchase-details">
          {bottle.style && <div><dt>세부 스타일</dt><dd>{bottle.style}</dd></div>}
          {bottle.ingredients && <div><dt>{bottle.category === "wine" ? "포도 품종" : "원재료"}</dt><dd>{bottle.ingredients}</dd></div>}
          {bottle.storageMethod && <div><dt>보관 방법</dt><dd>{bottle.storageMethod}</dd></div>}
          {bottle.bestBefore && <div><dt>라벨 표시 기한</dt><dd>{bottle.bestBefore}</dd></div>}
          {bottle.pasteurization && <div><dt>살균 여부</dt><dd>{bottle.pasteurization === "pasteurized" ? "살균" : "비살균"}</dd></div>}
        </dl>
      </section>}
      {(bottle.openedAt || bottle.remainingMl !== undefined) && <section className="detail-section"><span className="eyebrow">개봉 및 잔량</span><dl className="purchase-details"><div><dt>개봉일</dt><dd>{bottle.openedAt ?? "미입력"}</dd></div><div><dt>남은 용량</dt><dd>{bottle.remainingMl === undefined ? "미입력" : bottle.remainingMl + " ml / " + bottle.volumeMl + " ml"}</dd></div></dl></section>}
      {bottle.status === "owned" && <StockQuantity bottle={bottle} onUpdate={onUpdate}/>}
      {(bottle.status === "owned" || !!bottle.completionHistory?.length) && <BottleLifecycle key={"lifecycle-"+bottle.id} bottle={bottle} onUpdate={onUpdate} />}
      {bottle.status === "owned" && <section className="detail-section" aria-label="빠른 잔량 기록">
        <span className="eyebrow">QUICK POUR</span>
        <h2>한 잔 기록</h2>
        <p>현재 잔량: {bottle.remainingMl === undefined ? "미기록" : bottle.remainingMl + " ml"} / {bottle.volumeMl} ml</p>
        <div className="chip-row">
          <button className="secondary-button" disabled={pourSaving || (bottle.remainingMl ?? bottle.volumeMl) <= 0} onClick={() => void recordPour(30)}>30 ml 마심</button>
          <button className="secondary-button" disabled={pourSaving || (bottle.remainingMl ?? bottle.volumeMl) <= 0} onClick={() => void recordPour(50)}>50 ml 마심</button>
        </div>
        {bottle.remainingMl === undefined && <p className="backup-help">잔량을 기록하지 않은 병의 빠른 차감은 전체 용량을 기준으로 시작합니다.</p>}
        <p className="intro-copy">남은 양이 부족하면 0 ml로 기록합니다. 완병 처리는 별도로 진행하세요.</p>
        <RemainingVolumeEditor bottle={bottle} disabled={pourSaving} onUpdate={onUpdate} />
      </section>}
      <button className="secondary-button" onClick={()=>onUpdate({...bottle,favorite:!bottle.favorite})}>{bottle.favorite?"즐겨찾기 해제":"즐겨찾기 추가"}</button>
      {bottle.status==="wishlist" && <p className="intro-copy">구매 예정 항목입니다. 도수·용량은 등록용 기본값일 수 있으니 구매 시 실제 라벨을 확인하세요.</p>}
      {bottle.barcode&&<section className="detail-section"><h2>제품 바코드</h2><p>{bottle.barcode}</p></section>}
      <DeleteBottle name={bottle.name} onDelete={onDelete} />
      {bottle.status !== "wishlist" && <BottleJournal key={"journal-"+bottle.id} bottle={bottle} onUpdate={onUpdate} />}
      {bottle.status === "wishlist" && <button className="camera-button" onClick={()=>setEditing(true)}>구매 등록 · 정보 확인</button>}
      <section className="detail-section source-preview">
        <span className="eyebrow">PRODUCT SOURCES</span>
        {bottle.sourceLinks?.map(link => <a className="source-link" key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">{link.title} ↗</a>)}
        <p>{bottle.entrySource === "manual" ? "직접 확인·입력한 정보입니다. 참고 링크가 있으면 원문과 실제 병을 함께 확인해 주세요." : "앱에 포함된 예시 제품 정보입니다. 실제 제품 식별 기능에서는 공식 홈페이지와 참고 출처를 표시할 예정입니다."}</p>
      </section>
    </main>
  );
}

function BottomNav({ active, onChange }: { active: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav className="bottom-nav" aria-label="주요 메뉴">
      <button className={active === "cabinet" ? "active" : ""} onClick={() => onChange("cabinet")}><Home size={20} /><span>술장</span></button>
      <button className={active === "history" ? "active" : ""} onClick={() => onChange("history")}><History size={20} /><span>기록</span></button>
      <button className={"nav-add " + (active === "add" ? "active" : "")} onClick={() => onChange("add")} aria-label="술 추가"><Camera size={23} /></button>
      <button className={active === "pairing" ? "active" : ""} onClick={() => onChange("pairing")}><UtensilsCrossed size={20} /><span>페어링</span></button>
      <button className={active==="my"?"active":""} onClick={()=>onChange("my")}><UserRound size={20}/><span>MY</span></button>
    </nav>
  );
}

export default function App() { return <UnsavedChangesProvider><AndroidBackProvider><CabinetWorkspace /></AndroidBackProvider></UnsavedChangesProvider>; }
const TRIAL_DISMISSED = "wine-wisky:trial-dismissed:v1";
function CabinetWorkspace() {
  const actual = useCabinet();
  const trial = useDemoCabinet();
  const [mode,setMode] = useState<"actual"|"trial"|undefined>(() => {
    try { return localStorage.getItem(TRIAL_DISMISSED)==="yes"?"actual":undefined; } catch { return undefined; }
  });
  // Both browser and Android use the same isolated, opt-in demo workspace.
  const canTry = !actual.loading && !actual.saving && !actual.storageBlocked;
  const inTrial = canTry && mode==="trial";
  function switchMode() {
    if (inTrial) {
      try { localStorage.setItem(TRIAL_DISMISSED,"yes"); } catch { /* Selection still works for this session. */ }
      setMode("actual");
    } else { trial.reset(); setMode("trial"); }
  }
  return <CabinetApp key={inTrial?"trial":"actual"} cabinet={inTrial?trial:actual}
    trial={inTrial} canTry={canTry && !actual.storageBlocked} onSwitchMode={switchMode} onResetTrial={trial.reset}/>;
}
function CabinetApp({cabinet,trial,canTry,onSwitchMode,onResetTrial}:{
  cabinet:ReturnType<typeof useCabinet>;trial:boolean;canTry:boolean;onSwitchMode:()=>void;onResetTrial:()=>void;
}) {
  const leave=useConfirmLeave();
  const [cabinetView,setCabinetView]=useState<CabinetView>({query:"",order:"default",category:"all",layout:"shelf",inventory:"all"});
  const [historyView,setHistoryView]=useState<HistoryView>({query:"",order:"default"});
  const [pairingView,setPairingView]=useState({food:"삼겹살",submitted:"삼겹살"});
  const { loading,saving,bottles, recoveryBottles, storageError, storageBlocked, originalData, addBottle, updateBottle, deleteBottle, restoreBottles, removePackagedTestRecords, migratePhotos } = cabinet;
  const [screen, setScreen] = useState<Screen>({ type: "tab", tab: "cabinet" });
  const [duplicate,setDuplicate]=useState<{incoming:Bottle;matches:Bottle[]}>();
  const decision=useRef<((choice:DuplicateChoice)=>void)>();
  const adding=useRef(false);
  function chooseDuplicate(choice:DuplicateChoice){
    const resolve=decision.current;if(!resolve)return;
    decision.current=undefined;setDuplicate(undefined);resolve(choice);
  }
  useAndroidBack(110,()=>{if(!decision.current)return false;chooseDuplicate({kind:"cancel"});return true;});
  async function addWithReview(incoming:Bottle){
    if(adding.current)return false;
    adding.current=true;
    try {
      const matches=duplicateCandidates(incoming,bottles);
      let choice:DuplicateChoice={kind:"separate"};
      if(matches.length)choice=await new Promise<DuplicateChoice>(resolve=>{decision.current=resolve;setDuplicate({incoming,matches});});
      if(choice.kind==="cancel")return false;
      const existing=choice.kind==="merge"?matches.find(b=>b.id===choice.id):undefined;
      const merged=existing?mergeAdditionalPurchase(existing,incoming):undefined;
      const saved=choice.kind==="merge"?(merged?await updateBottle(merged):false):await addBottle(incoming);
      if(saved)setScreen({type:"tab",tab:"cabinet"});
      return saved;
    }finally{adding.current=false;}
  }
  const activeTab = screen.type === "tab" ? screen.tab : screen.from;
  const openBottle = (bottle: Bottle) => leave(() => setScreen({ type: "detail", bottle, from: activeTab }));
  useAndroidBack(100, () => loading || saving);
  useAndroidBack(0, () => {
    if (screen.type === "detail") {
      leave(() => setScreen({ type: "tab", tab: screen.from }));
      return true;
    }
    if (screen.tab !== "cabinet") {
      leave(() => setScreen({ type: "tab", tab: "cabinet" }));
      return true;
    }
    return false;
  });

  if(loading)return <main className="page"><p role="status">술장 데이터를 확인하고 있어요…</p></main>;
  return (
    <div className="app-shell" aria-busy={saving}>
      {saving&&<div role="status" style={{position:"fixed",inset:0,zIndex:999,background:"#100d0bd9",display:"grid",placeItems:"center",color:"#f4e3ca"}}>안전하게 저장 중…</div>}
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      {trial && <aside className="trial-banner" aria-label="예시 술장 체험"><div><strong>예시 술장 · 체험 모드</strong><p>가상의 구매가와 시음 기록입니다. 변경 내용은 실제 술장에 저장되지 않아요.</p></div>
        <div className="trial-actions"><button type="button" className="secondary-button" disabled={!!duplicate} onClick={()=>leave(onSwitchMode)}>내 실제 술장</button><button type="button" className="secondary-button" disabled={!!duplicate} onClick={()=>leave(()=>{onResetTrial();setScreen({type:"tab",tab:"cabinet"});setCabinetView({query:"",order:"default",category:"all",layout:"shelf",inventory:"all"});})}>예시 초기화</button></div>
      </aside>}
      {!trial && canTry && screen.type==="tab" && screen.tab==="cabinet" && <div className="trial-entry"><button type="button" className="secondary-button" onClick={()=>leave(onSwitchMode)}>예시 술장 체험</button></div>}
      {storageError && <p className="storage-alert" role="alert">{storageError}</p>}
      {duplicate&&<DuplicateReview incoming={duplicate.incoming} matches={duplicate.matches} onChoice={chooseDuplicate}/>}
      {screen.type === "detail" ? (
        <DetailPage onDelete={async () => { const saved = await deleteBottle(screen.bottle.id); if (saved) setScreen({type: "tab", tab: screen.from}); return saved; }} bottle={bottles.find(b => b.id === screen.bottle.id) ?? screen.bottle} onUpdate={updateBottle} onBack={() => leave(()=>setScreen({ type: "tab", tab: screen.from }))} />
      ) : (
        <>
          {screen.tab === "cabinet" && <Cabinet trial={trial} view={cabinetView} onView={setCabinetView} bottles={bottles} onBottle={openBottle} onBackup={() => setScreen({type: "tab", tab: "backup"})} />}
          {screen.tab === "history" && <HistoryPage view={historyView} onView={setHistoryView} bottles={bottles} onBottle={openBottle} />}
          {screen.tab === "add" && <AddPage bottles={bottles} onSave={addWithReview} />}
          {screen.tab === "pairing" && <PairingPage view={pairingView} onView={setPairingView} bottles={bottles} onBottle={openBottle} />}
          {screen.tab === "my" && <MyPage trial={trial} bottles={bottles} onAddWish={addBottle} onBottle={openBottle} onBackup={()=>leave(()=>setScreen({type:"tab",tab:"backup"}))}/>}
          {screen.tab === "backup" && trial && <main className="page backup-page"><Header title="백업·복원" onBack={()=>setScreen({type:"tab",tab:"cabinet"})}/><section className="backup-section"><h2>실제 술장 보호</h2><p>예시 술과 가상의 시음 기록이 실제 백업에 섞이지 않도록, 파일 백업·복원 및 저장공간 정리는 실제 술장에서만 사용할 수 있습니다.</p><button className="camera-button" onClick={()=>leave(onSwitchMode)}>내 실제 술장으로 이동</button></section></main>}
          {screen.tab === "backup" && !trial && <BackupPage bottles={bottles} blocked={storageBlocked} originalData={originalData} recoveryBottles={recoveryBottles} onRestore={restoreBottles} onRemovePackagedTestRecords={removePackagedTestRecords} onMigratePhotos={migratePhotos} onBack={() => setScreen({type: "tab", tab: "cabinet"})} />}
          <BottomNav active={activeTab} onChange={(tab) => leave(()=>setScreen({ type: "tab", tab }))} />
        </>
      )}
    </div>
  );
}
