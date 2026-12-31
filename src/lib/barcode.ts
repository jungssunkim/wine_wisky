import { supportedPhotoFile } from "./bottlePhoto";
export function normalizeBarcode(value:string):string {return value.normalize("NFKC").replace(/[\s-]/g,"");}
export function validBarcode(value:unknown):value is string {
 if(typeof value!=="string"||!/^\d+$/.test(value)||![8,12,13,14].includes(value.length))return false;
 const digits=value.split("").map(Number);const check=digits.pop()!;
 return (10-digits.reverse().reduce((sum,d,i)=>sum+d*(i%2===0?3:1),0)%10)%10===check;
}
export function barcodeKey(value:string):string {return normalizeBarcode(value).padStart(14,"0");}
type Detector={detect:(source:ImageBitmap)=>Promise<{rawValue:string}[]>};
type DetectorClass={new(options:{formats:string[]}):Detector;getSupportedFormats?:()=>Promise<string[]>};
export async function detectBarcode(file:File):Promise<string>{
 if(!await supportedPhotoFile(file))throw new Error("10MB 이하 JPG, PNG, WebP 사진을 선택해 주세요.");
 const C=(window as unknown as {BarcodeDetector?:DetectorClass}).BarcodeDetector;
 if(!C)throw new Error("이 기기는 사진 바코드 인식을 지원하지 않아요. 숫자를 직접 입력해 주세요.");
 const allowed=["ean_13","ean_8","upc_a","itf"];
 const formats=C.getSupportedFormats? (await C.getSupportedFormats()).filter(f=>allowed.includes(f)):allowed;
 if(!formats.length)throw new Error("지원하는 바코드 형식이 없습니다. 직접 입력해 주세요.");
 const image=await createImageBitmap(file,{resizeWidth:1600,resizeQuality:"high"});
 try{const found=await new C({formats}).detect(image);const codes=[...new Set(found.map(x=>normalizeBarcode(x.rawValue)).filter(validBarcode))];if(codes.length!==1)throw new Error("바코드 하나가 선명하게 보이도록 촬영하거나 직접 입력해 주세요.");return codes[0];}finally{image.close();}
}
