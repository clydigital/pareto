// A source-dated, bounded backlog rebuilt from the persisted market observations.
type Row={symbol:string;session:string|null;historySession:string|null;basis:string;close:number|null;technicalClose?:number|null;bands:{frame:string;period:number;warmup:string;sampleCount?:number}[];dailyStochRsi:{asOf:string;d:number}|null};
type Universe={session:string|null;rows:Row[];coverage:{total:number;prices:number;stored:number;native:number}};
type Gap={symbol:string;reasons:string[];firstSeen:string;priority:number};
export function technicalBacklog(u:Universe,core:readonly string[],prior:unknown,now:Date,rawHistory:Record<string,unknown>={}){
 const date=now.toISOString(), old=(prior as any)?.gaps;
 const previous=new Map<string,Gap>(Array.isArray(old)?old.filter((g:any)=>g&&typeof g.symbol==="string"&&typeof g.firstSeen==="string"&&Number.isFinite(Date.parse(g.firstSeen))&&Date.parse(g.firstSeen)<=+now).map((g:Gap)=>[g.symbol,g]):[]);
 const coreSet=new Set(core),gaps:Gap[]=[];
 let coreReady=0;
 for(const r of u.rows){
  const native=r.basis==="NATIVE_HISTORY"&&r.session===u.session&&r.historySession===u.session;
  const pair=!!u.session&&r.session===u.session&&[20,50].every(n=>r.bands.some(b=>b.frame==="D"&&b.period===n&&b.warmup==="READY"));
  const momentum=r.dailyStochRsi?.asOf===u.session&&Number.isFinite(r.dailyStochRsi?.d);
  const price=typeof r.close==="number"&&Number.isFinite(r.close)&&r.close>0&&r.session===u.session;
  if(coreSet.has(r.symbol)&&native&&pair)coreReady++;
  const reasons:string[]=[];
  if(!price)reasons.push("GROUPED_CLOSE_MISSING");
  if(!r.historySession)reasons.push("HISTORY_MISSING");
  if(!pair){
   // A successful full-depth native request that returned fewer than 250
   // bars is not evidence of a missing collection attempt. Retain the gap,
   // but do not spend another recovery reservation on it in this session.
   const raw=rawHistory[r.symbol] as any;
   const d50=r.bands.filter(b=>b.frame==="D"&&b.period===50),d20=r.bands.filter(b=>b.frame==="D"&&b.period===20);
   const limited=native&&d20.length===1&&d20[0].warmup==="READY"&&d50.length===1&&d50[0].warmup==="SHORT_WARMUP"&&Number.isSafeInteger(d50[0].sampleCount)&&d50[0].sampleCount!>=50&&d50[0].sampleCount!<250&&raw?.provider==="Twelve Data"&&raw?.provenance==="DIRECT_TIME_SERIES_EXPLICIT_ADJUST"&&raw?.adjustmentRequested==="splits"&&raw?.payload?.meta?.symbol===r.symbol&&Number.isSafeInteger(raw?.depthRequested)&&raw.depthRequested>=250&&raw.fullReconciledAt===raw.retrievedAt&&typeof raw.retrievedAt==="string"&&Number.isFinite(Date.parse(raw.retrievedAt))&&Date.parse(raw.retrievedAt)<=+now&&raw.reconciliationRequired!==true;
   reasons.push(limited?"D50_SHORT_AFTER_FULL_REQUEST":"D20_D50_UNAVAILABLE");
  }
  // Source-basis disagreements require explicit reconciliation, not another
  // identical history acquisition. This matches the shared technical contract.
  if(native&&price&&typeof r.technicalClose==="number"&&Number.isFinite(r.technicalClose)&&r.technicalClose>0&&Math.abs(r.close!-r.technicalClose)>0.0001)reasons.push("CLOSE_BASIS_MISMATCH");
  if(!momentum)reasons.push("STOCH_RSI_UNAVAILABLE");
  if(coreSet.has(r.symbol)&&!native)reasons.push("CORE_NATIVE_REQUIRED");
  if(reasons.length)gaps.push({symbol:r.symbol,reasons,firstSeen:previous.get(r.symbol)?.firstSeen??date,priority:coreSet.has(r.symbol)?1:r.symbol.startsWith("XL")||["DIA","KRE","XBI","SLV","VGIT","IEI"].includes(r.symbol)?2:3});
 }
 gaps.sort((a,b)=>a.priority-b.priority||a.firstSeen.localeCompare(b.firstSeen)||a.symbol.localeCompare(b.symbol));
 return {version:3,session:u.session,asOf:date,...u.coverage,coreReady,coreTotal:core.length,requiredGaps:gaps.length,gaps,status:gaps.length||u.coverage.stored!==u.coverage.total?"PARTIAL":"VERIFIED"};
}
// Grouped prices have their own one-request/session collector; don't fan out
// per-symbol history repairs solely because grouped prices are absent.
export function historyBacklog(prior:unknown):Map<string,number>{
 const gaps=(prior as any)?.gaps;
 return new Map(Array.isArray(gaps)?gaps.filter((g:any)=>g&&typeof g.symbol==="string"&&[1,2,3].includes(g.priority)&&Array.isArray(g.reasons)&&g.reasons.some((s:string)=>!["GROUPED_CLOSE_MISSING","D50_SHORT_AFTER_FULL_REQUEST","CLOSE_BASIS_MISMATCH"].includes(s))).map((g:Gap)=>[g.symbol,g.priority]):[]);
}
