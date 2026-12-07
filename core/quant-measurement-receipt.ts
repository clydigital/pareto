import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import type {HistorySymbol} from "../collectors/us-etf-history.ts";
import {quantReadiness,quantSession} from "./quant-readiness.ts";
import {measureFrozenReentry} from "./quant-frozen-measurement.ts";

// Existing owner-only readiness receipt; no new acquisition or ledger writer.
// Numerical candidates are not qualified signal/no-signal observations.
// Even a fully known retained calendar does not establish canonical seed
// provenance or independent corporate-action parity.
export function quantMeasurementReceipt(history:Record<string,unknown>,now:Date){
 const readiness=quantReadiness(history,now);
 const rows=readiness.rows.map(row=>{
  if(row.status!=="READY_FOR_PROTOCOL_REVIEW")return {...row,measurementStatus:"NOT_MEASURED" as const,measurementBlockers:[...row.blockers],measurement:null};
  try{
   const h=parseTwelveHistory(row.symbol as HistorySymbol,history[row.symbol],now);
   const dates=h.bars.map(b=>new Date(b.time*1000).toISOString().slice(0,10)),actual=new Set(dates);
   let unknown=false,gapped=false;
   for(let t=Date.parse(dates[0]);t<=Date.parse(dates.at(-1)!);t+=86400000){
    const d=new Date(t).toISOString().slice(0,10),session=quantSession(d);
    if(session===null)unknown=true;else if(actual.has(d)!==session)gapped=true;
   }
   if(gapped)return {...row,measurementStatus:"NOT_MEASURED" as const,measurementBlockers:["FULL_RETAINED_SEED_CALENDAR_GAPPED"],measurement:null};
   const m=measureFrozenReentry(h.bars.map(b=>b.close));
   if(!m)return {...row,measurementStatus:"NOT_MEASURED" as const,measurementBlockers:["NUMERICAL_MEASUREMENT_UNAVAILABLE"],measurement:null};
   return {...row,measurementStatus:"MEASURED_UNQUALIFIED" as const,measurementBlockers:[...(unknown?["FULL_RETAINED_SEED_CALENDAR_UNVERIFIED"]:[]),"CANONICAL_SEED_AND_CORPORATE_ACTION_PARITY_REVIEW_REQUIRED"],
    measurement:{...m,seedStart:dates[0],priorSession:dates.at(-2),session:h.asOf,observedAt:h.retrievedAt,sourceUrl:h.sourceUrl,retainedCalendar:unknown?"UNVERIFIED":"COMPLETE"}};
  }catch{return {...row,measurementStatus:"NOT_MEASURED" as const,measurementBlockers:["MEASUREMENT_INPUT_UNAVAILABLE"],measurement:null};}
 });
 return {...readiness,rows,measuredUnqualified:rows.filter(r=>r.measurementStatus==="MEASURED_UNQUALIFIED").length,qualified:0,signalPresence:"UNKNOWN",ledgerMutated:false};
}
