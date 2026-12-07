const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
const ts=(v:unknown)=>typeof v==="string"?Date.parse(v):NaN;
const statuses=new Set(["ACQUIRED","UPDATED","UNCHANGED","CACHED","NOT_DUE","NO_NEW_DATA","FAILED","SIZE_LIMIT_RETAINED","NOT_APPROVED","NO_CREDENTIAL","UNAVAILABLE","NOT_RUN","CONFIGURED"]);
const state=(x:unknown)=>typeof x==="string"&&statuses.has(x)?x:"UNVERIFIED";
// An on-time *start*, not a later commit timestamp, identifies the slot.
export function scheduledSlot(startedAt:unknown,attempt:unknown,now:Date){
 const t=ts(startedAt);if(attempt!==1||!Number.isFinite(t)||t>+now)return null;
 const midnight=Date.parse(new Date(t).toISOString().slice(0,10)+"T00:00:00Z");
 const candidates=[-1,0].flatMap(d=>[1,8,15].map(h=>midnight+d*86400000+h*3600000+47*60000)).filter(s=>s<=t&&t-s<=90*60000);
 return candidates.length?new Date(Math.max(...candidates)).toISOString():null;
}
export function recordScheduledCollection(prior:unknown,event:string,now:Date,officialDue:boolean,marketDue:boolean,official:unknown,market:unknown,bulk:unknown,identity:unknown={}){
 const p=obj(prior);
 if(event!=="schedule")return p;
 const a=obj(official),b=obj(market),rows=Array.isArray(a.results)?a.results:[];
 const officialUsable=officialDue&&rows.some((r:unknown)=>["UPDATED","UNCHANGED","CACHED"].includes(obj(r).status));
 const marketUsable=marketDue&&(b.status==="ACQUIRED"||bulk==="ACQUIRED");
 const id=obj(identity),slot=scheduledSlot(id.startedAt,id.attempt,now),oldSlot=ts(p.lastScheduledSlot);const lastSlot=slot&&(!Number.isFinite(oldSlot)||Date.parse(slot)>=oldSlot)?slot:p.lastScheduledSlot??null;
 return {version:2,lastScheduledSlot:lastSlot,lastRunStartedAt:Number.isFinite(ts(id.startedAt))&&ts(id.startedAt)<=+now?id.startedAt:null,lastRunId:typeof id.runId==="string"&&/^\d{1,20}$/.test(id.runId)?id.runId:null,lastRunAttempt:Number.isSafeInteger(id.attempt)?id.attempt:null,lastScheduledCommitAt:now.toISOString(),lastOfficialAttemptAt:officialDue?now.toISOString():p.lastOfficialAttemptAt??null,lastMarketAttemptAt:marketDue?now.toISOString():p.lastMarketAttemptAt??null,lastUsableOfficialAt:officialUsable?now.toISOString():p.lastUsableOfficialAt??null,lastAcquiredMarketAt:marketUsable?now.toISOString():p.lastAcquiredMarketAt??null,marketOutcome:marketDue?state(b.status):p.marketOutcome??"NOT_RUN",bulkOutcome:marketDue?state(bulk):p.bulkOutcome??"NOT_RUN"};
}
// Three existing UTC slots. Grace is a watchdog threshold, not a promise
// about GitHub scheduling latency. Manual publications never satisfy a slot.
export function collectionWatchdog(receipt:unknown,now:Date){
 const p=obj(receipt),grace=90*60000;
 const midnight=Date.parse(now.toISOString().slice(0,10)+"T00:00:00Z");
 const slots=[-1,0].flatMap(d=>[1,8,15].map(h=>midnight+d*86400000+h*3600000+47*60000)).filter(t=>t+grace<=+now);
 const due=Math.max(...slots),last=ts(p.lastScheduledCommitAt),slot=ts(p.lastScheduledSlot);
 return {status:!Number.isFinite(last)||last>+now?"UNVERIFIED":!Number.isFinite(slot)||slot<due||slot>last?"MISSED_OR_DELAYED":"SCHEDULE_COMMIT_VERIFIED",lastScheduledSlot:Number.isFinite(slot)&&slot<=+now?p.lastScheduledSlot:null,lastRunStartedAt:p.lastRunStartedAt??null,lastRunId:p.lastRunId??null,expectedSlot:new Date(due).toISOString(),lastScheduledCommitAt:Number.isFinite(last)&&last<=+now?p.lastScheduledCommitAt:null,lastAcquiredMarketAt:p.lastAcquiredMarketAt??null,lastUsableOfficialAt:p.lastUsableOfficialAt??null,marketOutcome:p.marketOutcome??"UNVERIFIED",bulkOutcome:p.bulkOutcome??"UNVERIFIED",notice:"Schedule commit is not proof of complete or fresh source data."};
}
