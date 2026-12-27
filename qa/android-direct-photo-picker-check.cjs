const assert = require("node:assert/strict");
const { chromium } = require("@playwright/test");

const url = "http://127.0.0.1:5173/";
async function photo(page, color, name) {
  const data = await page.evaluate(color => {
    const canvas = document.createElement("canvas");
    canvas.width = 75; canvas.height = 110;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = color; ctx.fillRect(0, 0, 75, 110);
    ctx.fillStyle = "#eeeeee"; ctx.fillRect(15, 35, 45, 50);
    return canvas.toDataURL("image/png").split(",")[1];
  }, color);
  return {name, mimeType: "image/png", buffer: Buffer.from(data, "base64")};
}
async function chooser(page, control, files, expectedLabel) {
  const waiting = page.waitForEvent("filechooser");
  await control.click();
  const selected = await waiting;
  assert.equal(await selected.element().getAttribute("aria-label"), expectedLabel);
  await selected.setFiles(files);
}
async function openAdd(page, choice) {
  await page.goto(url);
  await page.getByRole("button", {name:"술 추가", exact:true}).click();
  await page.getByRole("button", {name:choice, exact:true}).click();
}
async function snapshot(page, name) {
  return page.evaluate(async name => {
    const {readNativeSnapshot} = await import("/src/lib/nativeStore.ts");
    return (await readNativeSnapshot())?.bottles.find(b => b.name === name);
  }, name);
}

