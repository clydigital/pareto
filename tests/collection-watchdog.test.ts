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
