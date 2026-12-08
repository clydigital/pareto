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
