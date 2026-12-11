import {expectedCollectionSlot,identifyCollectionSlot,isCollectionSlot} from "../web/collection-schedule.js";
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
const ts=(v:unknown)=>typeof v==="string"?Date.parse(v):NaN;
const statuses=new Set(["ACQUIRED","UPDATED","UNCHANGED","CACHED","NOT_DUE","NO_NEW_DATA","FAILED","SIZE_LIMIT_RETAINED","NOT_APPROVED","NO_CREDENTIAL","UNAVAILABLE","NOT_RUN","CONFIGURED"]);
const state=(x:unknown)=>typeof x==="string"&&statuses.has(x)?x:"UNVERIFIED";
// Recovery receipt is operational only and never advances the primary slot.
const recoveryFields=(p:Record<string,any>)=>Object.fromEntries(["lastRecoveryTarget","lastRecoveryCommitAt","lastRecoveryRunId","lastRecoveryMarketOutcome","lastRecoveryBulkOutcome","lastRecoveryCheckTarget","lastRecoveryCheckAt","lastRecoveryCheckOutcome"].filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]));
export function recordRecoveryCollection(prior:unknown,target:string,now:Date,market:unknown,bulk:unknown,runId:unknown,marketAttempted=true){
 const p=obj(prior),t=ts(target);
 if(!isCollectionSlot(t)||t>+now||ts(p.lastRecoveryTarget)>t||ts(p.lastRecoveryCheckTarget)>t)return p;
 // A committed official-only or no-request recovery must not consume the
 // market-repair slot. Keep its separate check receipt, not a market claim.
 const checked={...p,lastRecoveryCheckTarget:target,lastRecoveryCheckAt:now.toISOString(),lastRecoveryCheckOutcome:marketAttempted?"MARKET_ATTEMPTED":"MARKET_NOT_ATTEMPTED"};
 if(!marketAttempted)return checked;
 return {...checked,lastRecoveryTarget:target,lastRecoveryCommitAt:now.toISOString(),lastRecoveryRunId:typeof runId==="string"&&/^\d{1,20}$/.test(runId)?runId:null,lastRecoveryMarketOutcome:state(obj(market).status),lastRecoveryBulkOutcome:state(bulk)};
}
export function scheduledSlot(startedAt:unknown,attempt:unknown,now:Date,cron?:unknown){return identifyCollectionSlot(startedAt,attempt,+now,cron);}
export function recordScheduledCollection(prior:unknown,event:string,now:Date,officialDue:boolean,marketDue:boolean,official:unknown,market:unknown,bulk:unknown,identity:unknown={}){
 const p=obj(prior);
 if(event!=="schedule")return p;
 const a=obj(official),b=obj(market),rows=Array.isArray(a.results)?a.results:[];
 const officialUsable=officialDue&&rows.some((r:unknown)=>["UPDATED","UNCHANGED","CACHED"].includes(obj(r).status));
 const marketUsable=marketDue&&(b.status==="ACQUIRED"||bulk==="ACQUIRED");
 const id=obj(identity),slot=scheduledSlot(id.startedAt,id.attempt,now,id.cron),oldSlot=ts(p.lastScheduledSlot);const lastSlot=slot&&(!Number.isFinite(oldSlot)||Date.parse(slot)>=oldSlot)?slot:p.lastScheduledSlot??null;
 const advances=slot!==null&&(!Number.isFinite(oldSlot)||Date.parse(slot)>=oldSlot); const slotDelay=advances?Math.floor((ts(id.startedAt)-Date.parse(slot!))/60000):p.lastSlotDelayMinutes??null;
 return {...recoveryFields(p),version:3,lastScheduledSlot:lastSlot,lastSlotDelayMinutes:slotDelay,lastRunStartedAt:Number.isFinite(ts(id.startedAt))&&ts(id.startedAt)<=+now?id.startedAt:null,lastRunId:typeof id.runId==="string"&&/^\d{1,20}$/.test(id.runId)?id.runId:null,lastRunAttempt:Number.isSafeInteger(id.attempt)?id.attempt:null,lastScheduledCommitAt:now.toISOString(),lastOfficialAttemptAt:officialDue?now.toISOString():p.lastOfficialAttemptAt??null,lastMarketAttemptAt:marketDue?now.toISOString():p.lastMarketAttemptAt??null,lastUsableOfficialAt:officialUsable?now.toISOString():p.lastUsableOfficialAt??null,lastAcquiredMarketAt:marketUsable?now.toISOString():p.lastAcquiredMarketAt??null,marketOutcome:marketDue?state(b.status):p.marketOutcome??"NOT_RUN",bulkOutcome:marketDue?state(bulk):p.bulkOutcome??"NOT_RUN"};
}
// Three existing UTC slots. Grace is a watchdog threshold, not a promise
// about GitHub scheduling latency. Manual publications never satisfy a slot.
export function collectionWatchdog(receipt:unknown,now:Date){
 const p=obj(receipt),due=expectedCollectionSlot(+now),last=ts(p.lastScheduledCommitAt),slot=ts(p.lastScheduledSlot);
 return {...recoveryFields(p),status:!Number.isFinite(last)||last>+now?"UNVERIFIED":!isCollectionSlot(slot)||slot<due||slot>last?"MISSED_OR_DELAYED":"SCHEDULE_COMMIT_VERIFIED",lastScheduledSlot:Number.isFinite(slot)&&slot<=+now?p.lastScheduledSlot:null,lastSlotDelayMinutes:Number.isSafeInteger(p.lastSlotDelayMinutes)&&p.lastSlotDelayMinutes>=0?p.lastSlotDelayMinutes:null,lastRunStartedAt:p.lastRunStartedAt??null,lastRunId:p.lastRunId??null,expectedSlot:new Date(due).toISOString(),lastScheduledCommitAt:Number.isFinite(last)&&last<=+now?p.lastScheduledCommitAt:null,lastAcquiredMarketAt:p.lastAcquiredMarketAt??null,lastUsableOfficialAt:p.lastUsableOfficialAt??null,marketOutcome:p.marketOutcome??"UNVERIFIED",bulkOutcome:p.bulkOutcome??"UNVERIFIED",notice:"Schedule commit is not proof of complete or fresh source data."};
}
