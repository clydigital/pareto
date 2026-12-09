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
export const COLLECTION_RECOVERY_MYT=Object.freeze(["11:18","14:13","20:13"]);
const RECOVERY={"43 0 * * *":[0,43],"18 3 * * *":[3,18],"13 6 * * *":[6,13],"13 12 * * *":[12,13]};
export function isRecoveryCron(cron){return typeof cron==="string"&&Object.hasOwn(RECOVERY,cron);}
export function recoveryTargetSlot(startedAt,attempt,now,cron){
 const t=typeof startedAt==="string"?Date.parse(startedAt):NaN;
 if(!isRecoveryCron(cron)||attempt!==1||!Number.isFinite(t)||!Number.isFinite(now)||t>now)return null;
 const [h,m]=RECOVERY[cron],d=midnight(t);
 const candidates=[-1,0].map(n=>slot(d+n*day,h,m)).filter(x=>x<=t&&t-x<=120*minute);
 if(!candidates.length)return null;
 const target=Math.max(...candidates)-103*minute;
 return target>=CUTOVER&&isCollectionSlot(target)?new Date(target).toISOString():null;
}
export function collectionRecoveryDecision(check,target,now,expectedSession){
 const t=typeof target==="string"?Date.parse(target):NaN,r=check?.recovery;
 if(!isCollectionSlot(t)||!Number.isFinite(now)||t>now||check?.status!=="CONNECTED"||r?.version!==1)return "UNVERIFIED";
 const dates=[r.marketAcquiredAt,r.bulkAcquiredAt,r.lastAcquiredMarketAt,r.lastRecoveryTarget];
 // Invalid or future provenance must fail closed; null means no receipt.
 if(dates.some(x=>x!==null&&x!==undefined&&(typeof x!=="string"||!Number.isFinite(Date.parse(x))||Date.parse(x)>now)))return "UNVERIFIED";
 if(typeof r.lastRecoveryTarget==="string"&&Date.parse(r.lastRecoveryTarget)>=t)return "RECOVERY_ALREADY_COMMITTED";
 const tech=r.technical;
 if(typeof expectedSession==="string"&&tech?.version===1){
  const at=Date.parse(tech.asOf);
  if(!Number.isFinite(at)||at>now||!/^\d{4}-\d{2}-\d{2}$/.test(tech.session)||!Number.isSafeInteger(tech.coreReady)||tech.coreReady<0||tech.coreReady>4||tech.coreTotal!==4)return "UNVERIFIED";
  if(tech.session!==expectedSession||tech.coreReady<4)return "RECOVER";
 }
 if(dates.slice(0,3).some(x=>typeof x==="string"&&Date.parse(x)>=t))return "ACQUISITION_ALREADY_RECORDED";
 return "RECOVER";
}
