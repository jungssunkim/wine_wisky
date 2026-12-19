const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  await page.getByRole("button",{name:"술 추가",exact:true}).click();
  await page.getByRole("button",{name:"내 술 직접 등록 · 사진 첨부",exact:true}).click();
  const album=page.getByLabel("술병 사진 파일");
  assert.match(await album.getAttribute("accept"),/\.jpg,\.jpeg,\.png,\.webp/);
  const picker=page.getByRole("button",{name:"사진 선택",exact:true});
  await page.evaluate(()=>{const input=document.querySelector('input[aria-label="술병 사진 파일"]');input.dataset.opens="0";input.click=()=>{input.dataset.opens=String(Number(input.dataset.opens)+1);};});
  await picker.click();
  await picker.click();
  assert.equal(await album.getAttribute("data-opens"),"2","same-photo picker can reopen");
  const target=page.getByRole("group",{name:"술병 사진 붙여넣기 또는 끌어놓기"});
  const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/o6cAAAAASUVORK5CYII=","base64");
  await target.evaluate((el,bytes)=>{const file=new File([new Uint8Array(bytes)],"bottle.png",{type:"image/png"});const dt=new DataTransfer();dt.items.add(file);el.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}));},[...image]);
  await page.getByRole("button",{name:"사진 제거",exact:true}).waitFor({timeout:15000});
  await page.getByRole("button",{name:"사진 제거",exact:true}).click();
  await target.evaluate((el,bytes)=>{const file=new File([new Uint8Array(bytes)],"clipboard.png",{type:"image/png"});const dt=new DataTransfer();dt.items.add(file);el.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData:dt}));},[...image]);
  await page.getByRole("button",{name:"사진 제거",exact:true}).waitFor({timeout:15000});
  console.log("photo picker repeat, drop and paste PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
