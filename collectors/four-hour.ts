import {parseFourH,emptyFourH,type FourHRead} from "../core/bluebelly-4h-levels.ts";
import {QUOTE_SYMBOLS} from "./twelve-data-quote.ts";
export const FOUR_H_UNIVERSE=[...QUOTE_SYMBOLS,"XAU/USD","USD/JPY","EUR/USD","BTC/USD"] as const;
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
export function readFourHour(symbol:string,raw:unknown,now:Date):FourHRead{
 const r=obj(raw),p=obj(r.payload),m=obj(p.meta),retrieved=typeof r.retrievedAt==="string"?Date.parse(r.retrievedAt):NaN;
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
