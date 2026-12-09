import {QUOTE_SYMBOLS,type CurrentQuote,type QuoteSymbol} from "./twelve-data-quote.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
import {expectedCompletedUsWeekdaySessionDay} from "../core/bluebelly-daily-report-session.ts";
import {boundedText,officialFailure} from "./official-sources.ts";
const minute=60000;
const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const local=(x:Date)=>{const p=Object.fromEntries(fmt.formatToParts(x).map(v=>[v.type,v.value]));return {day:p.year+"-"+p.month+"-"+p.day,minute:Number(p.hour)*60+Number(p.minute)};};
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
type Trade={price:number;observedAt:string;retrievedAt:string};
export function alpacaTrade(symbol:QuoteSymbol,record:unknown,now:Date):CurrentQuote|null{
 const r=obj(record),at=Date.parse(r.observedAt),captured=Date.parse(r.retrievedAt);
 if(!(QUOTE_SYMBOLS as readonly string[]).includes(symbol)||!Number.isFinite(+now)||typeof r.price!=="number"||!Number.isFinite(r.price)||r.price<=0||!Number.isFinite(at)||!Number.isFinite(captured)||at>captured||captured>+now)return null;
 const o=local(new Date(at)),n=local(now),close=scheduledUsEquityCloseHourET(o.day),todayClose=scheduledUsEquityCloseHourET(n.day);
 if(usEquitySessionCalendarBasis(o.day)!=="OFFICIAL_NYSE_2026_2028"||close===null||o.minute<570||o.minute>close*60)return null;
 const open=todayClose!==null&&n.minute>=570&&n.minute<todayClose*60;
 const recent=open&&o.day===n.day&&+now-at<=15*minute;
 const last=!open&&o.day===expectedCompletedUsWeekdaySessionDay(now)&&o.minute>=close*60-15;
 return {symbol,price:r.price,previousClose:null,changePct:null,observedAt:new Date(at).toISOString(),session:o.day,retrievedAt:new Date(captured).toISOString(),source:"Alpaca IEX",status:recent?"RECENT":last?"LAST_SESSION":"STALE"};
}
export function parseAlpacaSnapshots(payload:unknown,now:Date){
 const raw=obj(payload),out:Partial<Record<QuoteSymbol,Trade>>={};
 for(const symbol of QUOTE_SYMBOLS){const t=obj(obj(raw[symbol]).latestTrade);
  if(typeof t.t!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(t.t)||typeof t.p!=="number")continue;
  const r={price:t.p,observedAt:t.t,retrievedAt:now.toISOString()};
  if(alpacaTrade(symbol,r,now))out[symbol]=r;
 }
 return out;
}
// Explicitly owner-private and opt-in. No paid SIP fallback or public output.
export async function collectAlpacaQuotes(cache:any,env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date()){
 const prev=obj(cache.alpacaQuotes),now=clock();
 if(env.PARETO_ALPACA_PRIVATE_APPROVED!=="yes")return {cache:prev.enabled?{...cache,alpacaQuotes:{...prev,enabled:false}}:cache,status:"NOT_APPROVED"};
 const key=env.ALPACA_API_KEY?.trim(),secret=env.ALPACA_SECRET_KEY?.trim();
 if(!key||!secret)return {cache,status:"NO_CREDENTIAL"};
 const last=Date.parse(prev.attemptedAt),blocked=Date.parse(prev.blockedUntil);
 if(Number.isFinite(last)&&+now-last<30*minute||Number.isFinite(blocked)&&+now<blocked)return {cache,status:"COOLDOWN"};
 const next:any={...prev,enabled:true,attemptedAt:now.toISOString(),status:"FAILED"};
 try{
  const u=new URL("https://data.alpaca.markets/v2/stocks/snapshots");u.searchParams.set("symbols",QUOTE_SYMBOLS.join(","));u.searchParams.set("feed","iex");
  const body=await boundedText(u,transport,{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},300000,undefined,10000);
  const captured=clock(),rows=parseAlpacaSnapshots(JSON.parse(body),captured);
  if(!Object.keys(rows).length)throw Error("No eligible trade observations");
  const merged:Partial<Record<QuoteSymbol,Trade>>={};
  for(const symbol of QUOTE_SYMBOLS){const before=obj(prev.rows)[symbol],after=rows[symbol],old=alpacaTrade(symbol,before,captured);if(after&&(!old||Date.parse(after.observedAt)>=Date.parse(old.observedAt)))merged[symbol]=after;else if(old)merged[symbol]=before;}
  Object.assign(next,{rows:merged,status:"UPDATED",successAt:captured.toISOString(),blockedUntil:null});
 }catch(e){next.status=officialFailure(e);if(/(?:401|403|429|ACCESS_DENIED|RATE_LIMITED)/.test(next.status))next.blockedUntil=new Date(+now+86400000).toISOString();}
 const candidate={...cache,alpacaQuotes:next};
 if(Buffer.byteLength(JSON.stringify(candidate))>6900000)return {cache,status:"CACHE_CAPACITY"};
 return {cache:candidate,status:next.status};
}
export function readAlpacaQuotes(cache:any,now:Date){
 const p=obj(cache?.alpacaQuotes),rows=obj(p.rows);
 if(p.enabled!==true)return {} as Partial<Record<QuoteSymbol,CurrentQuote>>;
 return Object.fromEntries(QUOTE_SYMBOLS.flatMap(s=>{const q=alpacaTrade(s,rows[s],now);return q?[[s,q]]:[];})) as Partial<Record<QuoteSymbol,CurrentQuote>>;
}
export function preferScanQuote(native:CurrentQuote|null,alternate:CurrentQuote|undefined){
 if(!alternate)return native;
 if(!native)return alternate;
 if(native.status!=="STALE")return native;
 return alternate.status!=="STALE"||Date.parse(alternate.observedAt)>Date.parse(native.observedAt)?alternate:native;
}
