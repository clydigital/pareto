import {gzipSync,gunzipSync} from "node:zlib";
import {parseFourH,emptyFourH,type FourHRead} from "../core/bluebelly-4h-levels.ts";
import {QUOTE_SYMBOLS} from "./twelve-data-quote.ts";
export const FOUR_H_UNIVERSE=[...QUOTE_SYMBOLS,"XAU/USD","USD/JPY","EUR/USD","BTC/USD"] as const;
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const FOUR_H_FORMAT="PACKED_4H_GZIP_V1";
function decodedFourHour(raw:unknown){
 const p=obj(raw);
 if(p.format===undefined){if(p.compressedValues!==undefined)throw Error("Unexpected compressed 4H history");return p;}
 if(p.format!==FOUR_H_FORMAT||p.values!==undefined||typeof p.compressedValues!=="string"||p.compressedValues.length>180000||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.compressedValues))throw Error("Invalid compressed 4H history");
 const bytes=Buffer.from(p.compressedValues,"base64");if(bytes.toString("base64")!==p.compressedValues)throw Error("Noncanonical 4H encoding");
 const rows=JSON.parse(gunzipSync(bytes,{maxOutputLength:180000}).toString("utf8"));
 if(!Array.isArray(rows)||rows.length>1200||rows.some(v=>!Array.isArray(v)||v.length!==2||typeof v[0]!=="string"||!(typeof v[1]==="string"||typeof v[1]==="number"&&Number.isFinite(v[1]))))throw Error("Invalid packed 4H rows");
 return {...p,values:rows.map(v=>({datetime:v[0],close:v[1]}))};
}
export function readFourHour(symbol:string,raw:unknown,now:Date):FourHRead{
 const r=obj(raw);let p:Record<string,unknown>;
 try{p=decodedFourHour(r.payload);}catch{return emptyFourH(symbol,"Invalid private cache encoding","INVALID_HISTORY");}
 const m=obj(p.meta),retrieved=typeof r.retrievedAt==="string"?Date.parse(r.retrievedAt):NaN;
 if(!(FOUR_H_UNIVERSE as readonly string[]).includes(symbol)||r.provider!=="Twelve Data"||r.requestTimezone!=="UTC"||!Number.isFinite(retrieved)||retrieved>+now||!Number.isFinite(+now))return emptyFourH(symbol,"No validated UTC source input");
 if(m.symbol!==symbol||m.interval!=="4h"||m.timezone!==undefined&&m.timezone!=="UTC")return emptyFourH(symbol,"Instrument, interval or timezone mismatch","INVALID_HISTORY");
 if(symbol.includes("/")&&(m.currency_base!==symbol.split("/")[0]||m.currency_quote!==symbol.split("/")[1]))return emptyFourH(symbol,"Missing exact base/quote currency identity","INVALID_HISTORY");
 // Exclude windows that were still forming at acquisition, even when re-read later.
 const acquired=parseFourH(p,symbol,new Date(retrieved));
 if(acquired.status!=="INDICATIVE")return {...acquired,events:[],lastExits:{},priorPositions:{}};
 const checked=parseFourH(p,symbol,now);
 if(checked.asOf!==acquired.asOf||checked.status!=="INDICATIVE")return {...acquired,status:"STALE",reason:"New completed window requires fresh acquisition",events:[],lastExits:{},priorPositions:{}};
 return acquired;
}
export async function fetchFourHour(symbol:string,key:string,transport:typeof fetch,clock=()=>new Date()){
 if(!(FOUR_H_UNIVERSE as readonly string[]).includes(symbol)||!key.trim())throw Error("Invalid 4H request");
 const url=new URL("https://api.twelvedata.com/time_series");url.searchParams.set("symbol",symbol);url.searchParams.set("interval","4h");url.searchParams.set("timezone","UTC");url.searchParams.set("outputsize","1100");url.searchParams.set("prepost","false");if(!symbol.includes("/"))url.searchParams.set("country","US");
 let res:Response;try{res=await transport(url,{headers:{Authorization:"apikey "+key,accept:"application/json"},signal:AbortSignal.timeout(12000),redirect:"error"});}catch{throw Error("4H transport unavailable");}
 if(!res.ok)throw Error("4H provider unavailable");
 const reader=res.body?.getReader();if(!reader)throw Error("Missing history");let bytes=0,body="";const decoder=new TextDecoder();
 try{while(true){const c=await reader.read();if(c.done)break;bytes+=c.value.byteLength;if(bytes>2000000)throw Error("Oversized 4H history");body+=decoder.decode(c.value,{stream:true});}body+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 let payload:unknown;try{payload=JSON.parse(body);}catch{throw Error("Invalid 4H response");}
 const now=clock(),record={provider:"Twelve Data",requestTimezone:"UTC",retrievedAt:now.toISOString(),payload};
 if(readFourHour(symbol,record,now).status!=="INDICATIVE")throw Error("4H history unavailable or incomplete");return record;
}

// Preserve exactly the UTC open-time/close observations used by the existing
// kernel, including the acquisition-time forming bar (never promoted later).
// A lossless encoding must yield the identical read at acquisition and now.
export function packFourHour(symbol:string,raw:unknown,now:Date){
 const r=obj(raw),p=decodedFourHour(r.payload),acquired=new Date(String(r.retrievedAt??""));
 if(!Number.isFinite(+acquired)||+acquired>+now||readFourHour(symbol,raw,acquired).status!=="INDICATIVE"||!Array.isArray(p.values)||p.values.length>1200)throw Error("Unvalidated 4H source");
 const rows=p.values.map(v=>{const b=obj(v);return [b.datetime,b.close];});
 if(rows.some(v=>typeof v[0]!=="string"||!(typeof v[1]==="string"||typeof v[1]==="number"&&Number.isFinite(v[1]))))throw Error("Unvalidated 4H row");
 const plain={...r,payload:{status:p.status,meta:p.meta,values:rows.map(v=>({datetime:v[0],close:v[1]}))}};
 const encoded={...r,payload:{status:p.status,meta:p.meta,format:FOUR_H_FORMAT,compressedValues:gzipSync(JSON.stringify(rows),{level:9}).toString("base64")}};
 const candidate=Buffer.byteLength(JSON.stringify(encoded))<Buffer.byteLength(JSON.stringify(plain))?encoded:plain;
 for(const clock of [acquired,now])if(JSON.stringify(readFourHour(symbol,raw,clock))!==JSON.stringify(readFourHour(symbol,candidate,clock)))throw Error("4H repack changed observations");
 return candidate;
}
