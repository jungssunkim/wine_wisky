const {chromium} = require("@playwright/test");
const assert = require("node:assert/strict");

const url = "http://127.0.0.1:5173";
async function records(page, android) {
  return page.evaluate(async android => {
    if (android) return (await (await import("/src/lib/nativeStore.ts")).readNativeSnapshot())?.bottles;
    return JSON.parse(localStorage.getItem("wine-wisky:cabinet:v1")).bottles;
  },android);
}
async function compact(page) {
  const panel=page.locator(".photo-compact-panel");
  if (await panel.getAttribute("open") === null) await panel.locator("summary").click();
  await panel.getByRole("button",{name:"용량 줄이기 미리보기",exact:true}).click();
  await panel.getByRole("group",{name:"사진 용량 비교"}).waitFor();
  return panel;
}
(async()=>{
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  try {
    for(const android of [false,true]) {
      const page=await browser.newPage({viewport:{width:android?360:430,height:844}});
      const errors=[];page.on("pageerror",e=>errors.push(e.message));
      if(android) await page.addInitScript(()=>{window.Capacitor={getPlatform:()=>"android",isPluginAvailable:()=>false};});
      await page.goto(url);
      const data=await page.evaluate(()=>{
        // Synthetic high-detail image; no personal pictures or network.
        const c=document.createElement("canvas");c.width=760;c.height=800;
        const ctx=c.getContext("2d"),img=ctx.createImageData(c.width,c.height);
        let x=123456;
        for(let i=0;i<img.data.length;i+=4){x=(Math.imul(x,1664525)+1013904223)>>>0;img.data[i]=x>>>24;img.data[i+1]=x>>>16&255;img.data[i+2]=x>>>8&255;img.data[i+3]=255;}
        ctx.putImageData(img,0,0);
        return c.toDataURL("image/jpeg",.92).split(",")[1];
      });
      await page.getByRole("button",{name:"술 추가",exact:true}).click();
      await page.getByRole("button",{name:"내 술 직접 등록 · 사진 첨부",exact:true}).click();
      const name="용량 최적화 검증 병";
      await page.getByRole("textbox",{name:"제품명 *",exact:true}).fill(name);
      await page.getByRole("spinbutton",{name:"도수 (%) *",exact:true}).fill("40");
      await page.getByRole("textbox",{name:/술 설명/}).fill("보존할 메모");
      await page.locator('input[aria-label="술병 사진 파일"]').setInputFiles({name:"detail.jpg",mimeType:"image/jpeg",buffer:Buffer.from(data,"base64")});
      await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
      await page.getByRole("button",{name:"술병 사진 오른쪽 90도 회전"}).click();
      await page.getByRole("button",{name:"원본 사진 복원",exact:true}).waitFor();
      await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
      await page.getByRole("button",{name:"내 술장에 저장",exact:true}).click();
      await page.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
      const before=(await records(page,android)).find(b=>b.name===name);
      assert(before.originalBottleImageUrl && before.bottleImageUrl);
      await page.getByRole("button",{name,exact:true}).click();
      await page.getByRole("button",{name:"술 정보 수정",exact:true}).click();
      const current=page.locator(".editor-preview img").first();
      assert.equal(await current.getAttribute("src"),before.bottleImageUrl);
      const panel=await compact(page);
      const proposed=await panel.getByAltText("용량 줄이기 후 사진").getAttribute("src");
      assert(proposed.length < before.bottleImageUrl.length * .95);
      assert.equal(await current.getAttribute("src"),before.bottleImageUrl,"preview not applied");
      assert.deepEqual((await records(page,android)).find(b=>b.id===before.id),before,"preview cannot persist");
      await panel.getByRole("button",{name:"용량 줄이기 취소",exact:true}).click();
      assert.equal(await current.getAttribute("src"),before.bottleImageUrl);
      // Cancel an in-flight decode and verify its late result cannot reappear.
      await page.evaluate(()=>{
        const original=HTMLImageElement.prototype.decode;
        window.__restoreCompactDecode=()=>{HTMLImageElement.prototype.decode=original;};
        HTMLImageElement.prototype.decode=async function(){await new Promise(r=>setTimeout(r,500));return original.call(this);};
      });
      await panel.getByRole("button",{name:"용량 줄이기 미리보기",exact:true}).click();
      await panel.getByRole("button",{name:"용량 줄이기 취소",exact:true}).click();
      await page.waitForTimeout(750);
      assert.equal(await panel.getByRole("group",{name:"사진 용량 비교"}).count(),0);
      assert.equal(await current.getAttribute("src"),before.bottleImageUrl);
      await page.evaluate(()=>window.__restoreCompactDecode());
      await compact(page);
      await panel.getByRole("button",{name:"줄인 사진 적용",exact:true}).click();
      assert.equal(await current.getAttribute("src"),proposed);
      await page.getByRole("button",{name:"이전 사진으로 되돌리기",exact:true}).click();
      assert.equal(await current.getAttribute("src"),before.bottleImageUrl);
      await compact(page);
      await panel.getByRole("button",{name:"줄인 사진 적용",exact:true}).click();
      assert.equal(await page.getByRole("textbox",{name:/술 설명/}).inputValue(),"보존할 메모");
      assert.equal(await page.getByRole("button",{name:"원본 사진 복원",exact:true}).count(),1);
      assert.deepEqual((await records(page,android)).find(b=>b.id===before.id),before,"apply is draft only");
      await page.getByRole("button",{name:"변경사항 저장",exact:true}).click();
      await page.getByRole("button",{name:"술 정보 수정",exact:true}).waitFor();
      await page.reload();
      await page.getByRole("button",{name,exact:true}).waitFor();
      const after=(await records(page,android)).find(b=>b.id===before.id);
      assert.equal(after.bottleImageUrl,proposed);
      assert.equal(after.originalBottleImageUrl,before.originalBottleImageUrl);
      assert.equal(after.note,before.note);
      assert.equal(after.quantity,before.quantity);
      assert.equal(after.abv,before.abv);
      assert.equal(after.volumeMl,before.volumeMl);
      const backup=await page.evaluate(async ({before,after})=>{
        const {inspectBackup,serializeBackup,parseBackup}=await import("/src/lib/cabinetData.ts");
        return {before:inspectBackup([before]),after:inspectBackup([after]),roundTrip:parseBackup(serializeBackup([after]))[0]};
      },{before,after});
      assert(backup.before.ready && backup.after.ready);
      assert.equal(backup.before.bytes-backup.after.bytes,before.bottleImageUrl.length-after.bottleImageUrl.length);
      assert.equal(backup.roundTrip.bottleImageUrl,proposed);
      assert.equal(backup.roundTrip.originalBottleImageUrl,before.originalBottleImageUrl);
      if(android){
        const previous=await page.evaluate(async()=> (await (await import("/src/lib/nativeStore.ts")).readPreviousNativeSnapshot())?.bottles);
        assert.equal(previous.find(b=>b.id===before.id).bottleImageUrl,before.bottleImageUrl);
      }
      // Small images are not inflated; transparent cutouts keep alpha.
      const checks=await page.evaluate(async()=>{
        const {previewCompactPhoto}=await import("/src/lib/photoCompact.ts");
        const tiny=document.createElement("canvas");tiny.width=16;tiny.height=16;
        const small=await previewCompactPhoto(tiny.toDataURL("image/png"));
        const c=document.createElement("canvas");c.width=410;c.height=410;
        const ctx=c.getContext("2d"),img=ctx.createImageData(c.width,c.height);
        let seed=1234;
        for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
          const i=(y*c.width+x)*4;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          img.data[i]=seed>>>24;img.data[i+1]=seed>>>16&255;img.data[i+2]=seed>>>8&255;img.data[i+3]=(x<40||y<40)?0:255;
        }
        ctx.putImageData(img,0,0);
        // WebP source remains under the app's normal 360KB photo limit.
        const source=c.toDataURL("image/webp",.95);
        const result=await previewCompactPhoto(source);
        if(!result)throw Error("No compact transparent result");
        const decoded=new Image();decoded.src=result.image;await decoded.decode();
        const canvas=document.createElement("canvas");canvas.width=decoded.naturalWidth;canvas.height=decoded.naturalHeight;
        const out=canvas.getContext("2d");out.drawImage(decoded,0,0);
        return {small:small===undefined,alpha:out.getImageData(0,0,1,1).data[3],opaque:out.getImageData(80,80,1,1).data[3]};
      });
      assert.deepEqual(checks,{small:true,alpha:0,opaque:255});
      assert.deepEqual(errors,[]);
      console.log((android?"Android IndexedDB":"Web localStorage")+" photo compact preview/cancel/undo/save/reload/backup and alpha PASS");
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
