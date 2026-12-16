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

import {expectedCollectionSlot,identifyCollectionSlot,isCollectionSlot,COLLECTION_SCHEDULE_MYT,COLLECTION_RECOVERY_MYT} from "../web/collection-schedule.js";
test("provider-aligned morning cutover preserves past slots and does not invent a missed retired slot",()=>{
 assert.deepEqual(COLLECTION_SCHEDULE_MYT,["09:35","12:30","18:30"]);
 assert.deepEqual(COLLECTION_RECOVERY_MYT,["10:18","14:13","20:13"]);
 const stamp=(s:string)=>Date.parse(s);
 assert.equal(isCollectionSlot(stamp("2026-12-08T23:00:00Z")),true);
 assert.equal(isCollectionSlot(stamp("2026-12-09T23:00:00Z")),false);
 assert.equal(isCollectionSlot(stamp("2026-12-09T01:35:00Z")),false);
 assert.equal(isCollectionSlot(stamp("2026-12-10T01:35:00Z")),true);
 assert.equal(expectedCollectionSlot(stamp("2026-12-10T01:34:00Z")),stamp("2026-12-09T10:30:00Z"));
 assert.equal(expectedCollectionSlot(stamp("2026-12-10T03:05:00Z")),stamp("2026-12-10T01:35:00Z"));
 const now="2026-12-10T01:38:00Z";
 assert.equal(identifyCollectionSlot(now,1,stamp(now),"35 1 * * *"),"2026-12-10T01:35:00.000Z");
 assert.equal(identifyCollectionSlot(now,1,stamp(now),"0 23 * * *"),null);
 assert.equal(identifyCollectionSlot(now,1,stamp(now),undefined),null);
 const rec="2026-12-10T03:19:00Z";
 assert.equal(recoveryTargetSlot(rec,1,stamp(rec),"18 3 * * *"),"2026-12-10T01:35:00.000Z");
 const oldRec="2026-12-10T00:44:00Z";
 assert.equal(recoveryTargetSlot(oldRec,1,stamp(oldRec),"43 0 * * *"),null);
 const before="2026-12-09T03:19:00Z";
 assert.equal(recoveryTargetSlot(before,1,stamp(before),"18 3 * * *"),null);
 const unchanged="2026-12-10T06:15:00Z";
 assert.equal(recoveryTargetSlot(unchanged,1,stamp(unchanged),"13 6 * * *"),"2026-12-10T04:30:00.000Z");
});

test("technical recovery cannot be skipped by unrelated quote acquisition",()=>{
 const target="2026-12-09T04:30:00.000Z",now=Date.parse("2026-12-09T06:13:00Z");
 const h={version:1,session:"2026-12-08",asOf:"2026-12-09T05:00:00Z",prices:113,total:113,stored:77,native:10,coreReady:0,coreTotal:4};
 const r={version:1,marketAcquiredAt:h.asOf,bulkAcquiredAt:h.asOf,lastAcquiredMarketAt:h.asOf,lastRecoveryTarget:null,technicalRefresh:h};
 const decision=(v:any)=>collectionRecoveryDecision({status:"CONNECTED",recovery:v},target,now,"2026-12-08");
 assert.equal(decision(r),"RECOVER");assert.equal(decision({...r,technicalRefresh:null}),"RECOVER");
 assert.equal(decision({...r,lastRecoveryTarget:target}),"RECOVER");
 assert.equal(decision({...r,technicalRefresh:{...h,stored:113,native:113,coreReady:4}}),"ACQUISITION_ALREADY_RECORDED");
 const v2={...h,version:2,coreTotal:10,coreReady:10,native:10};
 assert.equal(decision({...r,technicalRefresh:v2}),"ACQUISITION_ALREADY_RECORDED");
 assert.equal(decision({...r,technicalRefresh:{...v2,coreReady:9}}),"RECOVER");
 assert.equal(decision({...r,technicalRefresh:{...v2,prices:112}}),"RECOVER");
 assert.equal(decision({...r,technicalRefresh:{...v2,native:9}}),"UNVERIFIED");
 assert.equal(decision({...r,technicalRefresh:{...v2,coreTotal:4}}),"UNVERIFIED");
 assert.equal(decision({...r,technicalRefresh:{...h,asOf:"2026-12-10T00:00:00Z"}}),"UNVERIFIED");
});

import {delayedRecoveryTarget} from "../web/collection-schedule.js";
test("earlier morning backup and delayed evening recovery repair the current slot without claiming a primary run",()=>{
 const early="2026-12-11T02:19:00Z",late="2026-12-10T02:55:33Z",target="2026-12-10T01:35:00.000Z";
 assert.equal(recoveryTargetSlot(early,1,Date.parse(early),"18 2 * * *"),"2026-12-11T01:35:00.000Z");
 assert.equal(recoveryTargetSlot(late,1,Date.parse(late),"13 12 * * *"),null);
 assert.equal(delayedRecoveryTarget(late,1,Date.parse(late),"13 12 * * *"),target);
 assert.equal(delayedRecoveryTarget(late,2,Date.parse(late),"13 12 * * *"),null);
 assert.equal(delayedRecoveryTarget(late,1,Date.parse(late),"35 1 * * *"),null);
 const before="2026-12-10T02:17:00Z";
 assert.equal(delayedRecoveryTarget(before,1,Date.parse(before),"13 12 * * *"),null);
 const prior=recordScheduledCollection({}, "schedule",new Date(late),true,true,official,market,"NOT_DUE",{startedAt:late,attempt:1,cron:"30 10 * * *"});
 const repaired=recordRecoveryCollection(prior,target,new Date(late),market,"ACQUIRED","123");
 assert.equal(repaired.lastScheduledSlot,prior.lastScheduledSlot);
 assert.equal(repaired.lastRecoveryTarget,target);
});