(async () => {
  const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
  try {
    const page = await browser.newPage({viewport:{width:360,height:844}});
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => {
      window.__calls = [];
      window.__cameraMode = "failure";
      window.Capacitor = {
        getPlatform: () => "android",
        isPluginAvailable: name => name === "Camera",
        nativePromise: async (plugin, method, options) => {
          window.__calls.push(options.source);
          if (window.__cameraMode === "failure") throw Error("Camera module unavailable");
          if (window.__cameraMode === "cancel") throw Error("User cancelled");
          return {webPath:"/native-test-photo.png",format:"png"};
        }
      };
    });
    await openAdd(page, "내 술 직접 등록 · 사진 첨부");
    const name = "직접 선택 복구 테스트 병";
    await page.getByRole("textbox",{name:"제품명 *",exact:true}).fill(name);
    await page.getByRole("spinbutton",{name:"도수 (%) *",exact:true}).fill("40");
    const a = await photo(page, "#aa7722", "camera.png");
    const b = await photo(page, "#276688", "gallery.png");
    await page.route("**/native-test-photo.png", route => route.fulfill({
      contentType:"image/png",body: a.buffer
    }));
    const nativeCamera = page.getByRole("button",{name:"사진 촬영",exact:true});
    const nativeGallery = page.getByRole("button",{name:"사진 선택",exact:true});
    for (const button of [nativeCamera, nativeGallery]) {
      await button.click();
      await page.getByRole("alert").filter({hasText:"Camera module unavailable"}).waitFor();
    }
    // The failure of PHOTOS must not forget the earlier CAMERA failure.
    await chooser(page, nativeCamera, a, "술병 사진 촬영 파일");
    await page.locator(".editor-preview img").waitFor();
    await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
    await chooser(page, nativeGallery, b, "술병 사진 파일");
    await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__calls),["CAMERA","PHOTOS"]);

    // A WebView that silently refuses synthetic file-input activation still
    // accepts taps on the real input overlays. Exercise actual chooser events.
    await page.evaluate(()=>{
      HTMLInputElement.prototype.click = function(){throw new DOMException("blocked","NotAllowedError");};
    });
    await nativeCamera.click();
    await page.getByRole("alert").filter({hasText:"카메라 선택기를 열지 못했어요"}).waitFor();
    const directCamera = page.getByLabel("안드로이드 기본 카메라 촬영",{exact:true});
    const directGallery = page.getByLabel("안드로이드 기본 갤러리 사진 선택",{exact:true});
    assert.equal(await directCamera.getAttribute("capture"),"environment");
    assert((await directCamera.getAttribute("accept")).includes(".heic"));
    for (const input of [directCamera,directGallery]) {
      const box=await input.boundingBox(); assert(box.width>=44 && box.height>=44);
    }
    await chooser(page, directCamera, a, "안드로이드 기본 카메라 촬영");
    await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
    const old=await page.locator(".editor-preview img").getAttribute("src");
    await directGallery.dispatchEvent("cancel");
    assert.equal(await page.locator(".editor-preview img").getAttribute("src"),old);
    await chooser(page,directGallery,{name:"broken.png",mimeType:"image/png",buffer:Buffer.from("bad")},"안드로이드 기본 갤러리 사진 선택");
    await page.getByRole("alert").waitFor();
    assert.equal(await page.locator(".editor-preview img").getAttribute("src"),old);
    // Explicit native retry is still available, and successful recovery
    // re-enables the normal native button for that source.
    await page.evaluate(()=>window.__cameraMode="success");
    await page.getByRole("button",{name:"네이티브 촬영 다시 시도"}).click();
    await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
    await page.evaluate(()=>window.__cameraMode="cancel");
    await nativeCamera.click();
    await page.getByText("사진 준비 완료!",{exact:false}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__calls),["CAMERA","PHOTOS","CAMERA","CAMERA"]);
    assert.equal(await page.locator(".editor-preview img").getAttribute("src"),old);
    assert.equal(await page.getByRole("textbox",{name:"제품명 *",exact:true}).inputValue(),name);
    await page.getByRole("button",{name:"내 술장에 저장",exact:true}).click();
    await page.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
    await page.reload();
    await page.getByRole("button",{name,exact:true}).waitFor();
    assert.equal((await snapshot(page,name)).bottleImageUrl,old);
    assert.deepEqual(errors,[]);
    await page.close();

    const scan = await browser.newPage({viewport:{width:430,height:844}});
    const scanErrors = []; scan.on("pageerror",e=>scanErrors.push(e.message));
    await scan.addInitScript(()=>{
      window.Capacitor = {getPlatform:()=>"android",isPluginAvailable:()=>false};
      HTMLInputElement.prototype.click = function(){throw new DOMException("blocked","NotAllowedError");};
    });
    await openAdd(scan,"사진으로 술 찾기 · 영문 라벨");
    await scan.getByRole("button",{name:"라벨 촬영",exact:true}).click();
    await scan.getByRole("alert").filter({hasText:"사진 선택기를 열지 못했어요"}).waitFor();
    const front = scan.getByLabel("앞면 기본 카메라 촬영",{exact:true});
    const gallery = scan.getByLabel("앞면 기본 갤러리 선택",{exact:true});
    await chooser(scan,front,a,"앞면 기본 카메라 촬영");
    await scan.locator(".scan-photo").waitFor();
    const frontSrc=await scan.locator(".scan-photo").getAttribute("src");
    await scan.getByText("뒷면 라벨 추가 · 도수와 용량 보완",{exact:true}).click();
    const rear = scan.getByLabel("뒷면 기본 갤러리 선택",{exact:true});
    await chooser(scan,rear,b,"뒷면 기본 갤러리 선택");
    await scan.locator(".scan-back-photo").waitFor();
    const rearSrc=await scan.locator(".scan-back-photo").getAttribute("src");
    await rear.dispatchEvent("cancel");
    await scan.getByText("사진 선택을 취소했어요. 기존 라벨은 그대로 유지됩니다.").waitFor();
    assert.equal(await scan.locator(".scan-photo").getAttribute("src"),frontSrc);
    assert.equal(await scan.locator(".scan-back-photo").getAttribute("src"),rearSrc);
    // A rejected pair must not change either existing image.
    await chooser(scan,gallery,[b,{name:"invalid.png",mimeType:"image/png",buffer:Buffer.from("bad")}],"앞면 기본 갤러리 선택");
    await scan.getByRole("alert").waitFor();
    assert.equal(await scan.locator(".scan-photo").getAttribute("src"),frontSrc);
    assert.equal(await scan.locator(".scan-back-photo").getAttribute("src"),rearSrc);
    await scan.getByRole("button",{name:"직접 입력으로 진행",exact:true}).click();
    const scanName="라벨 직접 선택 테스트 병";
    await scan.getByRole("textbox",{name:"제품명 *",exact:true}).fill(scanName);
    await scan.getByRole("spinbutton",{name:"도수 (%) *",exact:true}).fill("40");
    await scan.getByRole("spinbutton",{name:"용량 (ml) *",exact:true}).fill("700");
    await scan.getByRole("button",{name:"내 술장에 저장",exact:true}).click();
    await scan.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
    await scan.reload();
    await scan.getByRole("button",{name:scanName,exact:true}).waitFor();
    assert.equal((await snapshot(scan,scanName)).bottleImageUrl,frontSrc);
    assert.deepEqual(scanErrors,[]);
    await scan.close();
    console.log("Android direct photo picker + native retry + IndexedDB reload PASS");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
