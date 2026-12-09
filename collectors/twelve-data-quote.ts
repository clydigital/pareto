import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
import {expectedCompletedUsWeekdaySessionDay} from "../core/bluebelly-daily-report-session.ts";
import {PILOT_ETFS} from "./us-etf-history.ts";
export const QUOTE_SYMBOLS=[...PILOT_ETFS,"DIA","IGV","NVDA","MSFT","AVGO","MU","ORCL","GRAB","PWR","TSLA","TTWO","SMR","XYL","NUKZ"] as const;
export type QuoteSymbol=typeof QUOTE_SYMBOLS[number];
export type CurrentQuote={symbol:QuoteSymbol;price:number;previousClose:number|null;changePct:number|null;observedAt:string;session:string;retrievedAt:string;source:"Twelve Data"|"Alpaca IEX";status:"RECENT"|"LAST_SESSION"|"STALE"};
const num=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v.trim()?Number(v):NaN;
const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const clock=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function local(t:Date){const p=Object.fromEntries(clock.formatToParts(t).map(p=>[p.type,p.value]));return {day:p.year+"-"+p.month+"-"+p.day,minute:Number(p.hour)*60+Number(p.minute)};}
const mics=new Set(["ARCX","XNYS","XNAS","XNGS","XNMS","XNCM","XASE","BATS","CBOE","IEXG"]);
export function parseTwelveQuote(symbol:QuoteSymbol,payload:unknown,retrievedAt:Date,now:Date):CurrentQuote|null{
 if(!(QUOTE_SYMBOLS as readonly string[]).includes(symbol)||!Number.isFinite(+retrievedAt)||!Number.isFinite(+now)||+retrievedAt>+now)return null;
 const q=obj(payload),price=num(q.close),prev=num(q.previous_close),ts=num(q.last_quote_at);
 if(q.status==="error"||q.symbol!==symbol||q.currency!=="USD"||!mics.has(String(q.mic_code))||typeof q.is_market_open!=="boolean"||!Number.isFinite(price)||price<=0||!Number.isSafeInteger(ts)||ts<=0||ts*1000>+retrievedAt)return null;
 const observedAt=new Date(ts*1000),o=local(observedAt),n=local(now);
 const close=scheduledUsEquityCloseHourET(o.day),todayClose=scheduledUsEquityCloseHourET(n.day);
 if(q.datetime!==o.day||usEquitySessionCalendarBasis(o.day)!=="OFFICIAL_NYSE_2026_2028"||close===null||o.minute<570||o.minute>close*60)return null;
 const open=todayClose!==null&&n.minute>=570&&n.minute<todayClose*60;
 const expected=expectedCompletedUsWeekdaySessionDay(now);
 const recent=open&&q.is_market_open&&o.day===n.day&&+now-+observedAt<=15*60000;
 const last=!open&&o.day===expected&&o.minute>=close*60-15;
 const status=recent?"RECENT":last?"LAST_SESSION":"STALE";
 const prior=Number.isFinite(prev)&&prev>0?prev:null;
 return {symbol,price,previousClose:prior,changePct:status!=="STALE"&&prior!==null?(price/prior-1)*100:null,observedAt:observedAt.toISOString(),session:o.day,retrievedAt:retrievedAt.toISOString(),source:"Twelve Data",status};
}
export async function fetchTwelveQuote(symbol:QuoteSymbol,key:string,transport:typeof fetch,now=()=>new Date()){
 if(!(QUOTE_SYMBOLS as readonly string[]).includes(symbol)||!key.trim())throw Error("Quote request unavailable");
 const url=new URL("https://api.twelvedata.com/quote");url.searchParams.set("symbol",symbol);url.searchParams.set("country","US");url.searchParams.set("interval","1day");url.searchParams.set("prepost","false");
 const res=await transport(url,{headers:{Authorization:"apikey "+key,accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw Error("Quote provider HTTP "+res.status);
 const reader=res.body?.getReader();if(!reader)throw Error("Empty provider response");
 let bytes=0,s="";const decoder=new TextDecoder();
 try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.byteLength;if(bytes>100000)throw Error("Quote response too large");s+=decoder.decode(x.value,{stream:true});}s+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 const payload=JSON.parse(s),retrievedAt=now();
 if(!parseTwelveQuote(symbol,payload,retrievedAt,retrievedAt))throw Error("Quote payload invalid");
 return {payload,retrievedAt:retrievedAt.toISOString()};
}
