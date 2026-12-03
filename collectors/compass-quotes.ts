import {parseTwelveQuote,fetchTwelveQuote} from "./twelve-data-quote.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
import {expectedCompletedUsWeekdaySessionDay} from "../core/bluebelly-daily-report-session.ts";
export const COMPASS_SPECS=[
 {id:"XAUUSD",symbol:"XAU/USD",provider:"Twelve Data",unit:"USD / troy oz",precision:2},
 {id:"SPX",symbol:"^GSPC",provider:"FMP",unit:"index points",precision:2},
 {id:"NDX",symbol:"^NDX",provider:"FMP",unit:"index points",precision:2},
 {id:"SEMIS",symbol:"SMH",provider:"Twelve Data",unit:"USD / ETF share",precision:2},
 {id:"USDJPY",symbol:"USD/JPY",provider:"Twelve Data",unit:"JPY per USD",precision:3},
 {id:"EURUSD",symbol:"EUR/USD",provider:"Twelve Data",unit:"USD per EUR",precision:5}
] as const;
export type CompassId=typeof COMPASS_SPECS[number]["id"];
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const number=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v.trim()?Number(v):NaN;
const pos=(v:unknown)=>{const n=number(v);return Number.isFinite(n)&&n>0?n:null;};
const local=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function et(t:Date){const p=Object.fromEntries(local.formatToParts(t).map(p=>[p.type,p.value]));return {day:p.year+"-"+p.month+"-"+p.day,minute:Number(p.hour)*60+Number(p.minute)};}
export function parseCompassQuote(id:CompassId,raw:unknown,now:Date){
 const s=COMPASS_SPECS.find(s=>s.id===id)!;
 const missing={...s,price:null as number|null,changePct:null as number|null,observedAt:null as string|null,status:"UNAVAILABLE"};
 const r=obj(raw),retrieved=typeof r.retrievedAt==="string"?Date.parse(r.retrievedAt):NaN;
 if(r.provider!==s.provider||!Number.isFinite(retrieved)||!Number.isFinite(+now)||retrieved>+now)return missing;
 if(id==="SEMIS"){
 const q=parseTwelveQuote("SMH",r.payload,new Date(retrieved),now);
 return q?{...missing,price:q.price,changePct:q.changePct,observedAt:q.observedAt,status:q.status}:missing;
 }
 const isIndex=s.provider==="FMP";
 if(isIndex&&(!Array.isArray(r.payload)||r.payload.length!==1))return missing;
 const q=obj(isIndex?(r.payload as unknown[])[0]:r.payload);
 if(q.symbol!==s.symbol||q.status==="error"||(isIndex?q.exchange!=="INDEX":q.exchange!=="Forex"||typeof q.is_market_open!=="boolean"))return missing;
 const price=pos(isIndex?q.price:q.close),prior=pos(isIndex?q.previousClose:q.previous_close),ts=number(isIndex?q.timestamp:q.last_quote_at);
 if(price===null||!Number.isSafeInteger(ts)||ts<=0||ts*1000>retrieved)return missing;
 const at=new Date(ts*1000),age=+now-+at;
 let status="STALE";
 if(isIndex){
 const o=et(at),n=et(now),close=scheduledUsEquityCloseHourET(o.day),today=scheduledUsEquityCloseHourET(n.day);
 if(usEquitySessionCalendarBasis(o.day)!=="OFFICIAL_NYSE_2026_2028"||close===null||o.minute<570||o.minute>close*60)return missing;
 const open=today!==null&&n.minute>=570&&n.minute<today*60;
 if(open&&n.day===o.day&&age<=15*60000)status="RECENT";
 else if(!open&&o.day===expectedCompletedUsWeekdaySessionDay(now)&&o.minute>=close*60-15)status="LAST_SESSION";
 }else if(q.is_market_open===true&&age<=15*60000)status="RECENT";
 // No unsupported 24/5 holiday/session inference or official-close claim for FX.
 return {...missing,price,changePct:status!=="STALE"&&prior!==null?(price/prior-1)*100:null,observedAt:at.toISOString(),status};
}
export function readCompassQuotes(input:unknown,now:Date){
 const rows=obj(input);
 return COMPASS_SPECS.map(s=>parseCompassQuote(s.id,Object.hasOwn(rows,s.id)?rows[s.id]:null,now));
}
export async function fetchCompassQuote(id:CompassId,key:string,transport:typeof fetch,clock=()=>new Date()){
 const s=COMPASS_SPECS.find(s=>s.id===id);
 if(!s||!key.trim())throw Error("Quote access unavailable");
 if(id==="SEMIS")return {...await fetchTwelveQuote("SMH",key,transport,clock),provider:s.provider};
 const url=new URL(s.provider==="FMP"?"https://financialmodelingprep.com/stable/quote":"https://api.twelvedata.com/quote");
 url.searchParams.set("symbol",s.symbol);
 const headers:Record<string,string>={accept:"application/json"};
 if(s.provider==="FMP")url.searchParams.set("apikey",key);else{headers.Authorization="apikey "+key;url.searchParams.set("interval","1day");}
 // Never surface a transport exception, URL, raw provider body, or key in logs.
 let res:Response;
 try{res=await transport(url,{headers,redirect:"error",signal:AbortSignal.timeout(8000)});}catch{throw Error("Quote transport unavailable");}
 if(!res.ok)throw Error("Provider quote unavailable");
 const reader=res.body?.getReader();if(!reader)throw Error("Missing response");
 let count=0,body="";const decoder=new TextDecoder();
 try{while(true){const x=await reader.read();if(x.done)break;count+=x.value.byteLength;if(count>100000)throw Error("Oversized response");body+=decoder.decode(x.value,{stream:true});}body+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 const now=clock();let payload:unknown;try{payload=JSON.parse(body);}catch{throw Error("Invalid provider payload");}
 const record={provider:s.provider,payload,retrievedAt:now.toISOString()};
 if(parseCompassQuote(id,record,now).price===null)throw Error("Invalid quote identity or timestamp");
 return record;
}
