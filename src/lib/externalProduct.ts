import { validBarcode, barcodeKey } from "./barcode";
export type ExternalProduct={name:string;brand:string;source:string;quantity:string};
function textField(value:unknown,max:number){return typeof value==="string"?value.trim().slice(0,max):"";}
export function parseExternalProduct(value:unknown,code:string):ExternalProduct|undefined{
 if(!validBarcode(code)||!value||typeof value!=="object")return;
 const data=value as Record<string,unknown>;
 if(data.status!==1||!data.product||typeof data.product!=="object")return;
 const p=data.product as Record<string,unknown>;
 const returned=textField(p.code??data.code,14);
 if(!validBarcode(returned)||barcodeKey(returned)!==barcodeKey(code))return;
 const name=textField(p.product_name,100);if(!name)return;
 return {name,brand:textField(p.brands,100),quantity:textField(p.quantity,100),source:"https://world.openfoodfacts.org/product/"+returned};
}
export async function lookupExternalProduct(code:string,signal:AbortSignal):Promise<ExternalProduct|undefined>{
 if(!validBarcode(code))throw new Error("바코드를 확인해 주세요.");
 const url="https://world.openfoodfacts.org/api/v2/product/"+code+".json?fields=code,product_name,brands,quantity";
 const response=await fetch(url,{signal,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{Accept:"application/json"}});
 if(response.status===404)return;
 if(!response.ok)throw new Error("외부 검색 서버에 연결하지 못했어요. 직접 등록할 수 있습니다.");
 const length=Number(response.headers.get("content-length"));
 if(Number.isFinite(length)&&length>256*1024)throw new Error("외부 검색 결과가 너무 큽니다. 직접 등록해 주세요.");
 const reader=response.body?.getReader();
 if(!reader)return parseExternalProduct(await response.json(),code);
 const chunks:Uint8Array[]=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>256*1024)throw new Error("외부 검색 결과가 너무 큽니다. 직접 등록해 주세요.");
   chunks.push(value);
  }
 }finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(size);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return parseExternalProduct(JSON.parse(new TextDecoder().decode(bytes)),code);
}