import {latePrimaryRecoveryTarget} from "../web/collection-schedule.js";
test("actual delayed evening trigger can recover morning without claiming primary execution",()=>{
 const t="2026-12-11T03:43:06Z",now=Date.parse(t),target="2026-12-11T01:35:00.000Z";
 assert.equal(identifyCollectionSlot(t,1,now,"30 10 * * *"),null);
 assert.equal(latePrimaryRecoveryTarget(t,1,now,"30 10 * * *"),target);
 assert.equal(latePrimaryRecoveryTarget(t,1,now,"35 1 * * *"),null);
 assert.equal(latePrimaryRecoveryTarget(t,2,now,"30 10 * * *"),null);
 assert.equal(latePrimaryRecoveryTarget(t,1,now,undefined),null);
 assert.equal(latePrimaryRecoveryTarget(t,1,now,"7 */2 * * *"),null);
 assert.equal(latePrimaryRecoveryTarget(t,1,now,"13 12 * * *"),null);
 const early="2026-12-11T02:17:00Z";assert.equal(latePrimaryRecoveryTarget(early,1,Date.parse(early),"30 10 * * *"),null);
});
test("official-only recovery cannot suppress later eligible market repair",()=>{
 const now=new Date("2026-12-11T05:49:19Z"),target="2026-12-11T01:35:00.000Z";
 const base=recordScheduledCollection({}, "schedule",now,false,true,official,market,"ACQUIRED",{startedAt:"2026-12-11T03:43:06Z",attempt:1,cron:"30 10 * * *"});
 const checked=recordRecoveryCollection(base,target,now,{status:"NOT_RUN",attempts:0},"NOT_DUE","123",false);
 assert.equal(checked.lastRecoveryTarget,undefined);assert.equal(checked.lastRecoveryCheckTarget,target);assert.equal(checked.lastRecoveryCheckOutcome,"MARKET_NOT_ATTEMPTED");
 assert.equal(checked.lastScheduledSlot,base.lastScheduledSlot);
 assert.equal(collectionRecoveryDecision({status:"CONNECTED",recovery:{version:1,lastRecoveryTarget:checked.lastRecoveryTarget,technicalRefresh:null}},target,+now,"2026-12-10"),"RECOVER");
 const actual=recordRecoveryCollection(checked,target,new Date(+now+60000),{status:"NO_NEW_DATA",attempts:4},"NOT_DUE","124",true);
 assert.equal(actual.lastRecoveryTarget,target);assert.equal(actual.lastRecoveryCheckOutcome,"MARKET_ATTEMPTED");assert.equal(actual.lastRecoveryMarketOutcome,"NO_NEW_DATA");
 assert.equal(collectionRecoveryDecision({status:"CONNECTED",recovery:{version:1,lastRecoveryTarget:actual.lastRecoveryTarget,technicalRefresh:null}},target,+now+60000,"2026-12-10"),"RECOVER");
});

 test("v3 recovery remains open for unresolved symbol gaps, not completed attempts",()=>{
 const target="2026-12-15T10:30:00.000Z",now=Date.parse("2026-12-15T12:13:00Z");
 const h={version:3,session:"2026-12-14",asOf:"2026-12-15T11:00:00Z",prices:131,total:131,stored:131,native:10,coreReady:10,coreTotal:10,requiredGaps:1};
 const r={status:"CONNECTED",recovery:{version:1,lastRecoveryTarget:target,technicalRefresh:h}};
 const decision=(patch:any)=>collectionRecoveryDecision({...r,recovery:{...r.recovery,technicalRefresh:{...h,...patch}}},target,now,"2026-12-14");
 assert.equal(decision({}),"RECOVER");assert.equal(decision({requiredGaps:0}),"ACQUISITION_ALREADY_RECORDED");
 assert.equal(decision({requiredGaps:0,stored:130}),"RECOVER");assert.equal(decision({requiredGaps:0,session:"2026-12-11"}),"RECOVER");assert.equal(decision({requiredGaps:-1}),"UNVERIFIED");
 });

test("recovery admission distinguishes non-actionable current gaps from completed coverage",()=>{
 const target="2026-12-15T10:30:00.000Z",now=Date.parse("2026-12-15T12:13:00Z");
 const h={version:3,session:"2026-12-14",asOf:"2026-12-15T11:00:00Z",prices:131,total:131,stored:131,native:29,coreReady:10,coreTotal:10,requiredGaps:2,gaps:[{symbol:"SPCX",reasons:["D50_SHORT_AFTER_FULL_REQUEST"]},{symbol:"QQQ",reasons:["CLOSE_BASIS_MISMATCH"]}]};
 const decision=(patch:any)=>collectionRecoveryDecision({status:"CONNECTED",recovery:{version:1,technicalRefresh:{...h,...patch}}},target,now,"2026-12-14");
 assert.equal(decision({}),"NO_ACTIONABLE_HISTORY_GAPS");
 assert.equal(decision({gaps:[...h.gaps.slice(0,1),{symbol:"IWM",reasons:["CORE_NATIVE_REQUIRED"]}]}),"RECOVER");
 assert.equal(decision({gaps:[h.gaps[0],h.gaps[0]]}),"RECOVER");
 assert.equal(decision({prices:130}),"RECOVER");
 assert.equal(decision({coreReady:9}),"RECOVER");
 assert.equal(decision({session:"2026-12-11"}),"RECOVER");
 assert.equal(decision({gaps:undefined}),"RECOVER");
});
