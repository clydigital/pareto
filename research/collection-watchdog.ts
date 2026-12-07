const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
const ts=(v:unknown)=>typeof v==="string"?Date.parse(v):NaN;
const statuses=new Set(["ACQUIRED","UPDATED","UNCHANGED","CACHED","NOT_DUE","NO_NEW_DATA","FAILED","SIZE_LIMIT_RETAINED","NOT_APPROVED","NO_CREDENTIAL","UNAVAILABLE","NOT_RUN","CONFIGURED"]);
const state=(x:unknown)=>typeof x==="string"&&statuses.has(x)?x:"UNVERIFIED";
// The distinct GitHub schedule trigger identifies the hour. Attribute only
// within six hours of that trigger; longer delays remain ambiguous/unverified.
// Legacy combined cron is deliberately limited to the original 90-minute window.
export function scheduledSlot(startedAt:unknown,attempt:unknown,now:Date,cron?:unknown){
 const t=ts(startedAt);if(attempt!==1||!Number.isFinite(t)||t>+now)return null;
 const midnight=Date.parse(new Date(t).toISOString().slice(0,10)+"T00:00:00Z");
 const match=typeof cron==="string"?/^47 (1|8|15) \* \* \*$/.exec(cron):null;
 if(cron!==undefined&&cron!==null&&cron!==""&&!match&&cron!=="47 1,8,15 * * *")return null;
 const hours=match?[Number(match[1])]:[1,8,15],maxAge=(match?360:90)*60000;
 const candidates=[-1,0].flatMap(d=>hours.map(h=>midnight+d*86400000+h*3600000+47*60000)).filter(s=>s<=t&&t-s<=maxAge);
 return candidates.length?new Date(Math.max(...candidates)).toISOString():null;
}
export function recordScheduledCollection(prior:unknown,event:string,now:Date,officialDue:boolean,marketDue:boolean,official:unknown,market:unknown,bulk:unknown,identity:unknown={}){
 const p=obj(prior);
 if(event!=="schedule")return p;
 const a=obj(official),b=obj(market),rows=Array.isArray(a.results)?a.results:[];
 const officialUsable=officialDue&&rows.some((r:unknown)=>["UPDATED","UNCHANGED","CACHED"].includes(obj(r).status));
 const marketUsable=marketDue&&(b.status==="ACQUIRED"||bulk==="ACQUIRED");
 const id=obj(identity),slot=scheduledSlot(id.startedAt,id.attempt,now,id.cron),oldSlot=ts(p.lastScheduledSlot);const lastSlot=slot&&(!Number.isFinite(oldSlot)||Date.parse(slot)>=oldSlot)?slot:p.lastScheduledSlot??null;
 const advances=slot!==null&&(!Number.isFinite(oldSlot)||Date.parse(slot)>=oldSlot); const slotDelay=advances?Math.floor((ts(id.startedAt)-Date.parse(slot!))/60000):p.lastSlotDelayMinutes??null;
 return {version:3,lastScheduledSlot:lastSlot,lastSlotDelayMinutes:slotDelay,lastRunStartedAt:Number.isFinite(ts(id.startedAt))&&ts(id.startedAt)<=+now?id.startedAt:null,lastRunId:typeof id.runId==="string"&&/^\d{1,20}$/.test(id.runId)?id.runId:null,lastRunAttempt:Number.isSafeInteger(id.attempt)?id.attempt:null,lastScheduledCommitAt:now.toISOString(),lastOfficialAttemptAt:officialDue?now.toISOString():p.lastOfficialAttemptAt??null,lastMarketAttemptAt:marketDue?now.toISOString():p.lastMarketAttemptAt??null,lastUsableOfficialAt:officialUsable?now.toISOString():p.lastUsableOfficialAt??null,lastAcquiredMarketAt:marketUsable?now.toISOString():p.lastAcquiredMarketAt??null,marketOutcome:marketDue?state(b.status):p.marketOutcome??"NOT_RUN",bulkOutcome:marketDue?state(bulk):p.bulkOutcome??"NOT_RUN"};
}
// Three existing UTC slots. Grace is a watchdog threshold, not a promise
// about GitHub scheduling latency. Manual publications never satisfy a slot.
export function collectionWatchdog(receipt:unknown,now:Date){
 const p=obj(receipt),grace=90*60000;
 const midnight=Date.parse(now.toISOString().slice(0,10)+"T00:00:00Z");
 const slots=[-1,0].flatMap(d=>[1,8,15].map(h=>midnight+d*86400000+h*3600000+47*60000)).filter(t=>t+grace<=+now);
 const due=Math.max(...slots),last=ts(p.lastScheduledCommitAt),slot=ts(p.lastScheduledSlot);
 return {status:!Number.isFinite(last)||last>+now?"UNVERIFIED":!Number.isFinite(slot)||slot<due||slot>last?"MISSED_OR_DELAYED":"SCHEDULE_COMMIT_VERIFIED",lastScheduledSlot:Number.isFinite(slot)&&slot<=+now?p.lastScheduledSlot:null,lastSlotDelayMinutes:Number.isSafeInteger(p.lastSlotDelayMinutes)&&p.lastSlotDelayMinutes>=0?p.lastSlotDelayMinutes:null,lastRunStartedAt:p.lastRunStartedAt??null,lastRunId:p.lastRunId??null,expectedSlot:new Date(due).toISOString(),lastScheduledCommitAt:Number.isFinite(last)&&last<=+now?p.lastScheduledCommitAt:null,lastAcquiredMarketAt:p.lastAcquiredMarketAt??null,lastUsableOfficialAt:p.lastUsableOfficialAt??null,marketOutcome:p.marketOutcome??"UNVERIFIED",bulkOutcome:p.bulkOutcome??"UNVERIFIED",notice:"Schedule commit is not proof of complete or fresh source data."};
}
