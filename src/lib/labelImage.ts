import { correctLabelGeometry, balanceLabelLight, normalizeLabelCorrection, type LabelCorrection } from "./labelCorrection";
/** Percent of the image trimmed from each edge. These values affect OCR only. */
export type LabelCrop = { left: number; right: number; top: number; bottom: number };
export const fullLabelCrop: LabelCrop = { left:0, right:0, top:0, bottom:0 };
export const centerLabelCrop: LabelCrop = { left:20, right:20, top:0, bottom:0 };
export const brandLabelCrop: LabelCrop = {left:10,right:10,top:0,bottom:65};
export const lowerLabelCrop: LabelCrop = {left:10,right:10,top:55,bottom:0};
export const footerLabelCrop: LabelCrop = {left:15,right:15,top:78,bottom:0};
export const MAX_VERTICAL_LABEL_TRIM = 85;
export function normalizeLabelCrop(crop: boolean | LabelCrop): LabelCrop {
  if (typeof crop === "boolean") return {...(crop ? centerLabelCrop : fullLabelCrop)};
  const edge=(n:number,max:number)=>Number.isFinite(n)?Math.max(0,Math.min(max,Math.round(n))):0;
  const top=edge(crop.top,MAX_VERTICAL_LABEL_TRIM), bottom=Math.min(edge(crop.bottom,MAX_VERTICAL_LABEL_TRIM),MAX_VERTICAL_LABEL_TRIM-top);
  return {left:edge(crop.left,35),right:edge(crop.right,35),top,bottom};
}
/** Keep recognition pixels separate from the persisted bottle thumbnail. */
export async function prepareLabelInput(source: string, crop: boolean | LabelCrop = false, correction:Partial<LabelCorrection> = {}): Promise<{primary: string; getRetry:()=>string}> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const width = image.naturalWidth, height = image.naturalHeight;
  if (!width || !height || Math.max(width, height) > 2000)
    throw new Error("라벨 이미지 크기를 확인하지 못했어요.");
  const edges = normalizeLabelCrop(crop);
  const adjustment=normalizeLabelCorrection(correction);
  const border = 16;
  const render=(area:LabelCrop)=>{
    const cropWidth = Math.max(1, Math.round(width * (100-area.left-area.right)/100));
    const cropHeight = Math.max(1, Math.round(height * (100-area.top-area.bottom)/100));
    const x = Math.min(width-cropWidth, Math.round(width*area.left/100));
    const y = Math.min(height-cropHeight, Math.round(height*area.top/100));
    const canvas = document.createElement("canvas");
    // Small phone thumbnails/crops can contain fewer than 16 pixels per
    // letter. Upscale within the native model's existing dimension limit.
    const longest = Math.max(cropWidth,cropHeight);
    const scale = longest >= 1100 ? 1 : Math.min(3,1200/longest);
    const outputWidth = Math.max(1,Math.round(cropWidth*scale));
    const outputHeight = Math.max(1,Math.round(cropHeight*scale));
    canvas.width = outputWidth + border * 2;
    canvas.height = outputHeight + border * 2;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("라벨 보정을 사용할 수 없어요.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, x, y, cropWidth, cropHeight, border, border, outputWidth, outputHeight);
    const corrected=correctLabelGeometry(canvas,adjustment);
    const correctedCtx=corrected.getContext("2d",{willReadFrequently:true});
    if(!correctedCtx)throw Error("라벨 보정을 사용할 수 없어요.");
    if(adjustment.localLight){
      const local=correctedCtx.getImageData(border,border,outputWidth,outputHeight);
      balanceLabelLight(local);correctedCtx.putImageData(local,border,border);
    }
    return {canvas:corrected,ctx:correctedCtx,cropWidth:outputWidth,cropHeight:outputHeight};
  };
  const first=render(edges);
  const primary=first.canvas.toDataURL("image/png");
  // On a portrait photo with no user crop, a second pass ignores a modest
  // amount of background. Never override a manually selected recognition area.
  const autoCenter=width/height<0.85 && Object.values(edges).every(v=>v===0);
  let cachedRetry:string|undefined;
  const getRetry=()=>{
  if(cachedRetry!==undefined)return cachedRetry;
  const {canvas,ctx,cropWidth,cropHeight}=autoCenter?render({left:10,right:10,top:0,bottom:0}):first;
  const pixels = ctx.getImageData(border, border, cropWidth, cropHeight);
  const histogram = new Uint32Array(256);
  const pixelCount=cropWidth*cropHeight;
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = Math.round(0.299 * pixels.data[i] + 0.587 * pixels.data[i+1] + 0.114 * pixels.data[i+2]);
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value; histogram[value]++;
  }
  const quantile = (fraction: number) => {
    const target = pixelCount * fraction;
    let cumulative = 0;
    for (let value = 0; value < 256; value++) {
      cumulative += histogram[value];
      if (cumulative >= target) return value;
    }
    return 255;
  };
  const low = quantile(0.03), high = quantile(0.97);
  const span = Math.max(40, high - low);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = Math.max(0, Math.min(255, Math.round((pixels.data[i] - low) * 255 / span)));
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = value;
  }
  ctx.putImageData(pixels, border, border);
  cachedRetry=canvas.toDataURL("image/png");
  return cachedRetry;
  };
  return {primary,getRetry};
}
/** Eager compatibility helper for existing diagnostics and benchmark tools. */
export async function prepareLabelImages(source:string,crop:boolean|LabelCrop=false,correction:Partial<LabelCorrection>={}){
  const input=await prepareLabelInput(source,crop,correction);
  return {primary:input.primary,retry:input.getRetry()};
}
