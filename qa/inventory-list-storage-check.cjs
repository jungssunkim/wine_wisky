const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
  try {
    for (const width of [360,390,412,430]) {
      const page = await browser.newPage({viewport:{width,height:844}});
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.goto("http://127.0.0.1:5173");
      await page.evaluate(async () => {
        const {bottles} = await import("/src/data/mockBottles.ts");
        const base = {...bottles[0],entrySource:"manual",priceIsUnknown:false,volumeMl:700};
        localStorage.setItem("wine-wisky:cabinet:v1",JSON.stringify({version:1,bottles:[
          {...base,id:"open",name:"열린 위스키",shortName:"열린 위스키",quantity:2,remainingMl:100,openedAt:"2026-01-01",favorite:true,purchasePlace:"테스트 상점",region:"Speyside"},
          {...base,id:"unknown",name:"미기록 위스키",shortName:"미기록 위스키",quantity:1},
          {...base,id:"zero",name:"빈 위스키",shortName:"빈 위스키",quantity:1,remainingMl:0},
          {...base,id:"wish",name:"구매 예정",shortName:"구매 예정",status:"wishlist",quantity:0},
          {...base,id:"finished",name:"완병 위스키",shortName:"완병 위스키",status:"finished",quantity:0,remainingMl:0}
        ]}));
      });
      await page.reload();
      await page.getByRole("button",{name:"목록 보기",exact:true}).click();
      const rows = page.getByRole("list",{name:"보유 술 목록"}).getByRole("button");
      assert.equal(await rows.count(),3);
      await page.getByRole("combobox",{name:"재고 상태"}).selectOption("low");
      assert.equal(await rows.count(),2);
      await page.getByRole("combobox",{name:"재고 상태"}).selectOption("unrecorded");
      assert.equal(await rows.count(),1);
      await page.getByRole("button",{name:"미기록 위스키",exact:true}).waitFor();
      await page.getByRole("combobox",{name:"재고 상태"}).selectOption("favorite");
      assert.equal(await rows.count(),1);
      await page.getByRole("textbox",{name:"술 검색"}).fill("speyside 상점");
      assert.equal(await rows.count(),1);
      await page.getByRole("button",{name:"열린 위스키",exact:true}).click();
      await page.getByRole("button",{name:"실제 잔량 직접 기록"}).click();
      const input = page.getByRole("spinbutton",{name:"현재 병에 남은 양 (ml)"});
      await input.fill("701");
      assert(await page.getByRole("button",{name:"잔량 저장",exact:true}).isDisabled());
      await input.fill("0");
      await page.getByRole("button",{name:"잔량 저장",exact:true}).click();
      await page.getByText("현재 잔량: 0 ml / 700 ml",{exact:true}).waitFor();
      const saved = await page.evaluate(()=>JSON.parse(localStorage.getItem("wine-wisky:cabinet:v1")).bottles.find(b=>b.id==="open"));
      assert.equal(saved.status,"owned"); assert.equal(saved.quantity,2);assert.equal(saved.remainingMl,0);assert.equal(saved.openedAt,"2026-01-01");
      await page.getByRole("button",{name:"뒤로",exact:true}).click();
      assert.equal(await rows.count(),1);
      await page.getByRole("button",{name:"필터 초기화",exact:true}).click();
      assert.equal(await rows.count(),3);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"list overflow");
      const tiny = await rows.evaluateAll(els=>els.some(e=>{const r=e.getBoundingClientRect();return r.height<44||r.width<44;}));
      assert(!tiny,"list touch size");
      await page.getByRole("button",{name:"선반 보기",exact:true}).click();
      assert.equal(await page.locator(".shelf .bottle-item").count(),3);
      await page.getByRole("button",{name:"백업·복원",exact:true}).click();
      const before = await page.evaluate(()=>localStorage.getItem("wine-wisky:cabinet:v1"));
      await page.getByRole("button",{name:"저장 상태 확인",exact:true}).click();
      await page.getByText("파일 형식 검증",{exact:true}).waitFor();
      await page.getByText("통과",{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem("wine-wisky:cabinet:v1")),before);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"backup overflow");
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(width+"px: list/filter/search, exact remainder, shelf return, read-only backup diagnostic PASS");
    }
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.addInitScript(()=>{ window.Capacitor={getPlatform:()=>"android"}; });
    await page.goto("http://127.0.0.1:5173");
    await page.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
    await page.getByRole("button",{name:"백업·복원",exact:true}).click();
    await page.getByRole("button",{name:"저장 상태 확인",exact:true}).click();
    await page.getByText("현재 저장본",{exact:true}).waitFor();
    await page.getByText("정상 형식",{exact:true}).waitFor();
    await page.getByText("별도 사진 저장소:",{exact:false}).waitFor();
    const dryRun = await page.evaluate(async()=> {
      const { inspectBackup, MAX_BACKUP_BYTES } = await import("/src/lib/cabinetData.ts");
      const { bottles } = await import("/src/data/mockBottles.ts");
      const photo = "data:image/jpeg;base64," + "A".repeat(350000);
      const withPhoto = {...bottles[0],bottleImageUrl:photo,originalBottleImageUrl:photo};
      const normal = inspectBackup([withPhoto]);
      const oversized = inspectBackup(Array.from({length:31},(_,i)=>({...withPhoto,id:"large-"+i})));
      const invalid = inspectBackup([withPhoto,withPhoto]);
      return {normal:normal.ready && normal.photoCount===2,oversized:!oversized.ready && oversized.bytes>MAX_BACKUP_BYTES,invalid:!invalid.ready};
    });
    assert.deepEqual(dryRun,{normal:true,oversized:true,invalid:true});
    const native = await page.evaluate(async()=> {
      const storage = await import("/src/lib/nativeStore.ts");
      return await storage.readNativeSnapshot();
    });
    assert.deepEqual(native,{version:1,bottles:[]});
    await page.close();
    console.log("Native storage health display, unchanged snapshot PASS");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
