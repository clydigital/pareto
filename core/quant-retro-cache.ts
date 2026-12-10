import {pizzinoSignalWatch} from "./pizzino-signal-watch.ts";
import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import type {HistorySymbol} from "../collectors/us-etf-history.ts";
import {verifiedSplitProvenance,quantSession} from "./quant-readiness.ts";
import {capitulation,creditEquity,dollarStreak,productivity,revisedProductivityEvents,leadershipRebound,moodTransitions,MOOD_SYMBOLS,LEADERSHIP_SYMBOLS,LEADERSHIP_CREDIT_SYMBOLS,type Bar,type Point} from "./quant-retro.ts";
const date=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const ids={cap:"QUANT-RETRO-CAPITULATION-QQQ-v1",credit:"QUANT-RETRO-CREDIT-EQUITY-v1",proxy:"QUANT-RETRO-CREDIT-EQUITY-HYG-LQD-v1",dxy:"QUANT-RETRO-DOLLAR-STREAK-v1",broad:"QUANT-RETRO-DOLLAR-STREAK-BROAD-v1",prod:"QUANT-RETRO-PRODUCTIVITY-TIGHTENING-v1",revised:"QUANT-RETRO-PRODUCTIVITY-TIGHTENING-REVISED-v1",leadership:"QUANT-RETRO-SECTOR-LEADERSHIP-REBOUND-v1",leadershipCredit:"QUANT-RETRO-SECTOR-CREDIT-REBOUND-HYG-LQD-v1"};
export function retrospectiveQuant(history:Record<string,unknown>,cache:any,now:Date,expected:string|null){
 const cutoff=expected??now.toISOString().slice(0,10);const rows:any[]=[];
 const block=(id:string,blockers:string[])=>rows.push({id,status:"BLOCKED",blockers,measurement:null});
 const histories=new Map<string,{bars:Bar[],source:string,asOf:string,retrievedAt:string,blockers:string[]}>();
 function load(s:HistorySymbol){if(histories.has(s))return histories.get(s)!;const raw=history[s] as Record<string,unknown>;if(!raw)throw Error("MISSING_"+s);const h=parseTwelveHistory(s,raw,now),bars=h.bars.map(b=>({date:date(b.time),open:b.open!,low:b.low!,close:b.close}));if(bars.length<80)throw Error("INSUFFICIENT_"+s);
 const actual=new Set(bars.map(b=>b.date));let unknown=false,gaps=false;
 for(let t=Date.parse(bars[0].date);t<=Date.parse(h.asOf);t+=86400000){const d=new Date(t).toISOString().slice(0,10),v=quantSession(d);if(v===null)unknown=true;else if(v!==actual.has(d))gaps=true;}
 const blockers=[...(!verifiedSplitProvenance(raw,now)?["SPLIT_PROVENANCE_UNVERIFIED_"+s]:[]),...(unknown?["FULL_CALENDAR_UNVERIFIED_"+s]:[]),...(gaps?["SESSION_GAPS_"+s]:[]),...(h.asOf!==expected?["NOT_CURRENT_"+s]:[])];
 const out={bars,source:h.sourceUrl,asOf:h.asOf,retrievedAt:h.retrievedAt,blockers};histories.set(s,out);return out;}
 function measure(id:string,fn:()=>{measurement:unknown,inputs:unknown,blockers:string[],status?:"MEASURED_UNQUALIFIED"|"BLOCKED"}){try{const r=fn();rows.push({id,status:r.status??"MEASURED_UNQUALIFIED",...r,blockers:[...new Set(r.blockers)],qualified:false});}catch(e){const code=e instanceof Error?e.message:"";block(id,[/^(?:MISSING|INSUFFICIENT)_[A-Z]+$/.test(code)?code:"INPUT_OR_CALCULATION_UNAVAILABLE"]);}}
 const meta=(s:string,h:ReturnType<typeof load>)=>({id:s,start:h.bars[0].date,asOf:h.asOf,bars:h.bars.length,retrievedAt:h.retrievedAt,source:h.source});
 const source=(group:"daily"|"quarterly",id:string):{points:Point[],meta:unknown,blockers:string[]}=>{const g=cache?.quantPublic?.[group],p=g?.series?.[id],stamp=Date.parse(g?.successAt??"");if(!Array.isArray(p)||p.length<2||p.length>15000||!Number.isFinite(stamp)||stamp>+now||p.some((x,i)=>!day(x?.date)||Date.parse(x.date)>+now||!Number.isFinite(x.value)||i>0&&p[i-1].date>=x.date))throw Error("MISSING_"+id);
 const points=p.filter(x=>x.date<=cutoff);if(points.length<2)throw Error("INSUFFICIENT_PUBLIC_HISTORY");return {points,meta:{id,start:points[0].date,asOf:points.at(-1).date,observations:points.length,retrievedAt:g.successAt,source:"https://fred.stlouisfed.org/series/"+id},blockers:[...(+now-stamp>8*86400000?["PUBLIC_CAPTURE_STALE_"+id]:[])]};};
 const common=["CORPORATE_ACTION_PARITY_NOT_INDEPENDENTLY_VERIFIED","RETROSPECTIVE_NOT_FORWARD_VALIDATION","NO_INDEPENDENT_HOLDOUT"];
 measure(ids.cap,()=>{const q=load("QQQ"),s=load("SPY");return {measurement:capitulation(q.bars,s.bars),inputs:[meta("QQQ",q),meta("SPY",s)],blockers:[...common,...q.blockers,...s.blockers,"CASH_BENCHMARK_AND_CREDIT_OVERLAY_NOT_MEASURED","SEED_START_NOT_CANONICAL"]};});
 block(ids.credit,["EXACT_OAS_RIGHTS_AND_HISTORICAL_RELEASE_CLOCK_UNVERIFIED"]);
 measure(ids.proxy,()=>{const s=load("SPY"),q=load("QQQ"),h=load("HYG"),l=load("LQD"),lm=new Map(l.bars.map(b=>[b.date,b.close])),ratio=h.bars.flatMap(b=>lm.has(b.date)?[{date:b.date,value:b.close/lm.get(b.date)!,availableOn:b.date}]:[]);
 if(ratio.length<80)throw Error("INSUFFICIENT_CREDIT");return {measurement:creditEquity(s.bars,q.bars,ratio,cutoff,"HYG_LQD_RATIO"),inputs:[meta("SPY",s),meta("QQQ",q),meta("HYG",h),meta("LQD",l)],blockers:[...common,...s.blockers,...q.blockers,...h.blockers,...l.blockers,"PRICE_RATIO_NOT_OAS","DISTRIBUTIONS_AND_DURATION_NOT_ADJUSTED"]};});
 block(ids.dxy,["EXACT_DXY_HISTORY_AND_RIGHTS_UNVERIFIED"]);
 measure(ids.broad,()=>{const s=source("daily","DTWEXBGS");return {measurement:dollarStreak(s.points,cutoff),inputs:[s.meta],blockers:[...s.blockers,"BROAD_USD_NOT_DXY","OBSERVATION_NOT_PUBLICATION_CLOCK","CURRENT_VINTAGE_ONLY","MOMENTUM_MATCHED_AND_CROSS_ASSET_CONTROLS_NOT_MEASURED"]};});
 block(ids.prod,["POINT_IN_TIME_BLS_RELEASE_VINTAGES_UNAVAILABLE"]);
 measure(ids.revised,()=>{const p=source("quarterly","OPHNFB"),u=source("quarterly","ULCNFB"),l=source("daily","DFEDTARL"),h=source("daily","DFEDTARU"),n=source("daily","DGS10"),r=source("daily","DFII10");
 const e=revisedProductivityEvents(p.points,u.points,l.points,h.points,cutoff);if(!e.length)throw Error("INSUFFICIENT_MACRO");
 return {measurement:productivity(e,{DGS10:n.points,DFII10:r.points},cutoff,"REVISED_QUARTER_END"),inputs:[p.meta,u.meta,l.meta,h.meta,n.meta,r.meta],blockers:[...p.blockers,...u.blockers,...l.blockers,...h.blockers,...n.blockers,...r.blockers,"LOOKAHEAD_FROM_REVISED_QUARTER_END_ANCHOR","NOT_EXECUTABLE_OR_CAUSAL","CPI_PCE_EMPLOYMENT_EQUITY_OUTCOMES_NOT_MEASURED"]};});
 // Both studies use the existing native cache, not an additional collector.
 for(const includeCredit of [false,true])measure(includeCredit?ids.leadershipCredit:ids.leadership,()=>{
  const symbols=includeCredit?LEADERSHIP_CREDIT_SYMBOLS:LEADERSHIP_SYMBOLS;
  const all=symbols.map(s=>({symbol:s,h:load(s)}));
  const m=leadershipRebound(Object.fromEntries(all.map(x=>[x.symbol,x.h.bars])),cutoff,includeCredit);
  const complete=m.outcomes.some(h=>h.groups.some(g=>g.group==="ALL_REBOUNDS"&&g.n>0));
  const blockers=[...common,...all.flatMap(x=>x.h.blockers),"ETF_RELATIVE_STRENGTH_NOT_CONSTITUENT_BREADTH","PRICE_RETURN_NOT_TOTAL_RETURN","NO_DEPENDENCE_ADJUSTED_MEAN_INTERVAL","GROUP_WINDOWS_NOT_INDEPENDENT",...(includeCredit?["PRICE_RATIO_NOT_OAS","DISTRIBUTIONS_AND_DURATION_NOT_ADJUSTED"]:[]),...(m.latestAlignedDay?.date!==expected?["LATEST_ALIGNED_SESSION_UNAVAILABLE"]:[]),...(!complete?["NO_COMPLETED_REBOUND_OUTCOMES"]:[])];
  return {measurement:m,inputs:all.map(x=>meta(x.symbol,x.h)),blockers,status:complete?"MEASURED_UNQUALIFIED":"BLOCKED"};
 });
 measure("QUANT-RETRO-MARKET-MOOD-TRANSITIONS-v1",()=>{
  const all=MOOD_SYMBOLS.map(s=>({symbol:s,h:load(s)}));
  const m=moodTransitions(Object.fromEntries(all.map(x=>[x.symbol,x.h.bars])),cutoff,quantSession);
  const complete=m.spy.some(h=>h.groups.some(g=>g.group==="ALL_TRANSITIONS"&&g.n>0));
  return {measurement:m,inputs:all.map(x=>meta(x.symbol,x.h)),blockers:[...common,...all.flatMap(x=>x.h.blockers),"PRICE_RETURN_NOT_TOTAL_RETURN","CREDIT_ETF_NOT_OAS","GROUP_WINDOWS_NOT_INDEPENDENT","NO_DEPENDENCE_ADJUSTED_MEAN_INTERVAL",...(m.end!==expected?["LATEST_ALIGNED_SESSION_UNAVAILABLE"]:[]),...(!complete?["NO_COMPLETED_TRANSITION_OUTCOMES"]:[])],status:complete?"MEASURED_UNQUALIFIED":"BLOCKED"};
 });
 return {version:1,scope:"OWNER_PRIVATE_MEASUREMENT_ONLY",checkedAt:now.toISOString(),session:expected,qualified:0,ledgerMutated:false,rows,signalWatch:pizzinoSignalWatch(history,cache,now,expected)};
}
