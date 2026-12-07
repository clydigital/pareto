import {historyRequestDepth,reconcileIncrementalHistory,INCREMENTAL_DEPTH} from "../collectors/incremental-history.ts";
import {fetchFourHour,readFourHour,packFourHour} from "../collectors/four-hour.ts";
import {fetchTwelveHistory,parseTwelveHistory,packTwelveHistory} from "../collectors/twelve-data-history.ts";
import {fetchCompassQuote,parseCompassQuote,type CompassId} from "../collectors/compass-quotes.ts";
import {fetchTwelveQuote,parseTwelveQuote,type QuoteSymbol} from "../collectors/twelve-data-quote.ts";
import {twelveKey} from "../runtime/credentials.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {EXTRA_HISTORY_SYMBOLS,PRIORITY_HISTORY_SYMBOLS,PILOT_ETFS,type HistorySymbol} from "../collectors/us-etf-history.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
import {readBulkMarket} from "../collectors/massive-bulk-market.ts";
// Keep the existing priority order, but admit every registered ETF into the hosted cache.
const priority=["SPY","QQQ","SMH","RSP","IWM","GLD","HYG","LQD","XLK","XLP","XLY","XLF","UUP","TLT","IEF","XLE","XLRE",...EXTRA_HISTORY_SYMBOLS] as const;
export const HISTORY:readonly HistorySymbol[]=[...new Set<HistorySymbol>([...priority,...PILOT_ETFS,...PRIORITY_HISTORY_SYMBOLS])];
// One full-depth request per selected symbol, compressed losslessly before storage.
// 1000 bars meet conservative daily EMA warm-up; weekly/monthly require more.
export const COMPACT_HISTORY_BARS=1005;
export const DEEP_HISTORY_BARS=2505;
const deep=new Set(["SPY","QQQ","SMH","RSP","IWM","GLD"]);
export const FOUR_H_CORE=["SPY","QQQ","SMH","XAU/USD","USD/JPY","EUR/USD"] as const;
export const historyDepth=(symbol:string)=>deep.has(symbol)?DEEP_HISTORY_BARS:COMPACT_HISTORY_BARS;
export const COMPASS=["XAUUSD","USDJPY","EURUSD","SEMIS"] as const;
export const QUOTES=["TSLA","TTWO","XYL","SMR","NUKZ","GRAB"] as const;
const KEYS=[...HISTORY.map(s=>"history|"+s),...COMPASS.map(s=>"compass|"+s),...QUOTES.map(s=>"quote|"+s),...FOUR_H_CORE.map(s=>"four-hour|"+s)];
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
export function marketInput(cache:unknown){
 const raw=obj(obj(obj(cache).entries)["market-pilot"]).value,p=obj(raw);
 const select=(v:unknown,keys:readonly string[])=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj(v),k)).map(k=>[k,obj(v)[k]]));
 return {history:select(p.history,HISTORY),compass:select(p.compass,[...COMPASS,"SPX","NDX"]),quotes:select(p.quotes,[...QUOTES,"SMH"]),fourHour:select(p.fourHour,FOUR_H_CORE),lastTried:select(p.lastTried,KEYS)};
}
type Lane="history"|"compass"|"quote"|"four-hour";
type Job={lane:Lane;symbol:string;key:string};
export function planHostedMarket(cache:unknown,now:Date){
 const p=marketInput(cache),jobs:Job[]=[];
 const bulk=readBulkMarket(cache,now),bulkCovered=new Set(bulk.rows.filter(r=>r.close!==null&&r.returns[1]!==null).map(r=>r.symbol));
 const bulkReady=bulkCovered.size>=25;
 const add=(lane:Lane,symbol:string,due:boolean)=>{const key=lane+"|"+symbol,attempt=Date.parse(String(p.lastTried[key]??""));if(due&&(!Number.isFinite(attempt)||+now-attempt>=30*60000))jobs.push({lane,symbol,key});};
 for(const s of HISTORY){let current=false;try{const h=parseTwelveHistory(s,p.history[s],now);const raw=obj(p.history[s]),recentAttempt=Date.parse(String(raw.retrievedAt??""));current=h.status==="CURRENT"&&h.asOf===expectedHomeEtfSession(now)&&(h.bars.length>=historyDepth(s)-5||Number(raw.depthRequested)>=historyDepth(s)||Number.isFinite(recentAttempt)&&+now-recentAttempt<7*86400000);}catch{}add("history",s,!current);}
 // During the known weekend gap, retain dated FX/metal observations. Do
 // not assert that a venue is open at Sunday 22:00 UTC: provider state still
 // decides freshness, and the existing cooldown applies on failures.
 const weekendFx=now.getUTCDay()===6||now.getUTCDay()===0&&now.getUTCHours()<22;
 for(const s of COMPASS){if(s!=="SEMIS"&&weekendFx)continue;const q=parseCompassQuote(s,p.compass[s],now);add("compass",s,!["RECENT","LAST_SESSION"].includes(q.status));}
 for(const s of QUOTES){const raw=obj(p.quotes[s]),q=parseTwelveQuote(s,raw.payload,new Date(String(raw.retrievedAt??"")),now);add("quote",s,!bulkCovered.has(s)&&(!q||!["RECENT","LAST_SESSION"].includes(q.status)));}
 // Macro 4H freshness deliberately uses elapsed-window rules; skip the
 // weekend to avoid spending a slot retrying a known closure. Equity 4H
 // keeps the existing exchange-calendar completed-window validation.
 const weekend=[0,6].includes(now.getUTCDay());
 for(const s of FOUR_H_CORE){
  if(s.includes("/")&&weekend)continue;
  const r=readFourHour(s,p.fourHour[s],now),attempt=Date.parse(String(p.lastTried["four-hour|"+s]??""));
  add("four-hour",s,(r.status!=="INDICATIVE"||r.sampleCount<1000)&&(!Number.isFinite(attempt)||+now-attempt>=6*3600000));
 }
 const last=(j:Job)=>{const t=Date.parse(String(p.lastTried[j.key]??""));return Number.isFinite(t)?t:-Infinity;};
 const order=(a:Job,b:Job)=>{const x=last(a),y=last(b);return x===y?KEYS.indexOf(a.key)-KEYS.indexOf(b.key):x<y?-1:1;};
 const h=jobs.filter(j=>j.lane==="history").sort(order),q=jobs.filter(j=>j.lane==="compass"||j.lane==="quote").sort(order),four=jobs.filter(j=>j.lane==="four-hour").sort(order);
 // Preserve a small core relationship set before expanding the universe.
 // A failed/lagging core symbol receives at most one priority retry per 12h;
 // the existing least-recent-attempted queue fills the other slots.
 const core=new Set(["SPY","QQQ","SMH","RSP","IWM","GLD","HYG","LQD","XLK","XLP","XLY","XLF","UUP"]);
 const protectedJobs=h.filter(j=>core.has(j.symbol)&&(!Number.isFinite(last(j))||+now-last(j)>=12*3600000)).sort(order).slice(0,2);
 const expansion=new Set<string>(PRIORITY_HISTORY_SYMBOLS);
 const rest=h.filter(j=>!protectedJobs.includes(j)&&!expansion.has(j.symbol));
 // Preserve a priority slot, then allow one more due expansion history only from unused history capacity.
 const expansionDue=h.filter(j=>expansion.has(j.symbol));
 // Bootstrap absent histories before refreshing existing expansion histories; once seeded, rotate by last attempt.
 const extra=expansionDue.find(j=>!p.history[j.symbol])??expansionDue[0];
 const coreEstablished=Object.keys(p.history).filter(s=>!expansion.has(s)).length>=25;
 if(extra&&coreEstablished)rest.unshift(extra);
 // One missing frozen-study equity can use an existing history slot once the
 // broad history cache is populated. No extra requests or priority retry loop.
 if(Object.keys(p.history).length>=25){const i=rest.findIndex(j=>["NVDA","MSFT"].includes(j.symbol)&&!p.history[j.symbol]&&(!Number.isFinite(last(j))||+now-last(j)>=12*3600000));if(i>0&&(!extra||rest[0]!==extra||last(rest[i])<=last(extra)))rest.unshift(...rest.splice(i,1));}
 // Complete grouped closes reduce the need to prioritize repeat daily
 // downloads. Reserve up to two due Compass jobs and one 4H job, while
 // retaining at least three history slots when available. Unused capacity
 // returns to the existing queue; no increased provider budget.
 const f=four.shift();
 const compass=q.filter(j=>j.lane==="compass").slice(0,2);
 const other=bulkReady?(compass.length?[...compass,...(f?[f]:[])]:(f?[f]:q.slice(0,1))):[...q.slice(0,3-(f?1:0)),...(f?[f]:[])];
 const reserve=6-other.length;
 // Second expansion slot only if at least four history slots exist, leaving room for two core histories.
 if(coreEstablished&&extra&&reserve>=4){const extra2=expansionDue.find(j=>j!==extra&&!p.history[j.symbol])??expansionDue.find(j=>j!==extra);if(extra2)rest.splice(Math.min(2,rest.length),0,extra2);}
 const chosen=[...protectedJobs,...rest.splice(0,reserve-protectedJobs.length),...other];
 for(const j of other){const i=q.indexOf(j);if(i>=0)q.splice(i,1);}
 if(f&&!other.includes(f))four.unshift(f);
 // Exactly one maximum 4H request per approved run, even if other lanes
 // have no due work. No expanded quota or repeated same-run retry.
 return [...chosen,...[...rest,...q,...(f&&!other.includes(f)?[f]:[])].sort(order)].slice(0,6);
}
export async function collectHostedMarket(cache:unknown,env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date()){
 if(env.PARETO_MARKET_APPROVED!=="yes")return {cache,receipt:{status:"NOT_APPROVED",attempts:0,results:[]}};
 const c=obj(cache);if(c.version!==1||!c.entries||typeof c.entries!=="object")throw Error("Invalid official cache");
 const p=marketInput(c),key=twelveKey(env),results:{id:string;status:string}[]=[];let attempts=0,blocked=false;
 // Same fenced six-hour DB lease as official refresh. At most six Twelve Data
 // calls in one run, no retries or background scheduling. Separate provider quota.
 const bounded:typeof fetch=async(url,init)=>{
 const r=await transport(url,init);
 if(r.status===429||r.status===403||r.status===401)blocked=true;
 if(r.ok){try{const v=await r.clone().json();if(v?.status==="error"&&[401,403,429].includes(Number(v.code)))blocked=true;}catch{}}
 return r;
 };
 // Convert retained valid histories losslessly at the next authorized collection.
 // Invalid old observations remain untouched, never fabricated.
 for(const s of HISTORY){if(p.history[s]){try{p.history[s]=packTwelveHistory(s,p.history[s],clock());}catch{}}}
 const plan=planHostedMarket(c,clock());
 for(const {lane,symbol:s,key:jobKey} of plan){
 if(blocked){results.push({id:s,status:"DEFERRED_QUOTA"});continue;}
 if(!key){results.push({id:s,status:"NO_CREDENTIAL"});continue;}
 const now=clock();
 p.lastTried[jobKey]=now.toISOString();attempts++;
 try{
 if(lane==="history"){
 const sym=s as HistorySymbol;
 let prior;try{prior=parseTwelveHistory(sym,p.history[s],clock());}catch{}
 const priorRaw=p.history[s],size=historyRequestDepth(sym,priorRaw,historyDepth(sym),now);
 const next=await fetchTwelveHistory(sym,key,bounded,size,clock,size===INCREMENTAL_DEPTH?obj(obj(priorRaw).payload).meta?.mic_code:undefined);
 if(size===INCREMENTAL_DEPTH){
 const merged=reconcileIncrementalHistory(sym,priorRaw,next,clock());
 if(merged.status!=="ACQUIRED"){p.history[s]=merged.record;results.push({id:s,status:merged.status});continue;}
 p.history[s]=merged.record;
 const candidate={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(candidate))>2570000){p.history[s]=priorRaw;results.push({id:s,status:"CACHE_LIMIT_RETAINED"});continue;}
 results.push({id:s,status:"ACQUIRED"});continue;
 }
 const h=parseTwelveHistory(sym,next,clock());
 if(h.status!=="CURRENT")throw Error("History not current");
 // Preserve longer history even if a newer provider response is truncated.
 if(prior&&(prior.asOf>h.asOf||prior.bars.length>h.bars.length)){results.push({id:s,status:"RETAINED_NEWER"});continue;}
 const packed=packTwelveHistory(sym,{...next,fullReconciledAt:next.retrievedAt},clock());p.history[s]=packed;
 // Do not lose other successful acquisitions if this symbol exceeds capacity.
 const candidate={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])} };
 if(Buffer.byteLength(JSON.stringify(candidate))>2570000){if(priorRaw===undefined)delete p.history[s];else p.history[s]=priorRaw;results.push({id:s,status:"CACHE_LIMIT_RETAINED"});continue;}
 }else if(lane==="four-hour"){
 const next=await fetchFourHour(s,key,bounded,clock),r=readFourHour(s,next,clock());
 const old=readFourHour(s,p.fourHour[s],clock());
 if(old.asOf&&r.asOf&&old.asOf>r.asOf){results.push({id:s,status:"RETAINED_NEWER"});continue;}
 // Compact only the exact fields consumed by existing close-based 4H
 // kernel, retaining acquisition clock and original instrument metadata.
 const packed=packFourHour(s,next,clock());
 if(readFourHour(s,packed,clock()).status!=="INDICATIVE")throw Error("Invalid compact 4H");
 const previous=p.fourHour[s];p.fourHour[s]=packed;
 const candidate={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(candidate))>2570000){if(previous===undefined)delete p.fourHour[s];else p.fourHour[s]=previous;results.push({id:s,status:"CACHE_LIMIT_RETAINED"});continue;}
 }else if(lane==="compass"){
 const id=s as CompassId,next=await fetchCompassQuote(id,key,bounded,clock),q=parseCompassQuote(id,next,clock()),old=parseCompassQuote(id,p.compass[id],clock());
 if(q.price===null||old.observedAt&&q.observedAt!<old.observedAt)throw Error("Quote not newer");
 // A retrieved but stale/closed payload is not a successful refresh.
 // Retain previous valid data when it is newer; keep original source clocks.
 p.compass[id]=next;if(id==="SEMIS")p.quotes.SMH=next;
 if(q.status==="STALE"){results.push({id:s,status:"STALE_SOURCE"});continue;}
 }else{
 const sym=s as QuoteSymbol,next=await fetchTwelveQuote(sym,key,bounded,clock),q=parseTwelveQuote(sym,next.payload,new Date(next.retrievedAt),clock()),raw=p.quotes[sym] as any,old=raw?parseTwelveQuote(sym,raw.payload,new Date(raw.retrievedAt),clock()):null;
 if(!q||old&&q.observedAt<old.observedAt)throw Error("Quote not newer");p.quotes[sym]=next;
 }
 results.push({id:s,status:"ACQUIRED"});
 }catch{results.push({id:s,status:"UNAVAILABLE"});}
 }
 
 const next={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(next))>2600000)return {cache,receipt:{status:"SIZE_LIMIT_RETAINED",attempts,results}};
 return {cache:next,receipt:{status:!plan.length?"NOT_DUE":results.some(r=>r.status==="ACQUIRED")?"ACQUIRED":"NO_NEW_DATA",attempts,results}};
}
