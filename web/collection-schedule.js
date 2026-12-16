// Single source of truth for UTC slot identities and browser age checks.
export const COLLECTION_SCHEDULE_MYT=Object.freeze(["09:35","12:30","18:30"]);
const LEGACY=[[1,47],[8,47],[15,47]],PREVIOUS=[[23,0],[4,30],[10,30]],CURRENT=[[1,35],[4,30],[10,30]];
// Preserve original historical slot identities. Retire the former overnight
// trigger before 10 Dec MYT; the first new morning slot is 10 Dec 09:35.
const CUTOVER=Date.parse("2026-12-08T04:30:00Z");
const PROVIDER_CUTOVER=Date.parse("2026-12-09T23:00:00Z");
const ERAS=[{slots:LEGACY,from:-Infinity,to:CUTOVER},{slots:PREVIOUS,from:CUTOVER,to:PROVIDER_CUTOVER},{slots:CURRENT,from:PROVIDER_CUTOVER,to:Infinity}];
const minute=60000,day=86400000;
const midnight=t=>Math.floor(t/day)*day;
const slot=(d,h,m)=>d+h*3600000+m*minute;
const valid=(t,era)=>t>=era.from&&t<era.to;
const slots=(d)=>ERAS.flatMap(e=>e.slots.map(([h,m])=>slot(d,h,m)).filter(t=>valid(t,e)));
export function expectedCollectionSlot(now){
 if(!Number.isFinite(now))return NaN;
 const d=midnight(now);
 return Math.max(...[-1,0].flatMap(n=>slots(d+n*day)).filter(t=>t+90*minute<=now));
}
export function isCollectionSlot(t){
 return Number.isFinite(t)&&slots(midnight(t)).includes(t);
}
export function identifyCollectionSlot(startedAt,attempt,now,cron){
 const t=typeof startedAt==="string"?Date.parse(startedAt):NaN;
 if(attempt!==1||!Number.isFinite(t)||!Number.isFinite(now)||t>now)return null;
 const ambiguous=cron===undefined||cron===null||cron===""||cron==="47 1,8,15 * * *";
 // Historical combined trigger only; no inference of modern slot identity.
 if(ambiguous&&t>=CUTOVER)return null;
 const d=midnight(t),maxAge=(ambiguous?90:360)*minute;
 const found=ERAS.flatMap(e=>e.slots.filter(([h,m])=>ambiguous?e.from===-Infinity:cron===m+" "+h+" * * *").flatMap(([h,m])=>[-1,0].map(n=>slot(d+n*day,h,m))).filter(x=>valid(x,e)&&x<=t&&t-x<=maxAge));
 return found.length?new Date(Math.max(...found)).toISOString():null;
}

