/** Portable ETF-only extraction of the Bluebelly chart reader.
 * The caller is responsible for provider authorization, rights and retention.
 * No browser/Next.js dependency, no scheduled acquisition, no silent fallback. */
import {expectedHomeEtfSession,nasdaqCompletedHistoryBounds} from "../core/bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
export const PILOT_ETFS=["SPY","RSP","QQQ","IWM","SMH","SOXX","GLD","UUP","XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY","SHY","IEF","TLT","TIP","HYG","LQD"] as const;
export type PilotEtf=typeof PILOT_ETFS[number];
// Deliberately bounded additions; NUKZ is an ETF, not an operating company.
export const EXTRA_HISTORY_SYMBOLS=["TSLA","TTWO","XYL","SMR","GRAB","NUKZ","NVDA","MSFT"] as const;
export const PRIORITY_HISTORY_SYMBOLS=["MWA","PNR","AMZN","GOOGL","CI","MAA","PANW","FTNT","CRWD","AWK","WTS","IBM","IBB","O","INVH","PLD","BUG","NET","ORCL","NBIS","META","AAPL","XBI","CVS","CEG","BWXT","VST","CCJ","GEV","MU","AVGO","AMD","CRWV","VGIT","SGOV","XOM"] as const;
// Existing grouped-close registry additions; native history remains subject to exact provider identity, quota and cache limits.
export const BULK_HISTORY_ADDITIONS=["SLV","MAGS","DIA","IEI","IGV","PWR","ADBE","AEM","ARKK","BG","BKR","CF","COIN","CRDO","CRM","CTVA","CVX","DELL","EDV","ETN","FCFS","FCX","FLEX","GDX","GLDM","INTC","JBL","LEU","LNG","MPC","MSTR","NTR","NVT","PLTR","PSX","SLB","SNDK","SPCX","STNG","SYM","TSM","VGT","VLO","VMI","VYX","WPM","ZROZ","AKAM","ALAB","APLD","DHI","DKNG","F","HPE","HUT","LEN","MOS","MRVL","PEP","QUBT","RCL","SCHW"] as const;
export const HISTORY_SYMBOLS=[...PILOT_ETFS,...EXTRA_HISTORY_SYMBOLS,...PRIORITY_HISTORY_SYMBOLS,...BULK_HISTORY_ADDITIONS] as const;
export type HistorySymbol=typeof HISTORY_SYMBOLS[number];
export type DailyBar={time:number;close:number;open?:number;high?:number;low?:number;volume?:number};
export type History={symbol:HistorySymbol;source:"yahoo-secondary"|"twelve-data";sourceUrl:string;basis:"provider_close_unverified";retrievedAt:string;expectedSession:string;asOf:string;status:"CURRENT"|"STALE"|"GAPPED"|"UNVERIFIED_CALENDAR";missingRecentSessions:string[];bars:DailyBar[]};
const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const date=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
const dayFmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const MAX_BARS=3000;
const checkSymbol=(s:string)=>{if(!(PILOT_ETFS as readonly string[]).includes(s))throw Error("ETF not allowlisted");};
export function parseEtfHistory(payload:unknown,symbol:PilotEtf,now:Date):History{
 checkSymbol(symbol);
 const expected=expectedHomeEtfSession(now);if(!expected)throw Error("Expected session unavailable");
 const chart=obj(obj(payload).chart),results=chart.result;
 if(chart.error!=null||!Array.isArray(results)||results.length!==1)throw Error("Chart unavailable");
 const row=obj(results[0]),meta=obj(row.meta),quotes=obj(row.indicators).quote;
 if(meta.symbol!==symbol||meta.currency!=="USD"||meta.instrumentType!=="ETF"||meta.exchangeTimezoneName!=="America/New_York")throw Error("ETF identity mismatch");
 const q=Array.isArray(quotes)&&quotes.length===1?obj(quotes[0]):{},stamps=row.timestamp,closes=q.close;
 if(!Array.isArray(stamps)||!Array.isArray(closes)||stamps.length!==closes.length||stamps.length>MAX_BARS)throw Error("Invalid history");
 const byDay=new Map<string,DailyBar>();
 for(let i=0;i<stamps.length;i++){
  const t=stamps[i];if(typeof t!=="number"||!Number.isSafeInteger(t)||t<=0||t>+now/1000)throw Error("Invalid timestamp");
  const p=Object.fromEntries(dayFmt.formatToParts(new Date(t*1000)).map(p=>[p.type,p.value]));
  const d=p.year+"-"+p.month+"-"+p.day;
  if(d>expected)continue;
  if(scheduledUsEquityCloseHourET(d)===null)throw Error("Unexpected session");
  if(byDay.has(d))throw Error("Duplicate session");
  const close=closes[i];if(typeof close!=="number"||!Number.isFinite(close)||close<=0)throw Error("Invalid close");
  const b:DailyBar={time:Date.parse(d+"T00:00:00Z")/1000,close};
  const read=(s:unknown)=>Array.isArray(s)&&typeof s[i]==="number"&&Number.isFinite(s[i])?s[i] as number:undefined;
  const o=read(q.open),h=read(q.high),l=read(q.low),v=read(q.volume);
  if(o!==undefined&&h!==undefined&&l!==undefined&&l>0&&l<=Math.min(o,close)&&h>=Math.max(o,close))Object.assign(b,{open:o,high:h,low:l});
  if(v!==undefined&&v>=0)b.volume=v;
  byDay.set(d,b);
 }
 const bars=[...byDay.values()].sort((a,b)=>a.time-b.time);if(!bars.length)throw Error("No completed candles");
 const asOf=date(bars.at(-1)!.time),recent:string[]=[];
 let calendar=true;
 for(let t=Date.parse(expected+"T00:00:00Z")/1000;recent.length<6;t-=86400){
  const d=date(t);if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028"){calendar=false;break;}
  if(scheduledUsEquityCloseHourET(d)!==null)recent.push(d);
 }
 const missingRecentSessions=recent.filter(d=>!byDay.has(d));
 return {symbol,source:"yahoo-secondary",sourceUrl:"https://finance.yahoo.com/quote/"+symbol+"/history/",basis:"provider_close_unverified",retrievedAt:now.toISOString(),expectedSession:expected,asOf,status:!calendar?"UNVERIFIED_CALENDAR":asOf!==expected?"STALE":missingRecentSessions.length?"GAPPED":"CURRENT",missingRecentSessions,bars};
}
/** Explicitly injected transport, single symbol and bounded response. Never
 * call this from a public page, cron or test without provider approval. */
export async function fetchEtfHistory(symbol:PilotEtf,now:Date,transport:typeof fetch,historyDays=1830):Promise<History>{
 checkSymbol(symbol);
 if(!Number.isInteger(historyDays)||historyDays<30||historyDays>3650)throw Error("History window out of bounds");
 const {through}=nasdaqCompletedHistoryBounds(now,historyDays);
 const url="https://query1.finance.yahoo.com/v8/finance/chart/"+symbol+"?period1="+(through-historyDays*86400)+"&period2="+(through+86400)+"&interval=1d";
 const r=await transport(url,{headers:{accept:"application/json"},signal:AbortSignal.timeout(8500)});
 if(!r.ok)throw Error("History HTTP "+r.status);
 const reader=r.body?.getReader();if(!reader)throw Error("Empty history body");
 const decoder=new TextDecoder();let bytes=0,body="";
 try{while(true){const chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>2000000)throw Error("History response too large");body+=decoder.decode(chunk.value,{stream:true});}body+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 return parseEtfHistory(JSON.parse(body),symbol,now);
}
