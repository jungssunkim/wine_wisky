const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try {
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result=await page.evaluate(async()=>{
   const {serializeBackup,parseBackup,inspectBackup,MAX_BACKUP_BYTES}=await import("/src/lib/cabinetData.ts");
   const {writeNativeSnapshot,readNativeSnapshot,readPreviousNativeSnapshot}=await import("/src/lib/nativeStore.ts");
   const {shareBackup,shareUnreadableRecovery}=await import("/src/lib/nativeBridge.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   const large=Array.from({length:55},(_,i)=>({...bottles[0],id:"large-"+i, name:"실제 기록 🥃 "+i,
     bottleImageUrl:"data:image/jpeg;base64,"+btoa(String.fromCharCode(i,255,216))+"A".repeat(349996)}));
   const text=serializeBackup(large), bytes=new Blob([text]).size;
   const ready=inspectBackup(large).ready;
   const portable=parseBackup(text).every((b,i)=>b.bottleImageUrl===large[i].bottleImageUrl&&b.name===large[i].name);
   const base={version:1,bottles:[bottles[0]]};
   await writeNativeSnapshot(base,undefined);
   await writeNativeSnapshot({version:1,bottles:large},base);
   const recovered=await readNativeSnapshot();
   const nativeRoundtrip=recovered.bottles.length===55&&recovered.bottles.every((b,i)=>b.bottleImageUrl===large[i].bottleImageUrl);
   const previous=(await readPreviousNativeSnapshot()).bottles[0].id===base.bottles[0].id;
   const writes=[],shares=[];
   const old=window.Capacitor;
   let failAppend=false,wrongSize=false;
   window.Capacitor={getPlatform:()=>"android",nativePromise:async(plugin,method,args)=>{
    if(plugin==="Share"){shares.push(args);return {};}
    if(plugin!=="Filesystem")throw Error("Unexpected bridge");
    if(method==="writeFile"){writes.push({method,...args});return {uri:"file:///cache/"+args.path};}
    if(method==="appendFile"){if(failAppend)throw Error("Disk full");writes.push({method,...args});return {};}
    if(method==="stat")return {size:wrongSize?0:new Blob(writes.filter(w=>w.path===args.path).map(w=>w.data)).size};
    throw Error("Unexpected method");
   }};
   try {
    await shareBackup("large.json",text);
    const chunks=writes.length, joined=writes.map(w=>w.data).join("");
    const reconstructed=joined===text && writes.every(w=>w.directory==="CACHE"&&w.encoding==="utf8"&&w.path===writes[0].path&&w.data.length<=128*1024) && shares.length===1;
    // Cross a surrogate boundary exactly; encode each native chunk separately as UTF-8.
    writes.length=0;
    const raw="가".repeat(128*1024-1)+"🥃끝";
    await shareUnreadableRecovery(raw);
    const decoder=new TextDecoder(),encoder=new TextEncoder();
    const unicode=writes.map(w=>decoder.decode(encoder.encode(w.data))).join("")===raw && writes.length===2;
    failAppend=true;
    let partialRejected=false;
    try { await shareBackup("fail.json",text); } catch { partialRejected=true; }
    failAppend=false;wrongSize=true;
    let truncatedRejected=false;
    try { await shareBackup("wrong-size.json",text); } catch { truncatedRejected=true; }
    const noPartialShare=shares.length===2;
    let oversized=false;
    try{parseBackup(" ".repeat(MAX_BACKUP_BYTES+1));}catch(e){oversized=/20MB/.test(String(e));}
    return {bytes,ready,portable,nativeRoundtrip,previous,chunks,reconstructed,unicode,partialRejected,truncatedRejected,noPartialShare,oversized};
   }finally{window.Capacitor=old;}
  });
  assert(result.bytes>10*1024*1024&&result.bytes<20*1024*1024,result.bytes);
  assert(result.chunks>100);
  for(const k of ["ready","portable","nativeRoundtrip","previous","reconstructed","unicode","partialRejected","truncatedRejected","noPartialShare","oversized"])assert.equal(result[k],true,k);
  console.log("large native backup round-trip, chunking, Unicode and failure protection PASS",result.bytes,result.chunks);
  // Use the same native-like collection in the UI. Each input is valid on its
  // own, but their merged size exceeds the portable limit.
  await page.addInitScript(()=>{window.Capacitor={getPlatform:()=>"android"};});
  await page.reload();
  await page.getByRole("heading",{name:"나의 술장",exact:true}).waitFor({timeout:60000});
  await page.getByRole("button",{name:"백업·복원",exact:true}).click();
  const incoming=await page.evaluate(async()=>{
   const {serializeBackup}=await import("/src/lib/cabinetData.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   return serializeBackup(Array.from({length:6},(_,i)=>({...bottles[0],id:"merge-"+i,bottleImageUrl:"data:image/jpeg;base64,"+"A".repeat(350000)})));
  });
  await page.locator('input[aria-label="술장 백업 파일"]').setInputFiles({name:"merge.json",mimeType:"application/json",buffer:Buffer.from(incoming)});
  await page.getByText("복원 후 전체 술장을 백업할 수 없습니다.",{exact:false}).waitFor();
  assert(await page.getByRole("button",{name:"이 내용으로 복원",exact:true}).isDisabled());
  await page.getByRole("radio",{name:"백업 내용으로 교체",exact:true}).check();
  await page.getByRole("checkbox",{name:"현재 데이터가 교체되는 것을 확인했습니다"}).check();
  assert(await page.getByRole("button",{name:"이 내용으로 복원",exact:true}).isEnabled());
  await page.getByRole("button",{name:"복원 취소",exact:true}).click();
  assert.equal(await page.evaluate(async()=>(await (await import("/src/lib/nativeStore.ts")).readNativeSnapshot()).bottles.length),55);
  console.log("merge capacity preview blocks oversize without changing native snapshot PASS");

 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
