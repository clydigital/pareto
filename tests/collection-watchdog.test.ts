import test from "node:test";import assert from "node:assert/strict";
import {recordScheduledCollection,collectionWatchdog} from "../research/collection-watchdog.ts";
const at=new Date("2026-12-07T02:00:00Z");
const official={results:[{id:"rates",status:"CACHED"}]},market={status:"ACQUIRED"};
test("manual writes never certify scheduled acquisition",()=>{
 const a=recordScheduledCollection({},"schedule",at,true,true,official,market,"NOT_DUE",{startedAt:at.toISOString(),attempt:1,runId:"123"});
 const later=new Date("2026-12-07T10:18:00Z");
 assert.deepEqual(recordScheduledCollection(a,"push",later,true,true,official,market,"ACQUIRED"),a);
 assert.equal(collectionWatchdog(a,later).status,"MISSED_OR_DELAYED");
 assert.equal(collectionWatchdog(a,new Date("2026-12-07T08:55:00Z")).status,"SCHEDULE_COMMIT_VERIFIED");
 assert.equal(collectionWatchdog({},later).status,"UNVERIFIED");
});
test("failed source refresh does not advance successful acquisition timestamp",()=>{
 const a=recordScheduledCollection({},"schedule",at,true,true,official,market,"NOT_DUE",{startedAt:at.toISOString(),attempt:1,runId:"123"});
 const later=new Date("2026-12-07T08:55:00Z");
 const b=recordScheduledCollection(a,"schedule",later,true,true,{results:[{id:"rates",status:"FAILED"}]},{status:"NO_NEW_DATA"},"UNAVAILABLE",{startedAt:later.toISOString(),attempt:1,runId:"124"});
 assert.equal(b.lastAcquiredMarketAt,at.toISOString());assert.equal(b.lastUsableOfficialAt,at.toISOString());
 assert.equal(b.lastScheduledCommitAt,later.toISOString());assert.equal(b.marketOutcome,"NO_NEW_DATA");
});

test("late commit and rerun cannot masquerade as the next scheduled slot",()=>{const a=recordScheduledCollection({},"schedule",new Date("2026-12-07T09:00:00Z"),true,true,official,market,"ACQUIRED",{startedAt:at.toISOString(),attempt:1,runId:"123"});assert.equal(a.lastScheduledSlot,"2026-12-07T01:47:00.000Z");assert.equal(collectionWatchdog(a,new Date("2026-12-07T10:18:00Z")).status,"MISSED_OR_DELAYED");const b=recordScheduledCollection(a,"schedule",new Date("2026-12-07T09:10:00Z"),true,true,official,market,"ACQUIRED",{startedAt:"2026-12-07T09:00:00Z",attempt:2,runId:"123"});assert.equal(b.lastScheduledSlot,a.lastScheduledSlot);});


test("107-minute delayed run preserves its trigger identity without satisfying a later slot",()=>{const late=new Date("2026-12-07T10:35:17Z"),id={startedAt:"2026-12-07T10:34:24Z",attempt:1,runId:"47801473171",cron:"47 8 * * *"};const r=recordScheduledCollection({},"schedule",late,true,true,official,market,"NOT_DUE",id);assert.equal(r.lastScheduledSlot,"2026-12-07T08:47:00.000Z");assert.equal(r.lastSlotDelayMinutes,107);assert.equal(collectionWatchdog(r,late).status,"SCHEDULE_COMMIT_VERIFIED");assert.equal(collectionWatchdog(r,late).lastSlotDelayMinutes,107);assert.equal(collectionWatchdog(r,new Date("2026-12-07T17:18:00Z")).status,"MISSED_OR_DELAYED");const ambiguous=recordScheduledCollection({},"schedule",late,true,true,official,market,"NOT_DUE",{...id,cron:"47 1,8,15 * * *"});assert.equal(ambiguous.lastScheduledSlot,null);const wrongDay=recordScheduledCollection({},"schedule",late,true,true,official,market,"NOT_DUE",{...id,cron:"47 15 * * *"});assert.equal(wrongDay.lastScheduledSlot,null);assert.deepEqual(recordScheduledCollection(r,"workflow_dispatch",late,true,true,official,market,"NOT_DUE",id),r);});


