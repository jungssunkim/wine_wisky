const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800}});
  await page.goto("http://127.0.0.1:5173");
  const r=await page.evaluate(async()=>{
   const {analyzeTastings,localDay}=await import("/src/lib/tastingInsights.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   const base={...bottles[0],entrySource:"manual",status:"owned",category:"whisky",quantity:1,rating:undefined};
   const today=localDay(),old=localDay(new Date(Date.now()-45*86400000));
   const t=(id,date,rating)=>({id,date,rating,note:"시음 노트",flavors:["오크","오크"]});
   const a={...base,id:"taste-a",name:"테스트 A",shortName:"테스트 A",tastings:[t("a1",today,5),t("a2",today,5),t("old",old,5)]};
   const b={...base,id:"taste-b",name:"테스트 B",shortName:"테스트 B",tastings:[t("b1",today,1)]};
   const c={...base,id:"taste-c",name:"구형 평점",shortName:"구형 평점",rating:4,tastings:undefined};
   const data=[a,b,c,{...a,id:"demo",entrySource:"demo"},{...a,id:"wishlist",status:"wishlist"}];
   const all=analyzeTastings(data,"all","all",today),recent=analyzeTastings(data,"30","all",today);
   localStorage.setItem("wine-wisky:cabinet:v1",JSON.stringify({version:1,bottles:data}));
   return {all:all.sessions,recent:recent.sessions,average:recent.average,flavor:recent.flavors[0],legacy:all.ratedProducts,filtered:analyzeTastings(data,"all","wine",today).sessions};
  });
  assert.equal(r.all,4);assert.equal(r.recent,3);assert.equal(r.average,3);
  assert.deepEqual(r.flavor,{tag:"오크",sessions:3,ratedProducts:2,average:3});assert.equal(r.legacy,3);assert.equal(r.filtered,0);
  const timeline=await page.evaluate(async()=>{
   const {analyzeTastings}=await import("/src/lib/tastingInsights.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   const b={...bottles[0],entrySource:"manual",status:"owned",category:"whisky",rating:undefined};
   const t=(id,date,rating)=>({id,date,rating,note:"",flavors:[]});
   const data=[
    {...b,id:"ta",tastings:[t("a1","2026-12-29",5),t("a2","2026-12-29",5),t("a3","2026-11-30",4),t("a4","2026-11-29",3),t("a5","2026-07-01",2),t("a6","2026-06-30",1),t("future","2026-12-30",1)]},
    {...b,id:"tb",tastings:[t("b1","2026-12-01",1),t("b2","2026-10-01",undefined)]},
    {...b,id:"legacy",rating:4},
    {...b,id:"demo",entrySource:"demo",tastings:[t("d","2026-12-01",1)]},
    {...b,id:"wish",status:"wishlist",tastings:[t("w","2026-12-01",1)]},
    {...b,id:"wine",category:"wine",tastings:[t("w1","2026-12-01",2)]}
   ];
   const today="2026-12-29";
   const all=analyzeTastings(data,"all","whisky",today);
   const recent=analyzeTastings(data,"30","whisky",today);
   return {months:all.months.map(m=>[m.month,m.sessions,m.ratedProducts,m.average??null]),recent:recent.months.map(m=>[m.start,m.end,m.sessions,m.average??null]),history:all.history.length,first:all.history[0].tasting.date};
  });
  assert.deepEqual(timeline.months,[["2026-07",1,1,2],["2026-08",0,0,null],["2026-09",0,0,null],["2026-10",1,0,null],["2026-11",2,1,3.5],["2026-12",3,2,3]]);
  assert.deepEqual(timeline.recent,[["2026-11-30","2026-11-30",1,4],["2026-12-01","2026-12-29",3,3]]);
  assert.equal(timeline.history,8);assert.equal(timeline.first,"2026-12-29");
  await page.reload();await page.getByRole("button",{name:"MY",exact:true}).click();
  await page.getByRole("heading",{name:"나의 취향 분석",exact:true}).waitFor();
  await page.getByRole("button",{name:"최근 30일",exact:true}).click();
  await page.getByText("3.0/5 · 2종",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole("heading",{name:"월별 시음 기록",exact:true}).waitFor();
  assert.ok(await page.getByRole("progressbar").count()>0);
  await page.evaluate(async()=>{
   const {createDemoBottles}=await import("/src/data/demoBottles.ts");
   localStorage.setItem("wine-wisky:cabinet:v1",JSON.stringify({version:1,bottles:createDemoBottles()}));
  });
  await page.reload();await page.getByRole("button",{name:"MY",exact:true}).click();
  await page.getByRole("button",{name:"시음 기록 8건 더 보기",exact:true}).click();
  await page.getByRole("button",{name:"최근 5건만 보기",exact:true}).waitFor();
  await page.getByRole("button",{name:"최근 30일",exact:true}).click();
  assert.equal(await page.getByRole("button",{name:"최근 5건만 보기",exact:true}).count(),0);
  await page.getByRole("button",{name:"시음 기록 4건 더 보기",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  console.log("Tasting periods, product-weighted averages, deduplicated flavor tags, legacy ratings, monthly timeline, history paging and mobile UI PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
