import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import type {HistorySymbol} from "../collectors/us-etf-history.ts";
import {quantReadiness,QUANT_PROTOCOL} from "./quant-readiness.ts";
import {measureFrozenReentry} from "./quant-frozen-measurement.ts";

// Owner-private diagnostic only, from the existing cache. The numerical
// kernel uses the first retained close; this is not proof of the complete
// canonical seed, cross-provider corporate-action parity or qualification.
export function quantCacheMeasurement(history:Record<string,unknown>,now:Date,readiness=quantReadiness(history,now)){
 const rows=readiness.rows.map(r=>{
  const base={symbol:r.symbol,asOf:r.asOf,observedAt:r.observedAt};
  if(r.status!=="READY_FOR_PROTOCOL_REVIEW")return {...base,status:"UNAVAILABLE",blockers:r.blockers,measurement:null};
  try{
   const h=parseTwelveHistory(r.symbol as HistorySymbol,history[r.symbol],now);
   if(h.status!=="CURRENT"||h.asOf!==readiness.session||h.asOf!==r.asOf||h.retrievedAt!==r.observedAt||h.bars.length!==r.bars)throw Error("Receipt mismatch");
   const m=measureFrozenReentry(h.bars.map(b=>b.close));
   if(!m)throw Error("Measurement unavailable");
   return {...base,status:"MEASURED_UNQUALIFIED",seedStart:new Date(h.bars[0].time*1000).toISOString().slice(0,10),blockers:["CANONICAL_SEED_NOT_INDEPENDENTLY_VERIFIED","CORPORATE_ACTION_PARITY_NOT_INDEPENDENTLY_VERIFIED"],measurement:m};
  }catch{return {...base,status:"UNAVAILABLE",blockers:["MEASUREMENT_INPUT_OR_KERNEL_UNAVAILABLE"],measurement:null};}
 });
 return {protocol:QUANT_PROTOCOL,session:readiness.session,checkedAt:now.toISOString(),scope:"OWNER_PRIVATE_MEASUREMENT_ONLY",total:rows.length,measured:rows.filter(r=>r.status==="MEASURED_UNQUALIFIED").length,qualified:0,signalPresence:"UNKNOWN",ledgerMutated:false,rows};
}
