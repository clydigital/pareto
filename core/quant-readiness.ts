import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {type HistorySymbol} from "../collectors/us-etf-history.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "./bluebelly-us-equity-trading-calendar.ts";
// Frozen protocol only. This is a readiness receipt, NOT a signal evaluator,
// outcome ledger, or new trading model.
export const QUANT_PROTOCOL="QUANT-FORWARD-50D-REENTRY-200D-RISK-v1";
export const QUANT_UNIVERSE=["SPY","QQQ","XLK","SMH","IWM","GLD","XLE","NVDA","MSFT"] as const;
// Official ICE schedules 2022–2024 and 2024–2026, plus the separately
// announced January 9 2025 market closure. Historical dates are isolated
// here so other collectors' calendar coverage labels do not change.
// https://ir.theice.com/press/news-details/2021/NYSE-Group-Announces-2022-2023-and-2024-Holiday-and-Early-Closings-Calendar/default.aspx
// https://ir.theice.com/press/news-details/2023/NYSE-Group-Announces-2024-2025-and-2026-Holiday-and-Early-Closings-Calendar/default.aspx
// https://ir.theice.com/press/news-details/2024/The-New-York-Stock-Exchange-Will-Close-Markets-on-January-9-to-Honor-the-Passing-of-Former-President-Jimmy-Carter-on-National-Day-of-Mourning/default.aspx
const closures:Record<string,readonly string[]>={
 "2022":["01-17","02-21","04-15","05-30","06-20","07-04","09-05","11-24","12-26"],
 "2023":["01-02","01-16","02-20","04-07","05-29","06-19","07-04","09-04","11-23","12-25"],
 "2024":["01-01","01-15","02-19","03-29","05-27","06-19","07-04","09-02","11-28","12-25"],
 "2025":["01-01","01-09","01-20","02-17","04-18","05-26","06-19","07-04","09-01","11-27","12-25"]
};
export function quantSession(day:string):boolean|null{
 const d=new Date(day+"T00:00:00Z");
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==day)return null;
 const year=day.slice(0,4);
 if(Object.hasOwn(closures,year))return ![0,6].includes(d.getUTCDay())&&!closures[year].includes(day.slice(5));
 return usEquitySessionCalendarBasis(day)==="OFFICIAL_NYSE_2026_2028"?scheduledUsEquityCloseHourET(day)!==null:null;
}
const day=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
// Only directly requested split-adjusted histories or reconciled incremental
// descendants of that same verified baseline can meet this structural gate.
export function verifiedSplitProvenance(raw:Record<string,unknown>,now:Date){
 if(raw.adjustmentRequested!=="splits"||raw.reconciliationRequired===true)return false;
 if(raw.provenance==="DIRECT_TIME_SERIES_EXPLICIT_ADJUST")return true;
 if(raw.provenance!=="VERIFIED_SPLIT_INCREMENTAL")return false;
 const baseline=typeof raw.fullReconciledAt==="string"?Date.parse(raw.fullReconciledAt):NaN;
 const acquired=typeof raw.retrievedAt==="string"?Date.parse(raw.retrievedAt):NaN;
 return Number.isFinite(baseline)&&Number.isFinite(acquired)&&baseline<=acquired&&acquired<=+now&&+now-baseline<7*86400000;
}
export function quantReadiness(history:Record<string,unknown>,now:Date){
 const expected=expectedHomeEtfSession(now);
 const rows=QUANT_UNIVERSE.map(symbol=>{
  const blockers:string[]=[];let bars=0,asOf:string|null=null,observedAt:string|null=null,windowStart:string|null=null;
  let splitRequest=false,calendarComplete=false;
  const raw=history[symbol] as Record<string,unknown>|undefined;
  if(!raw)blockers.push("MISSING_HISTORY");
  else try{
   const h=parseTwelveHistory(symbol as HistorySymbol,raw,now);
   bars=h.bars.length;asOf=h.asOf;observedAt=h.retrievedAt;
   splitRequest=verifiedSplitProvenance(raw,now);
   if(h.status!=="CURRENT"||asOf!==expected)blockers.push("NOT_CURRENT_COMPLETED_SESSION");
   // 1000 preceding sessions for BOTH the current and prior evaluated bar.
   if(bars<1002)blockers.push("INSUFFICIENT_WARMUP");
   else{
    const tail=h.bars.slice(-1002).map(b=>day(b.time)),actual=new Set(tail);
    windowStart=tail[0];let unknown=false,gapped=false;
    for(let t=Date.parse(windowStart);t<=Date.parse(tail.at(-1)!);t+=86400000){
     const d=new Date(t).toISOString().slice(0,10),isSession=quantSession(d);
     if(isSession===null)unknown=true;else if(actual.has(d)!==isSession)gapped=true;
    }
    calendarComplete=!unknown&&!gapped;
    if(unknown)blockers.push("HISTORICAL_CALENDAR_UNVERIFIED");
    if(gapped)blockers.push("GAPPED_OR_UNEXPECTED_SESSION");
   }
   if(!splitRequest)blockers.push("ADJUSTMENT_REQUEST_UNVERIFIED");
  }catch{blockers.push("INVALID_HISTORY");}
  // Request provenance is not independent adjustment/corporate-action parity.
  // Even a structurally ready record requires protocol-owner validation and
  // an actual frozen signal/ledger receipt before it counts as qualified.
  return {symbol,status:blockers.length?"UNAVAILABLE":"READY_FOR_PROTOCOL_REVIEW",bars,asOf,observedAt,windowStart,calendarComplete,splitRequest,blockers};
 });
 return {protocol:QUANT_PROTOCOL,session:expected,checkedAt:now.toISOString(),present:rows.filter(r=>r.bars>0).length,readyForReview:rows.filter(r=>!r.blockers.length).length,total:rows.length,rows,signalPresence:"UNKNOWN",ledgerMutated:false};
}
