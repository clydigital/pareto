import {parseTwelveHistory,packTwelveHistory} from "./twelve-data-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
import type {HistorySymbol,DailyBar} from "./us-etf-history.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const day=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
const clock=(v:unknown)=>typeof v==="string"?Date.parse(v):NaN;
const WEEK=7*86400000;
const explicitSplit=(r:Record<string,any>)=>r.adjustmentRequested==="splits"&&["DIRECT_TIME_SERIES_EXPLICIT_ADJUST","VERIFIED_SPLIT_INCREMENTAL"].includes(r.provenance);
export const INCREMENTAL_DEPTH=40;
export function historyRequestDepth(symbol:HistorySymbol,raw:unknown,fullDepth:number,now:Date){
 try{
  const r=obj(raw),h=parseTwelveHistory(symbol,r,now),baseline=clock(r.fullReconciledAt??r.retrievedAt);
  if(!explicitSplit(r)||r.reconciliationRequired===true||!Number.isFinite(baseline)||baseline>+now||+now-baseline>=WEEK||h.bars.length<fullDepth-5||h.status!=="STALE")return fullDepth;
  const elapsed=(Date.parse(h.expectedSession)-Date.parse(h.asOf))/86400000;
  return elapsed>0&&elapsed<=14?INCREMENTAL_DEPTH:fullDepth;
 }catch{return fullDepth;}
}
const sameBar=(a:DailyBar,b:DailyBar)=>a.time===b.time&&a.open===b.open&&a.high===b.high&&a.low===b.low&&a.close===b.close&&a.volume===b.volume;
// An overlap is a guard, not proof that adjustments outside the overlap
// never change. Full reconciliation remains mandatory every seven days.
export function reconcileIncrementalHistory(symbol:HistorySymbol,priorRaw:unknown,nextRaw:unknown,now:Date){
 const prior=obj(priorRaw),next=obj(nextRaw),a=parseTwelveHistory(symbol,prior,now),b=parseTwelveHistory(symbol,next,now);
 const ma=obj(obj(prior.payload).meta),mb=obj(obj(next.payload).meta);
 const fail=()=>({status:"FULL_RECONCILIATION_REQUIRED" as const,record:{...prior,reconciliationRequired:true}});
 if(!explicitSplit(prior)||!explicitSplit(next)||b.status!=="CURRENT"||a.status!=="STALE"||a.asOf>=b.asOf||b.bars.length>INCREMENTAL_DEPTH||["symbol","interval","currency","type","exchange_timezone","mic_code"].some(k=>ma[k]!==mb[k]))return fail();
 const old=new Map(a.bars.map(x=>[x.time,x])),overlap=b.bars.filter(x=>x.time<=a.bars.at(-1)!.time),fresh=b.bars.filter(x=>x.time>a.bars.at(-1)!.time);
 if(overlap.length<20||!fresh.length||overlap.at(-1)?.time!==a.bars.at(-1)!.time||overlap.some(x=>!old.has(x.time)||!sameBar(old.get(x.time)!,x)))return fail();
 const incoming=new Set(b.bars.map(x=>day(x.time)));
 for(let t=b.bars[0].time;t<=b.bars.at(-1)!.time;t+=86400){
  const d=day(t);
  if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028"||(scheduledUsEquityCloseHourET(d)!==null)!==incoming.has(d))return fail();
 }
 const baseline=prior.fullReconciledAt??prior.retrievedAt;
 if(!Number.isFinite(clock(baseline))||clock(baseline)>+now||+now-clock(baseline)>=WEEK)return fail();
 const values=[...a.bars,...fresh].slice(-a.bars.length).map(x=>({datetime:day(x.time),open:x.open,high:x.high,low:x.low,close:x.close,volume:x.volume}));
 const record=packTwelveHistory(symbol,{...next,provenance:"VERIFIED_SPLIT_INCREMENTAL",adjustmentRequested:"splits",fullReconciledAt:baseline,depthRequested:prior.depthRequested,payload:{status:"ok",meta:mb,values}},now);
 if(parseTwelveHistory(symbol,record,now).status!=="CURRENT")return fail();
 return {status:"ACQUIRED" as const,record};
}
