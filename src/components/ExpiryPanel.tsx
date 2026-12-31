import { useEffect,useState } from "react";
import { expiryItems,expiryLabel,localDay } from "../lib/expiry";
import type { Bottle } from "../types";
export function ExpiryPanel({bottles,onBottle}:{bottles:Bottle[];onBottle:(b:Bottle)=>void}){
 const [today,setToday]=useState(localDay);const [horizon,setHorizon]=useState(7);
 useEffect(()=>{const refresh=()=>setToday(localDay());const timer=window.setInterval(refresh,60000);document.addEventListener("visibilitychange",refresh);return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};},[]);
 const items=expiryItems(bottles,today,horizon);
 const tracked=bottles.some(b=>b.status==="owned"&&b.bestBefore&&b.entrySource!=="demo");
 if(!tracked)return null;
 return <section className="detail-section"><h2>라벨 표시 기한 확인</h2><label>확인 기간<select value={horizon} onChange={e=>setHorizon(Number(e.target.value))}><option value={7}>7일 이내</option><option value={14}>14일 이내</option><option value={30}>30일 이내</option></select></label>{items.length?items.map(({bottle,days})=><button key={bottle.id} className="secondary-button" onClick={()=>onBottle(bottle)}>{bottle.shortName} · {expiryLabel(days)} · {bottle.bestBefore}</button>):<p>선택한 기간에 확인할 제품이 없어요.</p>}<p className="intro-copy">라벨 날짜를 기준으로 앱에서 확인하는 안내입니다. 보관 상태나 안전성을 판단하지 않으며 휴대폰 푸시 알림은 아닙니다.</p></section>;
}
