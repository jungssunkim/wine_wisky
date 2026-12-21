const {chromium} = require("@playwright/test");
const assert = require("node:assert/strict");

// A slow HEIC conversion or large photo decode must be cancellable from the
// visible editor, not only via the Android hardware back button. The request
// generation invalidates any late result, preserving the old photo and draft.
const editorSource=require("node:fs").readFileSync("src/components/BottleEditor.tsx","utf8");
// Cancellation is exercised through the rendered button in photo-removal-undo-check.cjs.\n// Keep the request-generation checks here; do not pin duplicate JSX markup.\nassert.match(editorSource, /request\.current \+= 1/);
assert.match(editorSource, /if \(request\.current === token\) \{setReplacedPhoto\(photo \? \{photo,original:originalPhoto\} : undefined\);setPhoto\(result\)/);
assert.match(editorSource, /if \(request\.current === token\) setBusy\(false\)/);

// A WebView may reject input.click() even though the user tapped the camera
// button. Verify a recoverable error and a gallery alternative, without
// discarding the already selected photo or editor draft.
(async () => {
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try {
  for(const width of [360,390,412,430]){
   const page=await browser.newPage({viewport:{width,height:844}});
   await page.goto("http://127.0.0.1:5173");
   await page.getByRole("button",{name:"술 추가",exact:true}).click();
   await page.getByRole("button",{name:"내 술 직접 등록 · 사진 첨부",exact:true}).click();
   await page.getByRole("textbox",{name:"제품명 *",exact:true}).fill("카메라 복구 테스트");
   const png=await page.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=60;canvas.height=80;
    canvas.getContext("2d").fillRect(0,0,60,80);
    return canvas.toDataURL("image/png").split(",")[1];
   });
   await page.locator('input[aria-label="술병 사진 파일"]').setInputFiles({
    name:"test.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")
   });
   await page.locator(".editor-preview .bottle-photo").waitFor();
   const before=await page.locator(".editor-preview .bottle-photo").getAttribute("src");
   await page.evaluate(()=>{
    const original=HTMLInputElement.prototype.click;
    window.__restorePickerClick=()=>{HTMLInputElement.prototype.click=original;};
    HTMLInputElement.prototype.click=function(){
     if(this.type==="file")throw new DOMException("Picker launch blocked","NotAllowedError");
     return original.call(this);
    };
   });
   await page.getByRole("button",{name:"사진 촬영",exact:true}).click();
   await page.getByText("카메라 선택기를 열지 못했어요.",{exact:false}).waitFor();
   await page.getByText("촬영이 안 되면 갤러리에서 선택",{exact:true}).waitFor();
   assert.equal(await page.locator(".editor-preview .bottle-photo").getAttribute("src"),before);
   assert.equal(await page.getByRole("textbox",{name:"제품명 *",exact:true}).inputValue(),"카메라 복구 테스트");
   // The recovery control is a directly tappable file input, not another
   // scripted input.click() that would fail under the same WebView restriction.
   const recovery=page.getByRole("group",{name:"사진 불러오기 대체 방법"});
   const recoveryInput=recovery.locator('input[aria-label="복구용 갤러리 사진 선택"]');
   await recoveryInput.setInputFiles({name:"recovered.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
   await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
   assert.equal(await page.getByRole("textbox",{name:"제품명 *",exact:true}).inputValue(),"카메라 복구 테스트");
   assert.ok((await page.locator(".editor-preview .bottle-photo").getAttribute("src"))?.startsWith("data:image/"));
   await page.evaluate(()=>window.__restorePickerClick());
   // Complete the real registration after recovering from a blocked Android
   // picker. A preview alone is not enough: the chosen image and draft must
   // survive saving and a fresh app load without replacing older records.
   await page.getByRole("spinbutton",{name:"도수 (%) *",exact:true}).fill("40");
   await page.getByRole("spinbutton",{name:"용량 (ml) *",exact:true}).fill("700");
   await page.getByRole("button",{name:"내 술장에 저장",exact:true}).click();
   await page.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
   const saved=await page.evaluate(()=>{
    const raw=localStorage.getItem("wine-wisky:cabinet:v1");
    if(!raw)throw Error("Recovered photo registration was not persisted");
    const data=JSON.parse(raw);
    return {version:data.version, bottle:data.bottles.find(b=>b.name==="카메라 복구 테스트"), count:data.bottles.length};
   });
   assert.equal(saved.version,1);
   assert.ok(saved.bottle?.bottleImageUrl?.startsWith("data:image/jpeg;base64,"));
   assert.equal(saved.bottle.abv,40);
   assert.ok(saved.count>0);
   await page.reload();
   const reloaded=await page.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem("wine-wisky:cabinet:v1"));
    return data.bottles.find(b=>b.name==="카메라 복구 테스트");
   });
   assert.equal(reloaded?.bottleImageUrl,saved.bottle.bottleImageUrl);
   assert.equal(reloaded?.volumeMl,700);
   await page.close();
  }
  console.log("Android picker launch recovery PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
