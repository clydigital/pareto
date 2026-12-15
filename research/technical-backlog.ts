// A source-dated, bounded backlog rebuilt from the persisted market observations.
type Row={symbol:string;session:string|null;historySession:string|null;basis:string;close:number|null;bands:{frame:string;period:number;warmup:string}[];dailyStochRsi:{asOf:string;d:number}|null};
type Universe={session:string|null;rows:Row[];coverage:{total:number;prices:number;stored:number;native:number}};
type Gap={symbol:string;reasons:string[];firstSeen:string;priority:number};
export function technicalBacklog(u:Universe,core:readonly string[],prior:unknown,now:Date){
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
  if(!pair)reasons.push("D20_D50_UNAVAILABLE");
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
 return new Map(Array.isArray(gaps)?gaps.filter((g:any)=>g&&typeof g.symbol==="string"&&[1,2,3].includes(g.priority)&&Array.isArray(g.reasons)&&g.reasons.some((s:string)=>s!=="GROUPED_CLOSE_MISSING")).map((g:Gap)=>[g.symbol,g.priority]):[]);
}
