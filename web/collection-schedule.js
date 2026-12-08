// Single source of truth for scheduled UTC slot identities and browser age checks.
export const COLLECTION_SCHEDULE_MYT=Object.freeze(["07:00","12:30","18:30"]);
const LEGACY=[[1,47],[8,47],[15,47]],CURRENT=[[23,0],[4,30],[10,30]];
// The first intended new collection is 8 Dec 12:30 MYT. Historical receipts
// retain their original slot; a missed new slot is not credited by a legacy run.
const CUTOVER=Date.parse("2026-12-08T04:30:00Z");
const minute=60000,day=86400000;
const midnight=t=>Math.floor(t/day)*day;
const slot=(d,h,m)=>d+h*3600000+m*minute;
const valid=(t,legacy)=>legacy?t<CUTOVER:t>=CUTOVER;
const slots=(d,legacy)=>(legacy?LEGACY:CURRENT).map(([h,m])=>slot(d,h,m)).filter(t=>valid(t,legacy));
export function expectedCollectionSlot(now){
 if(!Number.isFinite(now))return NaN;
 const d=midnight(now);
 return Math.max(...[-1,0].flatMap(n=>[...slots(d+n*day,true),...slots(d+n*day,false)]).filter(t=>t+90*minute<=now));
}
export function isCollectionSlot(t){
 return Number.isFinite(t)&&slots(midnight(t),t<CUTOVER).includes(t);
}
export function identifyCollectionSlot(startedAt,attempt,now,cron){
 const t=typeof startedAt==="string"?Date.parse(startedAt):NaN;
 if(attempt!==1||!Number.isFinite(t)||!Number.isFinite(now)||t>now)return null;
 const old=LEGACY.find(([h,m])=>cron===m+" "+h+" * * *");
 const current=CURRENT.find(([h,m])=>cron===m+" "+h+" * * *");
 const ambiguous=cron===undefined||cron===null||cron===""||cron==="47 1,8,15 * * *";
 // No inference of new-slot identity when GitHub does not supply its trigger.
 if(!old&&!current&&!ambiguous)return null;
 if(ambiguous&&t>=CUTOVER)return null;
 const legacy=!current, candidates=current?[current]:old?[old]:LEGACY;
 const maxAge=(old||current?360:90)*minute,d=midnight(t);
 const found=[-1,0].flatMap(n=>candidates.map(([h,m])=>slot(d+n*day,h,m))).filter(s=>valid(s,legacy)&&s<=t&&t-s<=maxAge);
 return found.length?new Date(Math.max(...found)).toISOString():null;
}

// Three conditional recovery checks, deliberately off the hour. A recovery
// commit is never credited as a primary scheduled occurrence.
export const COLLECTION_RECOVERY_MYT=Object.freeze(["08:43","14:13","20:13"]);
const RECOVERY={"43 0 * * *":[0,43],"13 6 * * *":[6,13],"13 12 * * *":[12,13]};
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
export function collectionRecoveryDecision(check,target,now){
 const t=typeof target==="string"?Date.parse(target):NaN,r=check?.recovery;
 if(!isCollectionSlot(t)||!Number.isFinite(now)||t>now||check?.status!=="CONNECTED"||r?.version!==1)return "UNVERIFIED";
 const dates=[r.marketAcquiredAt,r.bulkAcquiredAt,r.lastAcquiredMarketAt,r.lastRecoveryTarget];
 // Invalid or future provenance must fail closed; null means no receipt.
 if(dates.some(x=>x!==null&&x!==undefined&&(typeof x!=="string"||!Number.isFinite(Date.parse(x))||Date.parse(x)>now)))return "UNVERIFIED";
 if(dates.slice(0,3).some(x=>typeof x==="string"&&Date.parse(x)>=t))return "ACQUISITION_ALREADY_RECORDED";
 if(typeof r.lastRecoveryTarget==="string"&&Date.parse(r.lastRecoveryTarget)>=t)return "RECOVERY_ALREADY_COMMITTED";
 return "RECOVER";
}