// Conditional recovery retains exact historical identity and never counts as primary.
export const COLLECTION_RECOVERY_MYT=Object.freeze(["10:18","14:13","20:13"]);
const RECOVERY={"43 0 * * *":[0,43,103],"18 3 * * *":[3,18,103],"18 2 * * *":[2,18,43],"13 6 * * *":[6,13,103],"13 12 * * *":[12,13,103]};
export function isRecoveryCron(cron){return typeof cron==="string"&&Object.hasOwn(RECOVERY,cron);}
export function recoveryTargetSlot(startedAt,attempt,now,cron){
 const t=typeof startedAt==="string"?Date.parse(startedAt):NaN;
 if(!isRecoveryCron(cron)||attempt!==1||!Number.isFinite(t)||!Number.isFinite(now)||t>now)return null;
 const [h,m,offset]=RECOVERY[cron],d=midnight(t);
 const candidates=[-1,0].map(n=>slot(d+n*day,h,m)).filter(x=>x<=t&&t-x<=120*minute);
 if(!candidates.length)return null;
 const target=Math.max(...candidates)-offset*minute;
 return target>=CUTOVER&&isCollectionSlot(target)?new Date(target).toISOString():null;
}
// A queued recovery can start many hours late. Do not certify its old cron as
// a primary run; instead conditionally repair the latest eligible current-day
// slot, with the same private preflight, lease and provider limits.
export function delayedRecoveryTarget(startedAt,attempt,now,cron){
 const t=typeof startedAt==="string"?Date.parse(startedAt):NaN;
 if(!isRecoveryCron(cron)||attempt!==1||!Number.isFinite(t)||!Number.isFinite(now)||t>now||t<PROVIDER_CUTOVER)return null;
 const candidates=slots(midnight(t)).filter(x=>{
  const morning=new Date(x).getUTCHours()===1;
  return x+(morning?43:103)*minute<=t;
 });
 return candidates.length?new Date(Math.max(...candidates)).toISOString():null;
}
// A very late primary trigger is not a current primary slot. Reuse its
// existing invocation as conditional recovery of the latest eligible slot,
// never inventing the old trigger's scheduled timestamp or advancing primary health.
export function latePrimaryRecoveryTarget(startedAt,attempt,now,cron){
 const t=typeof startedAt==="string"?Date.parse(startedAt):NaN;
 if(attempt!==1||!Number.isFinite(t)||!Number.isFinite(now)||t>now||t<PROVIDER_CUTOVER||!CURRENT.some(([h,m])=>cron===m+" "+h+" * * *")||identifyCollectionSlot(startedAt,attempt,now,cron)!==null)return null;
 const candidates=slots(midnight(t)).filter(x=>x+(new Date(x).getUTCHours()===1?43:103)*minute<=t);
 return candidates.length?new Date(Math.max(...candidates)).toISOString():null;
}
export function collectionRecoveryDecision(check,target,now,expectedSession){
 const t=typeof target==="string"?Date.parse(target):NaN,r=check?.recovery;
 if(!isCollectionSlot(t)||!Number.isFinite(now)||t>now||check?.status!=="CONNECTED"||r?.version!==1)return "UNVERIFIED";
 const dates=[r.marketAcquiredAt,r.bulkAcquiredAt,r.lastAcquiredMarketAt,r.lastRecoveryTarget];
 // Invalid or future provenance must fail closed; null means no receipt.
 if(dates.some(x=>x!==null&&x!==undefined&&(typeof x!=="string"||!Number.isFinite(Date.parse(x))||Date.parse(x)>now)))return "UNVERIFIED";
 // A recovery receipt proves an attempt, not completeness. The existing DB lease and
 // provider cooldowns gate further attempts; a verified complete session stops them.
 const attempted=typeof r.lastRecoveryTarget==="string"&&Date.parse(r.lastRecoveryTarget)>=t;
 // A quote or grouped-close acquisition does not establish EMA readiness.
 if(expectedSession!==undefined){
  if(typeof expectedSession!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(expectedSession))return "UNVERIFIED";
  const h=r.technicalRefresh;
  if(h==null)return "RECOVER";
  if(![1,2,3].includes(h.version)||!Number.isFinite(Date.parse(h.asOf))||Date.parse(h.asOf)>now||![h.prices,h.total,h.stored,h.native,h.coreReady,h.coreTotal].every(v=>Number.isSafeInteger(v)&&v>=0)||h.total<1||h.coreTotal!==(h.version>=2?10:4)||h.prices>h.total||h.stored>h.total||h.native>h.total||h.coreReady>h.coreTotal||h.coreReady>h.native)return "UNVERIFIED";
  // v2 explicitly certifies all ten native core D20/D50 pairs. Broader
  // coverage remains visible, but is not the target of bounded daily repair.
  if(h.version===3&&(!Number.isSafeInteger(h.requiredGaps)||h.requiredGaps<0||h.requiredGaps>h.total))return "UNVERIFIED";
  // A documented non-retryable gap is still PARTIAL, not complete. Only
  // suppress a recovery reservation when every gap is explicitly classified,
  // and the current session, full price/storage and core coverage checks pass.
  if(h.version===3&&h.session===expectedSession&&h.prices===h.total&&h.stored===h.total&&h.coreReady===h.coreTotal&&h.requiredGaps>0&&Array.isArray(h.gaps)&&h.gaps.length===h.requiredGaps&&new Set(h.gaps.map(g=>g?.symbol)).size===h.requiredGaps&&h.gaps.every(g=>typeof g?.symbol==="string"&&/^[A-Z][A-Z0-9.-]{0,15}$/.test(g.symbol)&&Array.isArray(g.reasons)&&g.reasons.length>0&&g.reasons.every(reason=>["D50_SHORT_AFTER_FULL_REQUEST","CLOSE_BASIS_MISMATCH"].includes(reason))))return "NO_ACTIONABLE_HISTORY_GAPS";
  return h.session===expectedSession&&h.prices===h.total&&(h.version>=2||h.native===h.total)&&h.coreReady===h.coreTotal&&(h.version!==3||h.requiredGaps===0&&h.stored===h.total)?"ACQUISITION_ALREADY_RECORDED":"RECOVER";
 }
 if(attempted)return "RECOVERY_ALREADY_COMMITTED"; // legacy callers without a session
 if(dates.slice(0,3).some(x=>typeof x==="string"&&Date.parse(x)>=t))return "ACQUISITION_ALREADY_RECORDED";
 return "RECOVER";
}
