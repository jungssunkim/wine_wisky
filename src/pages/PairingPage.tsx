import { ChevronRight, UtensilsCrossed } from "lucide-react";
import { Header } from "../App";
import { BottleFigure } from "../components/BottleFigure";
import { availableFoods, findPairings, foodKey, suggestByCategory, isAvailableForPairing } from "../lib/pairing";
import type { Bottle } from "../types";

type PairingView = { food: string; submitted: string };
export function PairingPage({ onBottle, bottles, view, onView }: { onBottle: (bottle: Bottle) => void; bottles: Bottle[]; view: PairingView; onView: (view: PairingView) => void }) {
  const { food, submitted } = view;
  const setFood = (food: string) => onView({ ...view, food });
  const setSubmitted = (submitted: string) => onView({ ...view, submitted });
  const suggestions = findPairings(bottles, submitted);
  const smart = suggestByCategory(bottles,submitted);
  const foods = availableFoods(bottles);
  const ownedCount = bottles.filter(isAvailableForPairing).length;

  return (
    <main className="page">
      <Header title="음식과 한 잔" eyebrow="FROM YOUR CABINET" />
      <section className="pairing-hero">
        <UtensilsCrossed size={30} />
        <h2>오늘 뭐 먹어요?</h2>
        <p>등록한 음식 궁합과 주류 스타일, 내 평점으로 보유 중인 술을 찾아보세요.</p>
        <form className="food-input-wrap" onSubmit={e => { e.preventDefault(); setSubmitted(food.trim()); }}>
          <input maxLength={100} aria-label="페어링할 음식" value={food} onChange={(e) => setFood(e.target.value)} placeholder="예: 삼겹살, 회, 파스타" />
          <button type="submit">추천</button>
        </form>
      </section>
      {foods.length > 0 && <section className="pairing-foods" aria-label="등록된 페어링 음식">
        <p>술장에 등록된 음식</p>
        <div className="chip-row">{foods.map(item => <button key={foodKey(item)} className="food-chip" aria-pressed={foodKey(submitted) === foodKey(item)} onClick={() => { onView({ food: item, submitted: item }); }}>{item}</button>)}</div>
      </section>}
      <section className="pairing-results">
        <span className="eyebrow">내가 가진 술에서 추천</span>
        <p className="intro-copy pairing-status" role="status">{!ownedCount ? "보유 중인 술이 없어요. 술을 등록하면 여기에서 찾을 수 있어요." : !submitted ? "음식 이름을 입력해 주세요." : suggestions.length ? `${submitted}에 어울리는 ${suggestions.length}병 · 등록한 페어링 음식 기준` : !foods.length ? "등록된 페어링 음식이 없어요. 술 상세의 정보 수정에서 음식을 추가해 주세요." : `“${submitted}”과 직접 등록한 음식이 일치하는 술은 없어요. 아래 추가 후보를 확인해 주세요.`}</p>
        <p className="pairing-help">등록된 음식 이름과 일부 한영 표기를 비교합니다. AI 추천이나 맛의 궁합 평가가 아닙니다.</p>
        {suggestions.map(({ bottle, matchedFood }, index) => (
          <button className="pairing-card" key={bottle.id} onClick={() => onBottle(bottle)}>
            <span className="rank">{String(index + 1).padStart(2, "0")}</span>
            <div className="mini-bottle-wrap"><BottleFigure bottle={bottle} /></div>
            <div className="pairing-copy">
              <strong>{bottle.shortName}</strong>
              <span>{bottle.country} · {bottle.abv}%</span>
              <p>등록한 음식: {matchedFood}</p>
            </div>
            <ChevronRight size={18} />
          </button>
        ))}
      </section>
      {!!smart.length && <section className="detail-section"><h2>스타일·취향 기반 추가 후보</h2><p className="intro-copy">일반적인 음식 궁합 규칙과 직접 입력한 주류 스타일, 평점 및 즐겨찾기로 정렬합니다. AI 분석이나 제품별 맛 검증 결과는 아닙니다.</p>{smart.map(({bottle,reason})=><button className="secondary-button" key={bottle.id} onClick={()=>onBottle(bottle)}>{bottle.name} · {reason}</button>)}</section>}
    </main>
  );
}