test("new schedule preserves historical attribution and uses exact distinct UTC triggers",()=>{
 const time=new Date("2026-12-08T06:17:00Z");
 const r=recordScheduledCollection({},"schedule",time,true,true,official,market,"ACQUIRED",{startedAt:time.toISOString(),attempt:1,cron:"30 4 * * *",runId:"123"});
 assert.equal(r.lastScheduledSlot,"2026-12-08T04:30:00.000Z");
 assert.equal(r.lastSlotDelayMinutes,107);
 assert.equal(collectionWatchdog(r,time).status,"SCHEDULE_COMMIT_VERIFIED");
 assert.equal(collectionWatchdog(r,new Date("2026-12-08T12:01:00Z")).status,"MISSED_OR_DELAYED");
 const missing=recordScheduledCollection({},"schedule",time,true,true,official,market,"NOT_DUE",{startedAt:time.toISOString(),attempt:1});
 assert.equal(missing.lastScheduledSlot,null);
 const old=recordScheduledCollection({},"schedule",new Date("2026-12-08T09:00:00Z"),true,true,official,market,"NOT_DUE",{startedAt:"2026-12-08T09:00:00Z",attempt:1,cron:"47 8 * * *"});
 assert.equal(old.lastScheduledSlot,null);
 const overnight=new Date("2026-12-09T00:20:00Z");
 const morning=recordScheduledCollection({},"schedule",overnight,true,true,official,market,"NOT_DUE",{startedAt:overnight.toISOString(),attempt:1,cron:"0 23 * * *"});
 assert.equal(morning.lastScheduledSlot,"2026-12-08T23:00:00.000Z");
 assert.equal(morning.lastSlotDelayMinutes,80);
 assert.equal(collectionWatchdog(morning,new Date("2026-12-09T00:31:00Z")).status,"SCHEDULE_COMMIT_VERIFIED");
});

import {recoveryTargetSlot,collectionRecoveryDecision,isRecoveryCron} from "../web/collection-schedule.js";
import {recordRecoveryCollection} from "../research/collection-watchdog.ts";
test("recovery has bounded exact trigger identity and does not masquerade as primary",()=>{
 const now=new Date("2026-12-09T00:44:00Z"),target="2026-12-08T23:00:00.000Z";
 assert.equal(recoveryTargetSlot(now.toISOString(),1,+now,"43 0 * * *"),target);
 assert.equal(recoveryTargetSlot(now.toISOString(),2,+now,"43 0 * * *"),null);
 assert.equal(recoveryTargetSlot("2026-12-09T03:01:00Z",1,Date.parse("2026-12-09T03:01:00Z"),"43 0 * * *"),null);
 assert.equal(isRecoveryCron("0 23 * * *"),false);
 assert.equal(recoveryTargetSlot(now.toISOString(),1,+now,"0 23 * * *"),null);
 assert.equal(recoveryTargetSlot("2026-12-09T06:13:00Z",1,Date.parse("2026-12-09T06:13:00Z"),"13 6 * * *"),"2026-12-09T04:30:00.000Z");
 const base=recordScheduledCollection({},"schedule",at,true,true,official,market,"NOT_DUE",{startedAt:at.toISOString(),attempt:1,runId:"123"});
 const r=recordRecoveryCollection(base,target,now,{status:"ACQUIRED"},"NOT_DUE","124");
 assert.equal(r.lastScheduledSlot,base.lastScheduledSlot);
 assert.equal(r.lastScheduledCommitAt,base.lastScheduledCommitAt);
 assert.equal(r.lastRecoveryTarget,target);
 assert.equal(collectionWatchdog(r,now).status,"MISSED_OR_DELAYED");
 assert.equal(collectionWatchdog(r,now).lastRecoveryTarget,target);
 const next=recordScheduledCollection(r,"schedule",new Date("2026-12-09T04:32:00Z"),true,true,official,market,"NOT_DUE",{startedAt:"2026-12-09T04:32:00Z",attempt:1,cron:"30 4 * * *",runId:"125"});
 assert.equal(next.lastRecoveryTarget,target);
});
test("recovery preflight fails closed and avoids duplicate acquisitions",()=>{
 const target="2026-12-08T23:00:00.000Z",now=Date.parse("2026-12-09T00:44:00Z");
 const r={status:"CONNECTED",recovery:{version:1,marketAcquiredAt:null,bulkAcquiredAt:null,lastAcquiredMarketAt:"2026-12-08T15:46:44.515Z",lastRecoveryTarget:null}};
 assert.equal(collectionRecoveryDecision(r,target,now),"RECOVER");
 assert.equal(collectionRecoveryDecision({status:"CONNECTED"},target,now),"UNVERIFIED");
 assert.equal(collectionRecoveryDecision({...r,recovery:{...r.recovery,marketAcquiredAt:"2026-12-08T23:05:00Z"}},target,now),"ACQUISITION_ALREADY_RECORDED");
 assert.equal(collectionRecoveryDecision({...r,recovery:{...r.recovery,bulkAcquiredAt:"2026-12-08T23:05:00Z"}},target,now),"ACQUISITION_ALREADY_RECORDED");
 assert.equal(collectionRecoveryDecision({...r,recovery:{...r.recovery,lastRecoveryTarget:target}},target,now),"RECOVERY_ALREADY_COMMITTED");
 assert.equal(collectionRecoveryDecision({...r,recovery:{...r.recovery,marketAcquiredAt:"2026-12-09T01:00:00Z"}},target,now),"UNVERIFIED");
 assert.equal(collectionRecoveryDecision({...r,recovery:{...r.recovery,marketAcquiredAt:"invalid"}},target,now),"UNVERIFIED");
});
