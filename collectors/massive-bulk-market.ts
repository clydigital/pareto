import {priceStructure} from "../core/price-structure.ts";
import {QUOTE_SYMBOLS} from "./twelve-data-quote.ts";
import {SHARED_US_SYMBOLS} from "../web/shared-market.js";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
import {boundedText,cacheEntry,OfficialSourceError} from "./official-sources.ts";

const SOURCE="Massive grouped daily · unadjusted price";
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
// Frozen exact US listing identities from the public PowerStack research
// registry at source blob 52f610dca365b6e9f3fc0410d99305e959516ecf; no private holdings or account records.
// Other markets, crypto, unresolved warrants and aliases stay out of this lane.
export const PUBLIC_RESEARCH_US=["AAPL","ADBE","AEM","AMD","AMZN","ARKK","AVGO","BG","BKR","BWXT","CCJ","CEG","CF","CI","COIN","CRDO","CRM","CRWD","CRWV","CTVA","CVS","CVX","DELL","DIA","EDV","ETN","FCFS","FCX","FLEX","GDX","GEV","GLD","GLDM","GOOGL","GRAB","HYG","IEF","IGV","INTC","IWM","JBL","LEU","LNG","LQD","META","MPC","MSFT","MSTR","MU","NTR","NVDA","NVT","PLTR","PSX","PWR","QQQ","RSP","SGOV","SLB","SMH","SMR","SNDK","SOXX","SPCX","SPY","STNG","SYM","TLT","TSLA","TSM","TTWO","VGIT","VGT","VLO","VMI","VST","VYX","WPM","XBI","XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY","XOM","ZROZ","AKAM","ALAB","APLD","DHI","DKNG","F","HPE","HUT","LEN","MOS","MRVL","PEP","QUBT","RCL","SCHW"] as const;
export const BULK_SYMBOLS=[...new Set<string>([...QUOTE_SYMBOLS,...SHARED_US_SYMBOLS,...PUBLIC_RESEARCH_US,"IEI","SLV","MAGS"])];
// Price-only movers share the grouped response without expanding the native history queue.
export const SIZE_PAIRS=[["IWM","SPY"],["MDY","SPY"],["IJR","IWM"],["IWO","IWN"],["IWC","IWM"],["KRE","SPY"]] as const;
export const STYLE_PAIRS=[["IWD","IWF"],["IWN","IWO"],["QUAL","SPY"],["USMV","SPY"],["MTUM","SPY"],["RSP","SPY"],["MAGS","RSP"]] as const;
// Both panels share the grouped response. Optional symbols never drive missing-day retries.
const rotationOnly=new Set<string>([...SIZE_PAIRS,...STYLE_PAIRS].flat().filter(s=>!BULK_SYMBOLS.includes(s)));
const symbols=new Set<string>([...BULK_SYMBOLS,"USO",...rotationOnly]);
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const dayFmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const localDay=(t:number)=>{const p=Object.fromEntries(dayFmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
// Massive Stocks Basic EOD release is 20:15 America/New_York, not
// the regular exchange close. Conservative across paid/free entitlements;
// no request or cooldown reservation for a not-yet-released session.
// https://massive.com/knowledge-base/article/on-the-free-basic-plan-when-can-i-pull-the-previous-trading-days-data
const releaseClock=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function groupedReleaseDue(session:string,now:Date){
 const today=localDay(+now);
 if(session<today)return true;
 if(session!==today)return false;
 const p=Object.fromEntries(releaseClock.formatToParts(now).map(x=>[x.type,x.value]));
 return Number(p.hour)*60+Number(p.minute)>=20*60+15;
}
type BulkResult={cache:unknown;status:string;session?:string;reason?:string};
function safeBulkFailure(e:unknown){
 if(e instanceof OfficialSourceError){
  if(/^HTTP_[1-5][0-9]{2}$/.test(e.code))return e.code;
  if(["MISSING_BODY","RESPONSE_TOO_LARGE","TIMEOUT","NETWORK_OR_REDIRECT"].includes(e.code))return e.code;
 }
 return "REQUEST_FAILED";
}
export function bulkSessions(now:Date,depth=6){
 const end=expectedHomeEtfSession(now),days:string[]=[];
 if(!end)return days;
 for(let t=Date.parse(end+"T00:00:00Z");days.length<depth;t-=86400000){
  const d=new Date(t).toISOString().slice(0,10);
  if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028")return [];
  if(scheduledUsEquityCloseHourET(d)!==null)days.push(d);
 }
 return days;
}
// Retain already-acquired broad closes for a rolling quarter. No historical
// backfill requests or change to the six-session acquisition/15-session bridge.
export const BULK_RETAIN_SESSIONS=65;
export function retainedBulkSessions(now:Date){
 const end=expectedHomeEtfSession(now),days:string[]=[];
 if(!end)return days;
 for(let t=Date.parse(end+"T00:00:00Z");days.length<BULK_RETAIN_SESSIONS;t-=86400000){
  const d=new Date(t).toISOString().slice(0,10);
  if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028")break;
  if(scheduledUsEquityCloseHourET(d)!==null)days.push(d);
 }
 return days;
}
// Compact source-specific OHLCV; acquisition clock is per candle, not the
// newest partial response. Never mix native adjusted history into this lane.
type Candle=[number,number,number,number,number|null,string];
type Day={session:string;retrievedAt:string;closes:Record<string,number>;ohlc?:Record<string,Candle>};
function validCandle(x:unknown,close:number,session:string,now:Date):x is Candle{
 if(!Array.isArray(x)||x.length!==6)return false;
 const [o,h,l,c,v,at]=x,t=typeof at==="string"?Date.parse(at):NaN;
 return positive(o)&&positive(h)&&positive(l)&&positive(c)&&c===close&&l<=Math.min(o,c)&&h>=Math.max(o,c)&&(v===null||typeof v==="number"&&Number.isFinite(v)&&v>=0)&&Number.isFinite(t)&&t<=+now&&localDay(t)>=session;
}
function mergeDay(old:Day|undefined,next:Day,now:Date,admitNew=true):Day{
 const newer=!old||Date.parse(next.retrievedAt)>=Date.parse(old.retrievedAt);
 const closes=newer?{...old?.closes,...next.closes}:{...next.closes,...old?.closes};
 const ohlc:Record<string,Candle>={};
 for(const [s,close] of Object.entries(closes)){
  const candidates=[old?.ohlc?.[s],admitNew?next.ohlc?.[s]:undefined].filter((x):x is Candle=>validCandle(x,close,next.session,now));
  candidates.sort((a,b)=>Date.parse(b[5])-Date.parse(a[5]));
  if(candidates[0])ohlc[s]=candidates[0];
 }
 return {session:next.session,retrievedAt:newer?next.retrievedAt:old!.retrievedAt,closes,...(Object.keys(ohlc).length?{ohlc}:{})};
}
export function parseGroupedDay(raw:unknown,session:string,now:Date):Day{
 const p=obj(raw);
 if(!bulkSessions(now).includes(session)||p.adjusted!==false||!["OK","DELAYED"].includes(p.status)||!Array.isArray(p.results)||p.results.length>50000)throw Error("Invalid grouped daily response");
 const closes:Record<string,number>={},ohlc:Record<string,Candle>={},seen=new Set<string>();
 for(const x of p.results){
  const r=obj(x),s=r.T;
  if(typeof s!=="string"||!symbols.has(s))continue;
  if(seen.has(s)||!positive(r.c)||!Number.isSafeInteger(r.t)||r.t>+now||localDay(r.t)!==session)throw Error("Invalid tracked grouped observation");
  seen.add(s);closes[s]=r.c;
  if(rotationOnly.has(s))continue; // No optional OHLCV or technical history for these ETFs.
  const candle=[r.o,r.h,r.l,r.c,typeof r.v==="number"&&Number.isFinite(r.v)&&r.v>=0?r.v:null,now.toISOString()];
  if(validCandle(candle,r.c,session,now))ohlc[s]=candle;
 }
 if(!Object.keys(closes).length)throw Error("No tracked observations");
 return {session,retrievedAt:now.toISOString(),closes,...(Object.keys(ohlc).length?{ohlc}:{})};
}
function readDays(cache:unknown,now:Date){
 const p=obj(obj(obj(obj(cache).entries)["bulk-market"]).value),days:Record<string,Day>={},attempts:Record<string,string>={};
 for(const s of retainedBulkSessions(now)){
  const d=obj(obj(p.days)[s]),c=obj(d.closes),t=Date.parse(d.retrievedAt);
  if(d.session===s&&Number.isFinite(t)&&t<=+now&&localDay(t)>=s){
   const closes=Object.fromEntries(Object.entries(c).filter(([k,v])=>symbols.has(k)&&positive(v))) as Record<string,number>;
   const ohlc=Object.fromEntries(Object.entries(obj(d.ohlc)).filter(([k,v])=>positive(closes[k])&&validCandle(v,closes[k],s,now))) as Record<string,Candle>;
   if(Object.keys(closes).length)days[s]={session:s,retrievedAt:d.retrievedAt,closes,...(Object.keys(ohlc).length?{ohlc}:{})};
  }
  const a=obj(p.attempts)[s];if(typeof a==="string"&&Number.isFinite(Date.parse(a))&&Date.parse(a)<=+now)attempts[s]=a;
 }
 return {days,attempts};
}
// Dates are the official session grid, newest first. Stop at the first missing
// leg rather than silently shortening a horizon or carrying forward a close.
function rotation(pairs:readonly (readonly [string,string])[],dates:string[],days:Record<string,Day>){
 const rows=pairs.map(([left,right])=>{
  const ratios:number[]=[];
  for(const date of dates){
   const prices=days[date]?.closes,a=prices?.[left],b=prices?.[right];
   if(!positive(a)||!positive(b)||!positive(a/b))break;
   ratios.push(a/b);
  }
  const ratio=ratios[0]??null,matched=ratios.length;
  const change=(n:number)=>matched>n?100*(ratios[0]/ratios[n]-1):null;
  const ema=(n:number)=>{
   if(matched<n)return null;
   // Pareto's first-close seed, applied chronologically to the contiguous cache.
   let value=ratios[matched-1];
   for(let i=matched-2;i>=0;i--)value+=2/(n+1)*(ratios[i]-value);
   return value;
  };
  return {pair:left+"/"+right,matched,ratio,returns:{1:change(1),3:change(3),5:change(5)},ema:{20:ema(20),50:ema(50)}};
 });
 return {session:dates[0]??null,rows};
}
// A private close-only archive, independent of the main 65-session OHLC cache.
const sizeSymbols=new Set<string>(SIZE_PAIRS.flat());
function sizeWindow(cache:unknown,retained:string[],days:Record<string,Day>,now:Date){
 const saved=obj(obj(cache).sizeBackfill);
 const at=Date.parse(saved.retrievedAt);
 if(saved.provider!=="Massive"||saved.adjusted!==false||!Number.isFinite(at)||at>+now||!retained.length)
  return {dates:retained,days};
 const dates:string[]=[],closes:Record<string,Record<string,number>>={};
 const merged:Record<string,Day>={...days};
 for(let t=Date.parse(retained[0]+"T00:00:00Z");dates.length<250;t-=86400000){
  const date=new Date(t).toISOString().slice(0,10);
  // Only the three year-end 2025 sessions preceding the verified 2026 calendar.
  if(usEquitySessionCalendarBasis(date)!=="OFFICIAL_NYSE_2026_2028"&&
     !["2025-12-29","2025-12-30","2025-12-31"].includes(date))break;
  if(scheduledUsEquityCloseHourET(date)===null)continue;
  dates.push(date);
  const prior=obj(obj(saved.closes)[date]),fresh=days[date];
  const prices:Record<string,number>={};
  for(const s of sizeSymbols){
   const value=fresh?.closes[s]??prior[s];
   if(positive(value))prices[s]=value;
  }
  if(Object.keys(prices).length){
   closes[date]=prices;
   merged[date]={session:date,retrievedAt:fresh?.retrievedAt??saved.retrievedAt,closes:{...prices,...fresh?.closes}};
  }
 }
 return {dates,days:merged,archive:{...saved,closes}};
}
function retainSize(cache:Record<string,any>,days:Record<string,Day>,now:Date){
 const {archive}=sizeWindow(cache,retainedBulkSessions(now),days,now);
 if(archive)cache.sizeBackfill=archive;
}
export function readBulkMarket(cache:unknown,now:Date){
 const sessions=bulkSessions(now),{days}=readDays(cache,now),session=sessions[0]??null,bridgeSessions=bulkSessions(now,15);
 const retainedSessions=retainedBulkSessions(now);
 const size=sizeWindow(cache,retainedSessions,days,now);
 const rows=[...symbols].map(symbol=>{
  const tape=sizeSymbols.has(symbol)?size.days:days;
  const close=session?tape[session]?.closes[symbol]??null:null;
  const returns=Object.fromEntries([1,3,5].map(n=>{
   // Require every intermediate session; no calendar-day or cross-source substitution.
   const valid=sessions.length===6&&sessions.slice(0,n+1).every(d=>positive(tape[d]?.closes[symbol]));
   return [n,valid?(close!/tape[sessions[n]].closes[symbol]-1)*100:null];
  }));
  const closeHistory=returns[3]===null?[]:sessions.slice(0,4).reverse().map(date=>({date,close:tape[date].closes[symbol]}));
  const bridgeCloses=bridgeSessions.filter(d=>positive(tape[d]?.closes[symbol])).reverse().map(date=>({date,close:tape[date].closes[symbol]}));
  const longReturns=Object.fromEntries([21,63].map(n=>{
   const valid=retainedSessions.length>n&&retainedSessions.slice(0,n+1).every(d=>positive(tape[d]?.closes[symbol]));
   return [n,valid?(close!/tape[retainedSessions[n]].closes[symbol]-1)*100:null];
  }));
  const candles=retainedSessions.filter(d=>positive(days[d]?.closes[symbol])).reverse().map(date=>{
   const v=days[date].ohlc?.[symbol],c=days[date].closes[symbol];
   return {time:Date.parse(date+"T00:00:00Z")/1000,close:c,...(v?{open:v[0],high:v[1],low:v[2],...(v[4]===null?{}:{volume:v[4]})}:{})};
  });
  const ohlcSessions=candles.filter(b=>positive(b.open)).length;
  const groupedStructure=session&&close!==null&&ohlcSessions?priceStructure({source:"massive-grouped-unadjusted",sourceUrl:"https://massive.com/docs/rest/stocks/aggregates/daily-market-summary",status:"CURRENT",asOf:session,retrievedAt:days[session].retrievedAt,bars:candles},now):null;
  return {symbol,session,close,closeHistory,bridgeCloses,returns,longReturns,ohlcSessions,groupedStructure,status:close===null?"UNAVAILABLE":"COMPLETED_CLOSE",source:SOURCE,...(sizeSymbols.has(symbol)&&size.dates.length>retainedSessions.length?{historySource:"Massive daily bars · unadjusted price",...(session&&!days[session]?.closes[symbol]?{source:"Massive daily bars · unadjusted price"}:{})}:{})};
 });
 const sectors=rows.filter(r=>r.symbol.startsWith("XL"));
 return {sizeRotation:rotation(SIZE_PAIRS,size.dates,size.days),styleRotation:rotation(STYLE_PAIRS,retainedSessions,days),source:SOURCE,sourceUrl:"https://massive.com/docs/rest/stocks/aggregates/daily-market-summary",session,sessions,bridgeSessions,retainedSessions:retainedSessions.filter(s=>!!days[s]).length,retentionLimit:BULK_RETAIN_SESSIONS,ohlcLatest:session?Object.keys(days[session]?.ohlc??{}).length:0,coveredSessions:sessions.filter(s=>days[s]).length,rows,sectorCells:sectors.reduce((n,r)=>n+Object.values(r.returns).filter(Number.isFinite).length,0),limitation:"Unadjusted closes, not total return; splits and distributions can distort moves. Separate from EMA history and intraday quotes."};
}
export async function collectBulkMarket(cache:unknown,env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date()):Promise<BulkResult>{
 const c=obj(cache),key=env.MASSIVE_API_KEY?.trim();
 if(env.PARETO_MARKET_APPROVED!=="yes"||env.PARETO_BULK_MARKET!=="yes")return {cache,status:"NOT_APPROVED"};
 if(!key)return {cache,status:"NO_CREDENTIAL"};
 const now=clock(),p=readDays(c,now),sessions=bulkSessions(now);
 // Price-only movers must never trigger a repair request on their own.
 const missing=sessions.filter(s=>!p.days[s]||BULK_SYMBOLS.some(symbol=>!p.days[s].closes[symbol]));
 const released=missing.filter(s=>groupedReleaseDue(s,now));
 const due=released.filter(s=>!p.attempts[s]||+now-Date.parse(p.attempts[s])>=6*3600000).sort((a,b)=>{
  // Latest released session with no observations takes precedence over
  // repairing older gaps; the existing per-session cooldown still applies.
  const priority=(s:string)=>s===sessions[0]&&!p.days[s]?0:1;
  return priority(a)-priority(b)||Number(!!p.days[a])-Number(!!p.days[b])||(Date.parse(p.attempts[a]??"")||0)-(Date.parse(p.attempts[b]??"")||0)||b.localeCompare(a);
 });
 const session=due[0];
 if(!session){
  const waiting=missing.find(s=>!groupedReleaseDue(s,now));
  return {cache,status:"NOT_DUE",...(waiting?{session:waiting,reason:"WAITING_PROVIDER_EOD"}:{reason:released.length?"SESSION_COOLDOWN":"NO_MISSING_RELEASED_SESSION"})};
 }
 p.attempts[session]=now.toISOString();let status="UNAVAILABLE",reason:string|undefined;
 try{
  const url=new URL("https://api.massive.com/v2/aggs/grouped/locale/us/market/stocks/"+session);
  url.searchParams.set("adjusted","false");url.searchParams.set("include_otc","false");
  const raw=await boundedText(url,transport,{Authorization:"Bearer "+key,accept:"application/json"},8000000);
  let decoded:unknown;
  try{decoded=JSON.parse(raw);}catch{reason="INVALID_JSON";}
  if(!reason){
   try{
    const next=parseGroupedDay(decoded,session,clock());
    // Do not delete retained valid symbols on a partial response or merge providers.
    const old=p.days[session];p.days[session]=mergeDay(old,next,clock());
    // Price/official storage comes first; omit only newly received optional
    // candles when headroom is insufficient, not already retained data.
    const candidate={...c,entries:{...c.entries,"bulk-market":cacheEntry(p,clock(),c.entries["bulk-market"])}};
    if(Buffer.byteLength(JSON.stringify(candidate))>6700000)p.days[session]=mergeDay(old,next,clock(),false);
    status="ACQUIRED";
   }catch{reason="INVALID_GROUPED_RESPONSE";}
  }
 }catch(e){reason=safeBulkFailure(e);}
 const entries=obj(c.entries),next={...c,entries:{...entries,"bulk-market":cacheEntry(p,clock(),entries["bulk-market"])}};
 if(status==="ACQUIRED")retainSize(next,p.days,now);
 if(Buffer.byteLength(JSON.stringify(next))>7000000)return {cache,status:"SIZE_LIMIT_RETAINED"};
 return {cache:next,status,session,...(reason?{reason}:{})};
}

/** One-time owner-authorized connector bootstrap. Retain only the existing
 * allowlisted symbols, not the full grouped response. Use the same parser as
 * the scheduled collector; envelope is a compact connector projection. */
export function importBulkMarketSeed(cache:unknown,raw:unknown,now:Date){
 const c=obj(cache),s=obj(raw),retrieved=new Date(s.retrievedAt),results:{id:string;status:string}[]=[];
 if(c.version!==1||s.kind!=="MASSIVE_GROUPED_CONNECTOR"||s.adjusted!==false||typeof s.id!=="string"||!/^connector-[A-Za-z0-9-]{1,80}$/.test(s.id)||!Number.isFinite(+retrieved)||+retrieved>+now||!Array.isArray(s.days)||![1,6].includes(s.days.length))throw Error("Invalid bulk seed");
 const expected=bulkSessions(retrieved),active=bulkSessions(now),seen=new Set<string>(),p=readDays(c,now);
 // A bounded one-day repair uses actual newly retrieved latest-session data;
 // never request five already retained sessions just to satisfy bootstrap shape.
 if(s.days.length===1&&(obj(s.days[0]).session!==expected[0]||expected[0]!==active[0]||!groupedReleaseDue(expected[0],retrieved)))throw Error("Invalid latest-session repair");
 for(const x of s.days){
  const d=obj(x),session=d.session;
  if(typeof session!=="string"||!expected.includes(session)||seen.has(session)||!Array.isArray(d.results)||d.results.length>symbols.size||d.results.some((r:unknown)=>!symbols.has(obj(r).T)))throw Error("Invalid bulk seed day");
  seen.add(session);
  const parsed=parseGroupedDay({status:"OK",adjusted:false,results:d.results},session,retrieved);
  if(!active.includes(session)){results.push({id:session,status:"EXPIRED"});continue;}
  const old=p.days[session];
  p.days[session]=mergeDay(old,parsed,now);
  const candidate={...c,entries:{...c.entries,"bulk-market":cacheEntry(p,now,c.entries["bulk-market"])}};
  if(Buffer.byteLength(JSON.stringify(candidate))>6700000)p.days[session]=mergeDay(old,parsed,now,false);
  results.push({id:session,status:"ACQUIRED"});
  // Preserve actual acquisition time and prevent immediate duplicate requests.
  if(s.days.length===1&&Date.parse(p.attempts[session]??"")<+retrieved||s.days.length===1&&!p.attempts[session])p.attempts[session]=retrieved.toISOString();
 }
 const entries=obj(c.entries),next={...c,connectorSeedId:s.id,entries:{...entries,"bulk-market":cacheEntry(p,now,entries["bulk-market"])},bulkReceipt:{status:results.some(r=>r.status==="ACQUIRED")?"CONNECTOR_SEED":"EXPIRED_SEED",asOf:retrieved.toISOString()}};
 retainSize(next,p.days,now);
 if(Buffer.byteLength(JSON.stringify(next))>7000000)throw Error("Bulk seed exceeds cache bound");
 return {payload:next,results};
}
