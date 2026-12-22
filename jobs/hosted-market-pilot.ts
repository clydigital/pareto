import {QUANT_UNIVERSE,verifiedSplitProvenance} from "../core/quant-readiness.ts";
import {MOOD_SYMBOLS} from "../core/quant-retro.ts";
import {historyRequestDepth,reconcileIncrementalHistory,INCREMENTAL_DEPTH} from "../collectors/incremental-history.ts";
import {fetchTwelveHistory,parseTwelveHistory,packTwelveHistory,fetchTwelveWeeklyClose} from "../collectors/twelve-data-history.ts";
import {fetchCompassQuote,parseCompassQuote,type CompassId} from "../collectors/compass-quotes.ts";
import {fetchTwelveQuote,parseTwelveQuote,type QuoteSymbol} from "../collectors/twelve-data-quote.ts";
import {twelveKey} from "../runtime/credentials.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {EXTRA_HISTORY_SYMBOLS,PRIORITY_HISTORY_SYMBOLS,BULK_HISTORY_ADDITIONS,PILOT_ETFS,type HistorySymbol} from "../collectors/us-etf-history.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
import {readBulkMarket} from "../collectors/massive-bulk-market.ts";
import {historyBacklog} from "../research/technical-backlog.ts";
import {extendedPeriodBands} from "../core/universe-daily.ts";
// Keep the existing priority order, but admit every registered ETF into the hosted cache.
const priority=["SPY","QQQ","SMH","RSP","IWM","GLD","HYG","LQD","XLK","XLP","XLY","XLF","UUP","TLT","IEF","XLE","XLRE",...EXTRA_HISTORY_SYMBOLS] as const;
export const HISTORY:readonly HistorySymbol[]=[...new Set<HistorySymbol>([...priority,...PILOT_ETFS,...PRIORITY_HISTORY_SYMBOLS,...BULK_HISTORY_ADDITIONS])];
// One full-depth request per selected symbol, compressed losslessly before storage.
// Broad new seeds need a full year of price history plus daily 50D warmup.
// Frozen/mood studies and decision-core keep their established deeper baseline.
export const STANDARD_HISTORY_BARS=265;
export const COMPACT_HISTORY_BARS=1005;
export const DEEP_HISTORY_BARS=2505;
const deep=new Set(["SPY","QQQ","SMH","RSP","IWM","GLD"]);
export const FOUR_H_CORE=["SPY","QQQ","SMH","XAU/USD","USD/JPY","EUR/USD"] as const;
const protectedDepth=new Set<string>([...QUANT_UNIVERSE,...MOOD_SYMBOLS,"UUP","TLT"]);
export const historyDepth=(symbol:string)=>deep.has(symbol)?DEEP_HISTORY_BARS:protectedDepth.has(symbol)?COMPACT_HISTORY_BARS:STANDARD_HISTORY_BARS;
// Full reconciliation must leave room for an unfinished current-day row that
// parseTwelveHistory excludes, without sacrificing retained completed warmup.
// This changes output depth only, not the number of provider calls or cache cap.
export function studyRepairDepth(symbol:string,priorBars:number){return Math.min(DEEP_HISTORY_BARS,Math.max(historyDepth(symbol),Number.isSafeInteger(priorBars)&&priorBars>0?priorBars+5:historyDepth(symbol)));}
export const COMPASS=["XAUUSD","USDJPY","EURUSD","SEMIS"] as const;
export const QUOTES=["TSLA","TTWO","XYL","SMR","NUKZ","GRAB"] as const;
export const WEEKLY_PRIORITY=["SPY","QQQ","SMH","GLD","RSP","IWM",...PILOT_ETFS.filter(s=>s.startsWith("XL")),...EXTRA_HISTORY_SYMBOLS,...PRIORITY_HISTORY_SYMBOLS,...BULK_HISTORY_ADDITIONS,...PILOT_ETFS.filter(s=>!s.startsWith("XL"))] as const;
const KEYS=[...HISTORY.map(s=>"history|"+s),...[...new Set(WEEKLY_PRIORITY)].map(s=>"weekly|"+s),...COMPASS.map(s=>"compass|"+s),...QUOTES.map(s=>"quote|"+s),...FOUR_H_CORE.map(s=>"four-hour|"+s)];
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
export function marketInput(cache:unknown){
 const raw=obj(obj(obj(cache).entries)["market-pilot"]).value,p=obj(raw);
 const select=(v:unknown,keys:readonly string[])=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj(v),k)).map(k=>[k,obj(v)[k]]));
 return {history:select(p.history,HISTORY),compass:select(p.compass,[...COMPASS,"SPX","NDX"]),quotes:select(p.quotes,[...QUOTES,"SMH"]),fourHour:select(p.fourHour,FOUR_H_CORE),lastTried:select(p.lastTried,KEYS)};
}
// A bounded native core repair policy; 131 independent histories cannot all
// refresh daily under 24 requests/day. Other symbols retain explicit provisional status.
export const NATIVE_CORE=["SPY","QQQ","SMH","GLD","RSP","IWM","HYG","LQD","UUP","TLT"] as const;
const nativeCoreSet=new Set<string>(NATIVE_CORE);
type Lane="history"|"compass"|"quote"|"weekly";
type Job={lane:Lane;symbol:string;key:string};
export function planHostedMarket(cache:unknown,now:Date){
 const p=marketInput(cache),jobs:Job[]=[];
 const bulk=readBulkMarket(cache,now),bulkCovered=new Set(bulk.rows.filter(r=>r.close!==null&&r.returns[1]!==null).map(r=>r.symbol));
 const bulkReady=bulkCovered.size>=25;
 const add=(lane:Lane,symbol:string,due:boolean)=>{const key=lane+"|"+symbol,attempt=Date.parse(String(p.lastTried[key]??""));if(due&&(!Number.isFinite(attempt)||+now-attempt>=30*60000))jobs.push({lane,symbol,key});};
 const studySet=new Set<string>(QUANT_UNIVERSE),studyRepairs=new Set<string>();
 const nativeRepairs=new Set<string>();
 // A populated nine-ETF cohort is only as fresh as its oldest member.
 // Reserve up to two of the existing three repair slots for eligible laggards.
 // Do not change bootstrap behavior or the frozen protocol's universe.
 const moodSet=new Set<string>(MOOD_SYMBOLS),moodRepairs=new Set<string>();
 const moodEstablished=MOOD_SYMBOLS.every(s=>{try{return parseTwelveHistory(s,p.history[s],now).bars.length>=80;}catch{return false;}});
 const expected=expectedHomeEtfSession(now);
 // New baseline seeds must not exhaust headroom reserved for existing histories and official data.
 const newUniverse=new Set<string>(BULK_HISTORY_ADDITIONS),canSeedNew=Buffer.byteLength(JSON.stringify(cache??{}))<=6700000;
 const newSeed=(j:Job)=>newUniverse.has(j.symbol)&&!p.history[j.symbol];
 for(const s of HISTORY){
  if(newUniverse.has(s)&&!p.history[s]&&!canSeedNew)continue;
  let current=false,repair=studySet.has(s)&&Object.hasOwn(p.history,s),studyStale=false;
  try{
   const h=parseTwelveHistory(s,p.history[s],now),raw=obj(p.history[s]),recentAttempt=Date.parse(String(raw.retrievedAt??""));
   current=h.status==="CURRENT"&&h.asOf===expectedHomeEtfSession(now)&&(h.bars.length>=historyDepth(s)-5||Number(raw.depthRequested)>=historyDepth(s)||Number.isFinite(recentAttempt)&&+now-recentAttempt<7*86400000);
   repair=studySet.has(s)&&(!verifiedSplitProvenance(raw,now)||h.bars.length<1002);
   studyStale=studySet.has(s)&&h.asOf!==expectedHomeEtfSession(now);
   // Only existing validated baselines enter this priority repair queue.
   // Keep failed attempts on the normal 12h priority cooldown.
   if(nativeCoreSet.has(s)&&(h.status!=="CURRENT"||raw.reconciliationRequired===true))nativeRepairs.add(s);
  }catch{}
  const attempted=Date.parse(String(p.lastTried["history|"+s]??""));
  const priorityRepair=(repair||studyStale)&&(!Number.isFinite(attempted)||+now-attempted>=12*3600000);
  if(priorityRepair)studyRepairs.add(s);
  if(moodEstablished&&moodSet.has(s)&&expected&&(!Number.isFinite(attempted)||+now-attempted>=12*3600000)){
   try{const h=parseTwelveHistory(s,p.history[s],now);if(h.asOf!==expected||h.status!=="CURRENT"||!verifiedSplitProvenance(obj(p.history[s]),now))moodRepairs.add(s);}catch{}
  }
  add("history",s,!current||priorityRepair||moodRepairs.has(s)||nativeRepairs.has(s));
 }
 // During the known weekend gap, retain dated FX/metal observations. Do
 // not assert that a venue is open at Sunday 22:00 UTC: provider state still
 // decides freshness, and the existing cooldown applies on failures.
 const weekendFx=now.getUTCDay()===6||now.getUTCDay()===0&&now.getUTCHours()<22;
 for(const s of COMPASS){if(s!=="SEMIS"&&weekendFx)continue;const q=parseCompassQuote(s,p.compass[s],now);add("compass",s,!["RECENT","LAST_SESSION"].includes(q.status));}
 for(const s of QUOTES){const raw=obj(p.quotes[s]),q=parseTwelveQuote(s,raw.payload,new Date(String(raw.retrievedAt??"")),now);add("quote",s,!bulkCovered.has(s)&&(!q||!["RECENT","LAST_SESSION"].includes(q.status)));}
 // 4H is explicitly on demand only. Preserve existing dated records without scheduling them.
 const last=(j:Job)=>{const t=Date.parse(String(p.lastTried[j.key]??""));return Number.isFinite(t)?t:-Infinity;};
 const order=(a:Job,b:Job)=>{const x=last(a),y=last(b);return x===y?KEYS.indexOf(a.key)-KEYS.indexOf(b.key):x<y?-1:1;};
 const h=jobs.filter(j=>j.lane==="history").sort(order),q=jobs.filter(j=>j.lane==="compass"||j.lane==="quote").sort(order);
 // Preserve a small core relationship set before expanding the universe.
 // A failed/lagging core symbol receives at most one priority retry per 12h;
 // the existing least-recent-attempted queue fills the other slots.
 const core=new Set(["SPY","QQQ","SMH","RSP","IWM","GLD","HYG","LQD","XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY","UUP"]);
 const compassHistory=new Set(["SPY","QQQ","GLD","SMH"]);
 const established=Object.keys(p.history).length>=25;
 const protectedJobs=h.filter(j=>core.has(j.symbol)&&(!Number.isFinite(last(j))||+now-last(j)>=12*3600000)).sort((a,b)=>established?(Number(compassHistory.has(b.symbol))-Number(compassHistory.has(a.symbol))||order(a,b)):order(a,b)).slice(0,2);
 const expansion=new Set<string>([...PRIORITY_HISTORY_SYMBOLS,...BULK_HISTORY_ADDITIONS]);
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
 // At most two quote requests; remaining slots maintain daily histories.
 const compass=q.filter(j=>j.lane==="compass").slice(0,2);
 const other=bulkReady?(compass.length?compass:q.slice(0,1)):q.slice(0,2);
 const reserve=6-other.length;
 // Second expansion slot only if at least four history slots exist, leaving room for two core histories.
 if(coreEstablished&&extra&&reserve>=4){const eligibleSecond=expansionDue.filter(j=>j!==extra&&(!newSeed(extra)||!newSeed(j)));const extra2=eligibleSecond.find(j=>!p.history[j.symbol])??eligibleSecond[0];if(extra2)rest.splice(Math.min(2,rest.length),0,extra2);}
 // At most one prioritized provenance repair from existing history slots;
 // preserve core relationship and expansion reservations, and rotate by attempt.
 if(!protectedJobs.some(j=>studyRepairs.has(j.symbol))&&reserve-protectedJobs.length>=2){
  const j=rest.filter(x=>studyRepairs.has(x.symbol)).sort(order)[0];
  if(j){const i=rest.indexOf(j),at=extra&&rest[0]===extra?1:0;if(i>at)rest.splice(at,0,...rest.splice(i,1));}
 }
 // A bounded recovery phase substitutes at most three study freshness/provenance repairs for
 // lower-priority history work, preserving one non-reserved history slot
 // and the existing quote allocation. No extra requests or shorter cooldown.
 // Restore the primary Compass index/metal native inputs first when stale.
// Keep the three-study-repair cap, cooldown, quote capacity and remaining
// history slot; a failed core attempt still rotates out under the same gate.
 const moodJobs=coreEstablished?h.filter(j=>moodRepairs.has(j.symbol)).sort(order).slice(0,Math.min(2,reserve-2)):[];
 const repairJobs=coreEstablished?[...moodJobs,...h.filter(j=>studyRepairs.has(j.symbol)&&!moodJobs.includes(j)).sort((a,b)=>Number(compassHistory.has(b.symbol))-Number(compassHistory.has(a.symbol))||order(a,b))].slice(0,Math.min(3,reserve-1)):[];
 const selectedProtected=repairJobs.length?[...repairJobs,...protectedJobs.filter(j=>!repairJobs.includes(j))].slice(0,reserve-1):protectedJobs;
 const queue=repairJobs.length?[...new Set([...rest,...protectedJobs])].filter(j=>!selectedProtected.includes(j)):rest;
 const chosen=[...selectedProtected,...queue.splice(0,reserve-selectedProtected.length),...other];
 // Replace at most two existing history slots with due native-core repairs.
 // Oldest attempted first, explicit full-reconciliation flag breaks ties.
 // Never consume quote/weekly slots, add calls or retry inside the same run.
 const nativeDue=h.filter(j=>nativeRepairs.has(j.symbol)&&!studySet.has(j.symbol)&&(!Number.isFinite(last(j))||+now-last(j)>=12*3600000)).sort((a,b)=>last(a)===last(b)?Number(obj(p.history[b.symbol]).reconciliationRequired===true)-Number(obj(p.history[a.symbol]).reconciliationRequired===true)||order(a,b):order(a,b));
 const selectedNative=new Set<Job>(chosen.filter(j=>nativeDue.includes(j)));
 for(const j of nativeDue.filter(j=>!chosen.includes(j)).slice(0,Math.max(0,2-selectedNative.size))){
  const i=chosen.findLastIndex(x=>x.lane==="history"&&!nativeRepairs.has(x.symbol)&&!studyRepairs.has(x.symbol)&&!moodRepairs.has(x.symbol));
  if(i>=0){chosen[i]=j;selectedNative.add(j);}
 }
 // Reserve an eligible missing baseline without displacing frozen-study work.
 if(coreEstablished&&extra&&!p.history[extra.symbol]&&!chosen.includes(extra)){
  const i=chosen.findLastIndex(j=>j.lane==="history"&&!selectedProtected.includes(j)&&!selectedNative.has(j)&&!studyRepairs.has(j.symbol)&&!compassHistory.has(j.symbol));
  if(i>=0)chosen[i]=extra;
 }
 for(const j of other){const i=q.indexOf(j);if(i>=0)q.splice(i,1);}
 const plan=[...chosen,...[...queue,...q].filter(j=>!chosen.includes(j)).sort(order)].slice(0,6);
 // Recovery is decision-first: reserve up to three existing daily-history
 // slots for validated, stale core histories (including frozen-universe names).
 // Prioritize oldest attempts; an explicit failed overlap gets a tie break.
 // Preserve at least one non-core history slot and all existing quote slots.
 const coreDue=h.filter(j=>nativeRepairs.has(j.symbol)&&(!Number.isFinite(last(j))||+now-last(j)>=12*3600000)).sort((a,b)=>last(a)===last(b)?Number(obj(p.history[b.symbol]).reconciliationRequired===true)-Number(obj(p.history[a.symbol]).reconciliationRequired===true)||order(a,b):order(a,b));
 const coreBudget=Math.min(3,Math.max(0,plan.filter(j=>j.lane==="history").length-1));
 // Retain the existing mood-cohort reservations and first-line Compass
 // priority, but let overdue core attempts (48h) outrank routine Compass work.
 // This avoids replacing the very evidence families that define the desk.
 const reservedMood=moodJobs.filter(j=>plan.includes(j)).slice(0,coreBudget);
 const overdue=j=>!Number.isFinite(last(j))||+now-last(j)>=48*3600000;
 const preferred=[...reservedMood,...coreDue.filter(j=>!reservedMood.includes(j)).sort((a,b)=>Number(overdue(b))-Number(overdue(a))||Number(compassHistory.has(b.symbol))-Number(compassHistory.has(a.symbol))||order(a,b))].slice(0,coreBudget);
 for(const j of preferred){
  if(plan.includes(j))continue;
  const i=plan.findLastIndex(x=>x.lane==="history"&&!preferred.includes(x)&&!nativeRepairs.has(x.symbol)&&!studyRepairs.has(x.symbol)&&!moodRepairs.has(x.symbol));
  const fallback=plan.findLastIndex(x=>x.lane==="history"&&!preferred.includes(x));
  const replace=i>=0?i:fallback;
  if(replace>=0)plan[replace]=j;
 }
 // Ensure the unreserved daily slot actually serves a non-core instrument
 // when such an eligible history exists; otherwise it may serve another core.
 if(preferred.length&&plan.filter(j=>j.lane==="history").length>preferred.length&&!plan.some(j=>j.lane==="history"&&!nativeCoreSet.has(j.symbol))){
  const background=h.find(j=>!nativeCoreSet.has(j.symbol)&&!plan.includes(j));
  const i=plan.findLastIndex(j=>j.lane==="history"&&!preferred.includes(j));
  if(background&&i>=0)plan[i]=background;
 }
 // A native repair selected by the decision-first reservation cannot be
 // displaced by optional weekly acquisition or duplicate queue entries.
 for(const j of preferred)if(plan.includes(j))selectedNative.add(j);
 // Start reserved repairs first, retaining their priority order on quota failure.
 const first=preferred.filter(j=>plan.includes(j));
 plan.splice(0,plan.length,...first,...plan.filter(j=>!first.includes(j)));

 // Reserve one existing background history slot for persisted unresolved gaps.
 // Keep core, frozen-study, mood and quote reservations and at least one other
 // background slot; the usual per-symbol cooldown and global quota still apply.
 const backlog=historyBacklog(obj(cache).technicalRefresh);
 const backgroundSlots=plan.filter(j=>j.lane==="history"&&!nativeCoreSet.has(j.symbol)&&!studyRepairs.has(j.symbol)&&!moodRepairs.has(j.symbol));
 const dueBacklog=h.filter(j=>backlog.has(j.symbol)&&!plan.includes(j)&&!nativeCoreSet.has(j.symbol)&&(!Number.isFinite(last(j))||+now-last(j)>=12*3600000)).sort((a,b)=>(backlog.get(a.symbol)!-backlog.get(b.symbol)!)||order(a,b));
 if(backgroundSlots.length>=2&&dueBacklog.length){
  const replace=backgroundSlots.findLast(j=>!backlog.has(j.symbol)||(backlog.get(j.symbol)!>backlog.get(dueBacklog[0].symbol)!));
  if(replace)plan[plan.indexOf(replace)]=dueBacklog[0];
 }
 // Weekly/monthly EMA depth is retired from routine acquisition. Preserve stored
 // histories and frozen study inputs; spare capacity stays with daily prices/quotes.
 return plan;
}
// Decision-desk collection: all eleven sectors plus index, gold and dollar proxies.
// Retain the legacy planner for explicit research maintenance, not routine schedules.
export const DESK_HISTORY = ["SPY","QQQ","GLD","UUP",...PILOT_ETFS.filter(s=>s.startsWith("XL"))] as const;
export function planDecisionDesk(cache:unknown,now:Date):Job[]{
 const p=marketInput(cache),expected=expectedHomeEtfSession(now);
 const last=(key:string)=>{const t=Date.parse(String(p.lastTried[key]??""));return Number.isFinite(t)?t:-Infinity;};
 const history:Job[]=DESK_HISTORY.flatMap(symbol=>{
  const key="history|"+symbol;
  if(+now-last(key)<12*3600000)return [];
  try { const h=parseTwelveHistory(symbol,p.history[symbol],now);
   if(expected && h.status==="CURRENT" && h.asOf===expected && obj(p.history[symbol]).reconciliationRequired!==true)return [];
  }catch{}
  return [{lane:"history" as const,symbol,key}];
 }).sort((a,b)=>last(a.key)===last(b.key)?DESK_HISTORY.indexOf(a.symbol as typeof DESK_HISTORY[number])-DESK_HISTORY.indexOf(b.symbol as typeof DESK_HISTORY[number]):last(a.key)<last(b.key)?-1:1);
 const weekend=now.getUTCDay()===6||now.getUTCDay()===0&&now.getUTCHours()<22;
 const quotes:Job[]=COMPASS.flatMap(symbol=>{
  const key="compass|"+symbol;
  if(symbol!=="SEMIS"&&weekend||+now-last(key)<30*60000)return [];
  const q=parseCompassQuote(symbol,p.compass[symbol],now);
  return ["RECENT","LAST_SESSION"].includes(q.status)?[]:[{lane:"compass" as const,symbol,key}];
 }).sort((a,b)=>last(a.key)===last(b.key)?0:last(a.key)<last(b.key)?-1:1).slice(0,2);
 return [...history.slice(0,6-quotes.length),...quotes];
}
// Conditional recovery consumes the existing six-call reservation only for
// eligible persisted history gaps. Routine acquisition keeps its own planner.
export function planRecoveryMarket(cache:unknown,now:Date):Job[]{
 const refresh=obj(obj(cache).technicalRefresh);
 if(refresh.version!==3||refresh.session!==expectedHomeEtfSession(now))return planHostedMarket(cache,now);
 const gaps=historyBacklog(refresh),p=marketInput(cache);
 const last=(s:string)=>{const t=Date.parse(String(p.lastTried["history|"+s]??""));return Number.isFinite(t)?t:-Infinity;};
 return HISTORY.filter(s=>gaps.has(s)&&last(s)<=+now-12*3600000)
  .sort((a,b)=>gaps.get(a)!-gaps.get(b)!||(last(a)===last(b)?HISTORY.indexOf(a)-HISTORY.indexOf(b):last(a)<last(b)?-1:1))
  .slice(0,6).map(symbol=>({lane:"history",symbol,key:"history|"+symbol}));
}
// Explicit maintenance only: bounded selection within the existing admitted market lane.
export function targetedHistoryPlan(cache:unknown,raw:string,now:Date):Job[]{
 const targets=raw.split(",").map(s=>s.trim().toUpperCase());
 if(!targets.length||targets.length>6||new Set(targets).size!==targets.length||targets.some(s=>!HISTORY.includes(s as HistorySymbol)))throw Error("Invalid targeted daily history list");
 const p=marketInput(cache);
 return targets.flatMap(s=>{
  const key="history|"+s,attempt=Date.parse(String(p.lastTried[key]??""));
  if(Number.isFinite(attempt)&&+now-attempt<30*60000)return [];
  try{
   const h=parseTwelveHistory(s as HistorySymbol,p.history[s],now);
   if(h.status==="CURRENT"&&obj(p.history[s]).reconciliationRequired!==true&&verifiedSplitProvenance(obj(p.history[s]),now))return [];
  }catch{}
  return [{lane:"history" as const,symbol:s,key}];
 });
}
export async function collectHostedMarket(cache:unknown,env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date(),recovery=false){
 if(env.PARETO_MARKET_APPROVED!=="yes")return {cache,receipt:{status:"NOT_APPROVED",attempts:0,results:[]}};
 const c=obj(cache);if(c.version!==1||!c.entries||typeof c.entries!=="object")throw Error("Invalid official cache");
 const p=marketInput(c),key=twelveKey(env),results:{id:string;status:string}[]=[];let attempts=0,blocked=false;
 let stored={...obj(c.higherPeriodHistory)},weeklyChanged=false;const weeklyResults:{id:string;status:string}[]=[];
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
 const target=env.GITHUB_EVENT_NAME==="workflow_dispatch"&&env.PARETO_PERSIST_MODE==="collect"?(env.PARETO_HISTORY_TARGETS??"").trim():"";
 const plan=target?targetedHistoryPlan(c,target,clock()):recovery?planRecoveryMarket(c,clock()):env.GITHUB_EVENT_NAME==="schedule"||env.PARETO_PERSIST_MODE==="collect"?planDecisionDesk(c,clock()):planHostedMarket(c,clock());
 for(const {lane,symbol:s,key:jobKey} of plan){
 if(blocked){results.push({id:s,status:"DEFERRED_QUOTA"});continue;}
 if(!key){results.push({id:s,status:"NO_CREDENTIAL"});continue;}
 const now=clock();
 p.lastTried[jobKey]=now.toISOString();attempts++;
 try{
 if(lane==="weekly"){
 const sym=s as HistorySymbol,raw=obj(p.history[s]),h=parseTwelveHistory(sym,raw,now),mic=obj(obj(raw.payload).meta).mic_code,session=expectedHomeEtfSession(now);
 if(!session||h.status!=="CURRENT"||h.asOf!==session)throw Error("Weekly baseline not current");
 const next=await fetchTwelveWeeklyClose(sym,key,mic,bounded,clock),validated=extendedPeriodBands(next,h,session,clock());
 if(!validated.confirmed.length)throw Error("Weekly overlap mismatch");
 const old=obj(obj(stored[s])["1week"]);
 if(Array.isArray(old.rows)&&old.rows.length>next.rows.length&&old.mic===mic&&extendedPeriodBands(old,h,session,clock()).confirmed.length){results.push({id:s+"|1week",status:"RETAINED_LONGER_HISTORY"});weeklyResults.push({id:s+"|1week",status:"RETAINED_LONGER_HISTORY"});continue;}
 const candidate={...stored,[s]:{...obj(stored[s]),"1week":next}};
 if(Buffer.byteLength(JSON.stringify({...c,higherPeriodHistory:candidate,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])}}))>6900000){results.push({id:s+"|1week",status:"CACHE_LIMIT_RETAINED"});weeklyResults.push({id:s+"|1week",status:"CACHE_LIMIT_RETAINED"});continue;}
 stored=candidate;weeklyChanged=true;results.push({id:s+"|1week",status:"ACQUIRED"});weeklyResults.push({id:s+"|1week",status:"ACQUIRED"});continue;
 }else if(lane==="history"){
 const sym=s as HistorySymbol;
 let prior;try{prior=parseTwelveHistory(sym,p.history[s],clock());}catch{}
 const priorRaw=p.history[s],studyRepair=((QUANT_UNIVERSE as readonly string[]).includes(sym)||(MOOD_SYMBOLS as readonly string[]).includes(sym)&&!!prior)&&(!prior||prior.bars.length<1002||!verifiedSplitProvenance(obj(priorRaw),now));
 const requested=target||studyRepair?studyRepairDepth(sym,prior?.bars.length??0):historyRequestDepth(sym,priorRaw,historyDepth(sym),now);
 // Full reconciliation must retain existing validated depth, not continually
 // reject a shallower default request. The cap matches canonical storage.
 const size=requested===INCREMENTAL_DEPTH?requested:Math.max(requested,studyRepairDepth(sym,prior?.bars.length??0));
 const priorMic=prior?obj(obj(obj(priorRaw).payload).meta).mic_code:undefined;
 const next=await fetchTwelveHistory(sym,key,bounded,size,clock,priorMic);
 if(priorMic!==undefined&&obj(obj(next.payload).meta).mic_code!==priorMic)throw Error("History listing mismatch");
 if(size===INCREMENTAL_DEPTH){
 const merged=reconcileIncrementalHistory(sym,priorRaw,next,clock());
 if(merged.status!=="ACQUIRED"){p.history[s]=merged.record;results.push({id:s,status:merged.status});continue;}
 p.history[s]=merged.record;
 const candidate={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(candidate))>6900000){p.history[s]=priorRaw;results.push({id:s,status:"CACHE_LIMIT_RETAINED"});continue;}
 results.push({id:s,status:"ACQUIRED"});continue;
 }
 const h=parseTwelveHistory(sym,next,clock());
 if(h.status!=="CURRENT")throw Error("History not current");
 // Preserve longer history even if a newer provider response is truncated.
 if(prior&&prior.asOf>h.asOf){results.push({id:s,status:"RETAINED_NEWER"});continue;}
 if(prior&&prior.bars.length>h.bars.length){results.push({id:s,status:"RETAINED_LONGER_HISTORY"});continue;}
 const packed=packTwelveHistory(sym,{...next,fullReconciledAt:next.retrievedAt},clock());p.history[s]=packed;
 // Do not lose other successful acquisitions if this symbol exceeds capacity.
 const candidate={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])} };
 if(Buffer.byteLength(JSON.stringify(candidate))>6900000){if(priorRaw===undefined)delete p.history[s];else p.history[s]=priorRaw;results.push({id:s,status:"CACHE_LIMIT_RETAINED"});continue;}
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
 }catch{const id=lane==="weekly"?s+"|1week":s;results.push({id,status:"UNAVAILABLE"});if(lane==="weekly")weeklyResults.push({id,status:"UNAVAILABLE"});}
 }
 
 const next={...c,...(weeklyChanged?{higherPeriodHistory:stored}:{}),...(weeklyResults.length?{higherPeriodReceipt:{asOf:clock().toISOString(),results:weeklyResults}}:{}),entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(next))>7000000)return {cache,receipt:{status:"SIZE_LIMIT_RETAINED",attempts,results:results.map(r=>r.status==="ACQUIRED"?{...r,status:"CACHE_LIMIT_RETAINED"}:r)}};
 return {cache:next,receipt:{status:!plan.length?"NOT_DUE":results.some(r=>r.status==="ACQUIRED")?"ACQUIRED":"NO_NEW_DATA",attempts,results}};
}
