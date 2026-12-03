import {PILOT_ETFS,type PilotEtf,type History,type DailyBar} from "./us-etf-history.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const num=(x:unknown)=>typeof x==="number"?x:typeof x==="string"&&x.trim()?Number(x):NaN;
const day=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const mics=new Set(["ARCX","XNYS","XNAS","XNGS","XNMS","XNCM","XASE","BATS","CBOE","IEXG"]);
export function parseTwelveHistory(symbol:PilotEtf,raw:unknown,now:Date):History{
 if(!(PILOT_ETFS as readonly string[]).includes(symbol)||!Number.isFinite(+now))throw Error("Invalid history identity");
 const r=obj(raw),p=obj(r.payload),m=obj(p.meta),retrieved=typeof r.retrievedAt==="string"?Date.parse(r.retrievedAt):NaN,expected=expectedHomeEtfSession(now);
 if(r.provider!=="Twelve Data"||!Number.isFinite(retrieved)||retrieved>+now||!expected||p.status!=="ok"||m.symbol!==symbol||m.interval!=="1day"||m.currency!=="USD"||m.type!=="ETF"||m.exchange_timezone!=="America/New_York"||!mics.has(String(m.mic_code))||!Array.isArray(p.values)||p.values.length>5000)throw Error("History metadata unavailable or mismatched");
 const byDay=new Map<string,DailyBar>();
 for(const row of p.values){
 const v=obj(row),d=v.datetime;
 if(!day(d)||Date.parse(d+"T00:00:00Z")>+now)throw Error("Invalid date");
 if(d>expected)continue;
 if(scheduledUsEquityCloseHourET(d)===null||byDay.has(d))throw Error("Unexpected or duplicate session");
 const close=num(v.close),open=num(v.open),high=num(v.high),low=num(v.low),volume=num(v.volume);
 if(![close,open,high,low].every(Number.isFinite)||Math.min(close,open,high,low)<=0||low>Math.min(open,close)||high<Math.max(open,close))throw Error("Invalid OHLC");
 const b:DailyBar={time:Date.parse(d+"T00:00:00Z")/1000,close,open,high,low};
 if(Number.isFinite(volume)&&volume>=0)b.volume=volume;
 byDay.set(d,b);
 }
 const bars=[...byDay.values()].sort((a,b)=>a.time-b.time);if(!bars.length)throw Error("No completed history");
 const asOf=new Date(bars.at(-1)!.time*1000).toISOString().slice(0,10),recent:string[]=[];let calendar=true;
 for(let t=Date.parse(expected+"T00:00:00Z");recent.length<6;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028"){calendar=false;break;}if(scheduledUsEquityCloseHourET(d)!==null)recent.push(d);}
 const missingRecentSessions=recent.filter(d=>!byDay.has(d));
 return {symbol,source:"twelve-data",sourceUrl:"https://twelvedata.com/docs#time-series",basis:"provider_close_unverified",retrievedAt:new Date(retrieved).toISOString(),expectedSession:expected,asOf,status:!calendar?"UNVERIFIED_CALENDAR":asOf!==expected?"STALE":missingRecentSessions.length?"GAPPED":"CURRENT",missingRecentSessions,bars};
}
export async function fetchTwelveHistory(symbol:PilotEtf,key:string,transport:typeof fetch,outputsize=1500,clock=()=>new Date()){
 if(!(PILOT_ETFS as readonly string[]).includes(symbol)||!key.trim()||!Number.isInteger(outputsize)||outputsize<30||outputsize>5000)throw Error("Invalid history request");
 const url=new URL("https://api.twelvedata.com/time_series");url.searchParams.set("symbol",symbol);url.searchParams.set("country","US");url.searchParams.set("interval","1day");url.searchParams.set("outputsize",String(outputsize));url.searchParams.set("prepost","false");
 let res:Response;try{res=await transport(url,{headers:{Authorization:"apikey "+key,accept:"application/json"},signal:AbortSignal.timeout(12000),redirect:"error"});}catch{throw Error("History transport unavailable");}
 if(!res.ok)throw Error("History provider unavailable");
 const reader=res.body?.getReader();if(!reader)throw Error("Missing body");
 let size=0,body="";const decoder=new TextDecoder();
 try{while(true){const c=await reader.read();if(c.done)break;size+=c.value.byteLength;if(size>2000000)throw Error("History body exceeds limit");body+=decoder.decode(c.value,{stream:true});}body+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 let payload:unknown;try{payload=JSON.parse(body);}catch{throw Error("Invalid history response");}
 const now=clock(),record={provider:"Twelve Data",retrievedAt:now.toISOString(),payload};parseTwelveHistory(symbol,record,now);return record;
}
