const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/lib/nativeBridge.ts", "utf8");
const editor = fs.readFileSync("src/components/BottleEditor.tsx", "utf8");
// A provider-only content:// webPath must also have a converted local candidate.
// A broken provider webPath must not prevent a valid converted native path
// from reaching the existing byte-signature and size validation pipeline.
assert.match(source, /const candidates=\[usableLocalPath\(photo\?\.webPath\),usableLocalPath\(photo\?\.path && cap\(\)\?\.convertFileSrc\?\.\(photo\.path\)\),usableLocalPath\(photo\?\.webPath && cap\(\)\?\.convertFileSrc\?\.\(photo\.webPath\)\)\]/);
assert.match(source, /for\(const candidate of new Set\(candidates\)\)/);
assert.match(source, /catch\(error\)\{fetchError=error;\}/);
assert.match(source, /throw fetchError instanceof Error\?fetchError:new Error/);
// Broken provider URLs must fall through to the converted native path even when
// fetch returns an HTML error document or an incomplete 206 response.
assert.match(source, /if\(response\.status===206\)throw new Error/);
assert.match(source, /const responseType=response\.headers\.get\("content-type"\)/);
assert.match(source, /const genericType=responseType===\"application\/octet-stream\"/);
assert.match(source, /throw new Error\("사진 파일 형식이 올바르지 않습니다\."\)/);

// Android may expose a JS bridge while the Camera native plugin is absent.
assert.match(source, /isPluginAvailable\?:\(name:string\)=>boolean/);
assert.match(source, /bridge\.isPluginAvailable\("Camera"\)/);
assert.match(source, /if\(!hasNativeCameraBridge\(\)\)throw new Error/);
// Native plugin failure offers a direct, user-gesture-driven system picker retry.
assert.match(editor, /const \[fallbackSource, setFallbackSource\] = useState<"CAMERA"\|"PHOTOS">\(\)/);
assert.match(editor, /setFallbackSource\(source\);\s*setError\(reason\+\(source==="CAMERA"/);
assert.match(editor, /fallbackSource && !busy && <div role="group" aria-label="사진 불러오기 대체 방법">[\s\S]*?<label[^>]*>기본 [\s\S]*?<input type="file" aria-label="복구용 사진 파일 선택"[^>]*onChange=\{e=>\{void selectPhoto\(e\.target\.files\?\.\[0\]\)/);
assert.match(editor, /setFallbackSource\(undefined\);\s*const input=/);

// Camera failure must offer a distinct gallery recovery action in the same
// error area, using the synchronous system picker rather than another plugin call.
assert.match(editor, /fallbackSource && !busy && <div role="group" aria-label="사진 불러오기 대체 방법">/);
assert.match(editor, /fallbackSource==="CAMERA" && <label[^>]*>촬영이 안 되면 갤러리에서 선택<input type="file" aria-label="복구용 갤러리 사진 선택"[^>]*onChange=/);
assert.match(editor, /<input type="file" aria-label="복구용 사진 파일 선택"[^>]*onChange=\{e=>\{void selectPhoto\(e\.target\.files\?\.\[0\]\)/);

// A failed photo decode must preserve the existing preview and offer a direct
// user-gesture-driven system gallery retry (not a second native plugin call).
assert.match(editor, /if \(request\.current === token\) \{\s*setFallbackSource\("PHOTOS"\);\s*setError\(\(e instanceof Error/);
assert.match(editor, /다른 사진으로 다시 선택할 수 있어요/);
assert.match(editor, /fallbackSource && !busy && <div role="group" aria-label="사진 불러오기 대체 방법">[\s\S]*?<label[^>]*>기본 [\s\S]*?<input type="file" aria-label="복구용 사진 파일 선택"[^>]*onChange=\{e=>\{void selectPhoto\(e\.target\.files\?\.\[0\]\)/);
// Android document providers may advertise only a generic image MIME.
assert.ok(editor.includes('aria-label="술병 사진 파일" accept="image/*,image/jpeg'), "Gallery must accept generic image providers");
// Native button keyboard activation already synthesizes a click. A second
// keydown handler would open the Android gallery twice for Enter/Space.
const previewButton = editor.slice(editor.indexOf('<button type="button" className="editor-preview"'), editor.indexOf('<div className="photo-actions">'));
assert.match(previewButton, /onClick=\{\(\)=>\{if\(!busy\)pickPhoto\("PHOTOS"\);\}\}/);
assert.doesNotMatch(previewButton, /onKeyDown=/, "Preview must use native button keyboard activation only");
// File inputs must open synchronously from the user tap in Android WebView.
assert.match(editor, /function pickPhoto\(source:"CAMERA"\|"PHOTOS"\)\s*\{/);
assert.match(editor, /const input=\(source==="CAMERA"\?cameraRef:albumRef\)\.current;/);
assert.match(editor, /input\.value="";\s*input\.click\(\);/, "Picker must reset the input and open synchronously to support repeated selection");
assert.doesNotMatch(editor, /async function pickPhoto/);
// Native retry is allowed only as a separate explicit action; the primary
// Android file input must remain synchronous and usable without the plugin.
const picker = editor.slice(editor.indexOf('function pickPhoto('), editor.indexOf('async function selectPhoto('));
assert.doesNotMatch(picker, /nativePhoto\(/);
assert.match(editor, /async function retryNativePhoto\(source:"CAMERA"\|"PHOTOS", forceNative = false\)/);
assert.match(editor, /const file=await nativePhoto\(source\)/);
assert.match(editor, /if\(!file\)return; \/\/ Android picker cancelled/);
assert.match(editor, /기본 사진 촬영 또는 사진 선택 버튼으로 다시 시도해 주세요/);
assert.match(editor, /기본 사진 선택 버튼으로 다시 시도해 주세요/);
// Native plugin failure must expose the real cause, preserve the current image,
// and offer the synchronous system picker for recovery.
assert.match(editor, /const detail=e instanceof Error \? e.message : "";/);
assert.match(editor, /setFallbackSource\(source\);\s*setError\(reason\+/);
assert.match(editor, /capture="environment"/);
// Samsung camera apps may only advertise image/* for ACTION_IMAGE_CAPTURE.
// Keep explicit HEIC/HEIF extensions for gallery/document providers.
assert.match(editor, /accept="image\/\*,[^"]*image\/heic[^"]*image\/heif[^"]*" capture="environment"/);

assert.match(editor, /accept="[^"]*image\/heic[^"]*image\/heif[^"]*" capture="environment"/, "Galaxy HEIC/HEIF camera captures must reach the system file picker");
assert.match(editor, /ref=\{albumRef\}[^>]*accept="[^"]*\.heic[^"]*\.heif[^"]*"[^>]*onChange=/, "Galaxy HEIC/HEIF gallery files must reach photo processing");
// A missing native camera plugin must not expose buttons that always fail.
// Android still offers the synchronous system camera and gallery file inputs.
// Gate optional native retry buttons on actual Android plugin installation, not
// the presence of a JavaScript proxy: a proxy alone caused unusable buttons.
assert.match(editor, /isNativeAndroid\(\) && hasInstalledNativeCamera\(\)/);
assert.match(editor, /import \{ isNativeAndroid, hasInstalledNativeCamera, nativePhoto \}/);
assert.match(source, /export function hasInstalledNativeCamera\(\)/);
assert.match(source, /isPluginAvailable\?\.\("Camera"\)===true/);
assert.match(source, /export function hasNativeCameraBridge\(\)/);
assert.match(editor, /async function selectPhoto\(file\?: File\)/);
assert.match(source, /const chunks:ArrayBuffer\[\]=\[\]/);
// Older Galaxy WebViews may return a local photo without ReadableStream.
// Only a declared bounded payload may use the Blob fallback; reject mismatched bytes.
assert.match(source, /if\(reportedSize===undefined \|\| reportedSize===0\)throw new Error/);
assert.match(source, /blob=await response\.blob\(\)/);
assert.match(source, /if\(blob\.size!==reportedSize\)throw new Error\("사진 데이터가 일부만 전송되었습니다\."\)/);

// Camera providers may return only a native path. Convert it before validating/fetching.
// Both local candidates must be retained: a broken provider URL must not mask a valid converted path.
assert.match(source, /const candidates=\[usableLocalPath\(photo\?\.webPath\),usableLocalPath\(photo\?\.path && cap\(\)\?\.convertFileSrc\?\.\(photo\.path\)\),usableLocalPath\(photo\?\.webPath && cap\(\)\?\.convertFileSrc\?\.\(photo\.webPath\)\)\]/);
assert.match(source, /for\(const candidate of new Set\(candidates\)\)/);
assert.match(source, /url\.origin===window\.location\.origin/);
assert.match(source, /url\.protocol==="capacitor:"&&url\.hostname==="localhost"/);
assert.match(source, /if\(!candidates\.length\)throw new Error\("카메라에서 사진 경로를 전달하지 않았어요/);
assert.match(source, /fetch\(candidate,\{redirect:"error"\}\)/);
// A redirected provider response must report the redirect-specific failure,
// not a generic read error; users can then retry through the system picker.
assert.match(source, /if\(response\.redirected\)throw new Error\("카메라 사진의 리디렉션 경로를 확인하지 못했어요\."\)/);
assert.match(source, /if\(!response\.ok\)throw new Error\("사진을 읽지 못했어요\."\)/);
assert.doesNotMatch(source, /fetch\(photo\.path/);
// Native Capacitor 7 plugins need a JS proxy; the bridge alone is not sufficient.
assert.match(source, /registerPlugin\?:/);
assert.match(source, /nativePlugin<CameraPlugin>\("Camera"\)/);
assert.match(source, /nativePlugin<Plugin>\("Filesystem"\)/);
assert.match(source, /nativePlugin<Plugin>\("Share"\)/);
assert.match(source, /chunks\.push\(Uint8Array\.from\(value\)\.buffer\)/);
// Guard TypeScript narrowing: check undefined before comparing optional header size.
assert.match(source, /reportedSize===undefined\|\|!Number\.isSafeInteger\(reportedSize\)\|\|reportedSize<0/);
// Number.isFinite does not narrow number | undefined in TypeScript.
assert.match(source, /reportedSize!==undefined&&reportedSize>20\*1024\*1024/);
assert.doesNotMatch(source, /Number\.isFinite\(reportedSize\)&&reportedSize>/);
// A literal backslash-n after // would comment out chunks.push and silently drop photo bytes.
assert.doesNotMatch(source, /\/\/[^\r\n]*\\n[^\r\n]*chunks\.push/);
// Galaxy HEIF containers may declare a generic major brand and HEIC as a
// compatible brand; reject unrelated ISO BMFF and truncated brand tables.
assert.match(fs.readFileSync("src/lib/bottlePhoto.ts", "utf8"), /export function hasHeicBrand/);
(async () => {
 const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
 try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result = await page.evaluate(async () => {
   const {hasHeicBrand} = await import("/src/lib/bottlePhoto.ts");
   const box = (major, compatible, length = 24) => {
    const bytes = new Uint8Array(length);
    new DataView(bytes.buffer).setUint32(0, length);
    const write = (at, value) => [...value].forEach((c,i) => {bytes[at+i] = c.charCodeAt(0);});
    write(4, "ftyp"); write(8, major); if (compatible) write(16, compatible);
    return bytes;
   };
   return {
    compatible: hasHeicBrand(box("isom","heic")),
    major: hasHeicBrand(box("heic","")),
    unrelated: hasHeicBrand(box("isom","mp42")),
    truncated: hasHeicBrand(box("isom","heic").slice(0,16)),
    minorNotBrand: hasHeicBrand(box("isom","mp42").map((b,i)=>i>=12&&i<16?"heic".charCodeAt(i-12):b))
   };
  });
  assert.deepEqual(result,{compatible:true,major:true,unrelated:false,truncated:false,minorNotBrand:false});
  console.log("HEIC compatible brand detection PASS");
 } finally {await browser.close();}
})().catch(e => {console.error(e);process.exitCode=1;});

(async () => {
 const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
 try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result = await page.evaluate(async () => {
   const { nativePhoto, hasNativeCameraBridge } = await import("/src/lib/nativeBridge.ts");
   window.Capacitor = {getPlatform: () => "android", isPluginAvailable: () => false, registerPlugin: () => {throw new Error("Must not register unavailable plugin");}};
   const unavailableHidden = !hasNativeCameraBridge();
   let unavailableRejected = false;
   try { await nativePhoto("CAMERA"); } catch(e) { unavailableRejected = /카메라 모듈/.test(String(e)); }
   window.Capacitor = {getPlatform: () => "android", isPluginAvailable: name => name === "Camera", registerPlugin: () => ({getPhoto: async () => ({webPath:"/mock-photo",format:"jpeg"})})};
   const availableShown = hasNativeCameraBridge();
   const originalFetch = window.fetch;
   const originalCap = window.Capacitor;
   const jpegBytes = new Uint8Array([0xff,0xd8,0xff,0xd9]);
   const pngBytes = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
   const webpBytes = new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80]);
   const heicBytes = new Uint8Array([0,0,0,24,102,116,121,112,104,101,105,99,0,0,0,0,104,101,105,99,0,0,0,0]);
   let payload = jpegBytes;
   let declared = null;
   let responseType = null;
   let photoFormat = "jpeg";
   let photoPath = "/mock-photo";
   let fetchCount = 0;
   let redirectBlockedAtFetch = false;
   window.Capacitor = { getPlatform: () => "android", Plugins: { Camera: { getPhoto: async () => ({ webPath: photoPath, format: photoFormat }) } } };
   window.fetch = async (_url, options) => { fetchCount++; redirectBlockedAtFetch = options?.redirect === "error";
    return new Response(payload, { headers: { ...(declared === null ? {} : { "content-length": String(declared) }), ...(responseType === null ? {} : { "content-type": responseType }) } }); };
   try {
    // Capacitor 7: plugin proxy may be registered lazily instead of in Plugins.
    const pluginCalls = [];
    window.Capacitor = {
      getPlatform: () => "android",
      registerPlugin: name => {
        pluginCalls.push(name);
        if (name === "Camera") return { getPhoto: async () => ({webPath: "/mock-photo", format: "jpeg"}) };
        throw new Error("unexpected plugin");
      }
    };
    responseType = "image/jpeg";
    const registeredPhoto = await nativePhoto("CAMERA");
    const lazyRegistrationWorks = registeredPhoto?.size === jpegBytes.length && pluginCalls.join(",") === "Camera" && redirectBlockedAtFetch;
    window.Capacitor = { getPlatform: () => "android", Plugins: { Camera: { getPhoto: async () => ({ webPath: photoPath, format: photoFormat }) } } };
    responseType = null;
    window.Capacitor = { getPlatform: () => "android", Plugins: { Camera: { getPhoto: async () => ({ format: "jpeg" }) } } };
    let missingPathRejected = false;
    try { await nativePhoto("CAMERA"); } catch(e) { missingPathRejected = /사진 경로/.test(String(e)); }
    window.Capacitor = { getPlatform: () => "android", Plugins: { Camera: { getPhoto: async () => ({ webPath: photoPath, format: photoFormat }) } } };
    const normalFetch = window.fetch;
    window.fetch = async () => new Response(payload, { status: 206, headers: { "content-type": "image/jpeg" } });
    let partialResponseRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { partialResponseRejected = /일부만 전송/.test(String(e)); }
    window.fetch = normalFetch;
    const redirectedFetch = window.fetch;
    window.fetch = async () => { const redirected = new Response(payload, {headers: {"content-type": "image/jpeg"}}); Object.defineProperty(redirected, "url", {value: "https://example.com/redirected-photo"}); return redirected; };
    let redirectedRemoteRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { redirectedRemoteRejected = /경로/.test(String(e)); }
    window.fetch = async () => { const hidden = new Response(payload, {headers: {"content-type": "image/jpeg"}}); Object.defineProperty(hidden, "redirected", {value: true}); return hidden; };
    let hiddenRedirectRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { hiddenRedirectRejected = /리디렉션 경로/.test(String(e)); }
    window.fetch = async () => { const local = new Response(payload, {headers: {"content-type": "image/jpeg"}}); Object.defineProperty(local, "redirected", {value: true}); Object.defineProperty(local, "url", {value: window.location.origin + "/different-photo"}); return local; };
    let localRedirectRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { localRedirectRejected = /리디렉션 경로/.test(String(e)); }
    window.fetch = redirectedFetch;
    photoPath = "https://example.com/steal";
    const beforeRemote = fetchCount;
    let remoteRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { remoteRejected = /경로/.test(String(e)); }
    const remoteNotFetched = fetchCount === beforeRemote;
    // A provider may return HTTP 200 with corrupt bytes at webPath, while
    // Capacitor's converted native path still contains the real image.
    let recoveredFromCorrupt = false;
    let recoveredFromTruncated = false;
    window.Capacitor = { getPlatform: () => "android", convertFileSrc: () => window.location.origin + "/valid-converted", Plugins: { Camera: { getPhoto: async () => ({webPath:"/corrupt-first",path:"file:///camera.jpg",format:"jpeg"}) } } };
    window.fetch = async url => new Response(String(url).includes("valid-converted") ? jpegBytes : new Uint8Array([1,2,3,4]), {headers: {"content-type":"image/jpeg"}});
    const recovered = await nativePhoto("CAMERA");
    recoveredFromCorrupt = recovered?.size === jpegBytes.length && recovered?.type === "image/jpeg";
    window.fetch = async url => new Response(String(url).includes("valid-converted") ? jpegBytes : new Uint8Array([0xff,0xd8]), {headers: {"content-type":"image/jpeg","content-length":String(String(url).includes("valid-converted") ? jpegBytes.length : 5)}});
    const recoveredTruncated = await nativePhoto("PHOTOS");
    recoveredFromTruncated = recoveredTruncated?.size === jpegBytes.length;
    window.fetch = normalFetch;
    window.Capacitor = { getPlatform: () => "android", Plugins: { Camera: { getPhoto: async () => ({ webPath: photoPath, format: photoFormat }) } } };
    if (!recoveredFromCorrupt || !recoveredFromTruncated) throw new Error("native camera must retry converted path after invalid HTTP 200 bytes");
    photoPath = "/mock-photo";
    photoFormat = "gif";
    // A stale format label must not reject valid JPEG bytes from a gallery provider.
    let unsupportedRejected = false;
    try { const file = await nativePhoto("PHOTOS"); unsupportedRejected = file?.type === "image/jpeg" && file?.size === jpegBytes.length; } catch (e) { unsupportedRejected = false; }
    photoFormat = "heic"; payload = heicBytes; responseType = "image/heic";
    // Valid 24-byte ftyp box: reject truncated HEIC instead of weakening production validation.
    const nativeHeic = await nativePhoto("PHOTOS");
    const heicAccepted = nativeHeic?.type === "image/heic" && nativeHeic?.size === heicBytes.length;
    responseType = "image/heif"; photoFormat = "heif";
    const nativeHeif = await nativePhoto("PHOTOS");
    const heifAccepted = nativeHeif?.type === "image/heic";
    payload = jpegBytes; responseType = "image/heic"; photoFormat = "heic";
    // Providers may mislabel actual bytes; only the verified signature sets the output MIME.
    let forgedHeicRejected = false;
    try { const file = await nativePhoto("PHOTOS"); forgedHeicRejected = file?.type === "image/jpeg" && file?.size === jpegBytes.length; } catch (e) { forgedHeicRejected = false; }
    photoFormat = "jpeg";
    responseType = "text/html";
    let htmlRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { htmlRejected = /형식/.test(String(e)); }
    responseType = "image/jpeg; charset=binary";
    declared = 21 * 1024 * 1024;
    let headerRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { headerRejected = /20MB/.test(String(e)); }
    declared = jpegBytes.length + 1;
    responseType = "image/jpeg";
    let truncatedRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { truncatedRejected = /일부만 전송/.test(String(e)); }
    declared = -1;
    let invalidLengthRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { invalidLengthRejected = /크기 정보/.test(String(e)); }
    declared = "NaN";
    let nonnumericRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { nonnumericRejected = /크기 정보/.test(String(e)); }
    declared = 1.5;
    let fractionalRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { fractionalRejected = /크기 정보/.test(String(e)); }
    declared = null;
    responseType = "image/png";
    let mismatchRejected = false;
    try { const file = await nativePhoto("PHOTOS"); mismatchRejected = file?.type === "image/jpeg" && file?.size === jpegBytes.length; } catch (e) { mismatchRejected = false; }
    responseType = "image/jpeg";
    payload = new Uint8Array(20 * 1024 * 1024 + 1);
    let actualRejected = false;
    try { await nativePhoto("CAMERA"); } catch (e) { actualRejected = /20MB/.test(String(e)); }
    payload = pngBytes;
    photoFormat = "PNG"; responseType = "image/png";
    const uppercase = await nativePhoto("PHOTOS");
    payload = webpBytes;
    photoFormat = undefined; responseType = "image/webp";
    const inferred = await nativePhoto("PHOTOS");
    responseType = null;
    const missingMimeInferred = await nativePhoto("PHOTOS");
    const missingMimeAccepted = missingMimeInferred?.type === "image/webp" && missingMimeInferred?.size === webpBytes.length;
    responseType = "application/octet-stream";
    const genericMimePhoto = await nativePhoto("PHOTOS");
    const genericMimeAccepted = genericMimePhoto?.type === "image/webp" && genericMimePhoto?.size === webpBytes.length;
    photoFormat = "jpeg"; // A provider claiming JPEG must not relabel WebP bytes.
    let genericMismatchRejected = false;
    try { const file = await nativePhoto("PHOTOS"); genericMismatchRejected = file?.type === "image/webp" && file?.size === webpBytes.length; } catch (e) { genericMismatchRejected = false; }
    photoFormat = undefined;
    responseType = null;
    payload = new Uint8Array([1,2,3,4,5,6,7,8,9,10,11,12]);
    let unknownRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { unknownRejected = /손상되었거나 지원하지 않는 형식/.test(String(e)); }
    payload = jpegBytes;
    photoFormat = "jpeg"; responseType = "image/jpeg";
    const small = await nativePhoto("PHOTOS");
    payload = new Uint8Array([]);
    let emptyRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { emptyRejected = /20MB/.test(String(e)); }
    let cancelled = false, reads = 0;
    window.fetch = async () => new Response(new ReadableStream({
      pull(controller) {
        // The browser may prefetch another pull before cancellation propagates.
        // Keep the stream pending rather than erroring on that extra pull.
        if (reads < 2) {
          reads++;
          controller.enqueue(new Uint8Array(11 * 1024 * 1024));
        }
      },
      cancel() { cancelled = true; }
    }));
    let streamedRejected = false;
    try { await nativePhoto("CAMERA"); } catch (e) { streamedRejected = /20MB/.test(String(e)); }
    // Older Android WebViews can omit ReadableStream. A declared, bounded
    // image must be accepted, while missing or dishonest lengths are rejected.
    window.fetch = async () => { const response = new Response(jpegBytes, {headers: {"content-type":"image/jpeg","content-length":String(jpegBytes.length)}}); Object.defineProperty(response,"body",{value:null}); return response; };
    const blobFallbackPhoto = await nativePhoto("PHOTOS");
    const missingStreamAccepted = blobFallbackPhoto?.size === jpegBytes.length && blobFallbackPhoto?.type === "image/jpeg";
    window.fetch = async () => { const response = new Response(jpegBytes, {headers: {"content-type":"image/jpeg"}}); Object.defineProperty(response,"body",{value:null}); return response; };
    let missingStreamLengthRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { missingStreamLengthRejected = /크기를 확인/.test(String(e)); }
    window.fetch = async () => { const response = new Response(jpegBytes, {headers: {"content-type":"image/jpeg","content-length":String(jpegBytes.length+1)}}); Object.defineProperty(response,"body",{value:null}); return response; };
    let missingStreamTruncationRejected = false;
    try { await nativePhoto("PHOTOS"); } catch (e) { missingStreamTruncationRejected = /일부만 전송/.test(String(e)); }
    let fragmentedCancelled = false, fragments = 0;
    window.fetch = async () => new Response(new ReadableStream({
      pull(controller) { fragments++; controller.enqueue(new Uint8Array([1])); },
      cancel() { fragmentedCancelled = true; }
    }), {headers: {"content-type":"image/jpeg"}});
    let fragmentedRejected = false;
    try { await nativePhoto("CAMERA"); } catch (e) { fragmentedRejected = /잘게 나뉘어/.test(String(e)); }
    return { unavailableHidden, unavailableRejected, availableShown, heicAccepted, heifAccepted, forgedHeicRejected, missingPathRejected, genericMimeAccepted, genericMismatchRejected, localRedirectRejected, fragmentedRejected, fragmentedCancelled, fragmentsBounded: fragments <= 4098, lazyRegistrationWorks, hiddenRedirectRejected, redirectedRemoteRejected, partialResponseRejected, remoteRejected, remoteNotFetched, unsupportedRejected, htmlRejected, headerRejected, truncatedRejected, invalidLengthRejected, nonnumericRejected, fractionalRejected, mismatchRejected, actualRejected, smallAccepted: small?.size === jpegBytes.length && small?.type === "image/jpeg", uppercaseAccepted: uppercase?.type === "image/png", inferredAccepted: inferred?.type === "image/webp", missingMimeAccepted, unknownRejected, emptyRejected, streamedRejected, missingStreamAccepted, missingStreamLengthRejected, missingStreamTruncationRejected, cancelled, stoppedEarly: reads === 2 };
   } finally { window.fetch = originalFetch; window.Capacitor = originalCap; }
  });
  assert.deepEqual(result, { unavailableHidden: true, unavailableRejected: true, availableShown: true, heicAccepted: true, heifAccepted: true, forgedHeicRejected: true, missingPathRejected: true, genericMimeAccepted: true, genericMismatchRejected: true, localRedirectRejected: true, fragmentedRejected: true, fragmentedCancelled: true, fragmentsBounded: true, lazyRegistrationWorks: true, hiddenRedirectRejected: true, redirectedRemoteRejected: true, partialResponseRejected: true, remoteRejected: true, remoteNotFetched: true, unsupportedRejected: true, htmlRejected: true, headerRejected: true, truncatedRejected: true, invalidLengthRejected: true, nonnumericRejected: true, fractionalRejected: true, mismatchRejected: true, actualRejected: true, smallAccepted: true, uppercaseAccepted: true, inferredAccepted: true, missingMimeAccepted: true, unknownRejected: true, emptyRejected: true, streamedRejected: true, missingStreamAccepted: true, missingStreamLengthRejected: true, missingStreamTruncationRejected: true, cancelled: true, stoppedEarly: true });
  console.log("native photo size limits PASS");
 } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
