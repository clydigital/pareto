import test from "node:test";import assert from "node:assert/strict";
import {recordScheduledCollection,collectionWatchdog} from "../research/collection-watchdog.ts";
const at=new Date("2026-12-07T02:00:00Z");
const official={results:[{id:"rates",status:"CACHED"}]},market={status:"ACQUIRED"};
test("manual writes never certify scheduled acquisition",()=>{
 const a=recordScheduledCollection({},"schedule",at,true,true,official,market,"NOT_DUE");
 const later=new Date("2026-12-07T10:00:00Z");
 assert.deepEqual(recordScheduledCollection(a,"push",later,true,true,official,market,"ACQUIRED"),a);
 assert.equal(collectionWatchdog(a,later).status,"MISSED_OR_DELAYED");
 assert.equal(collectionWatchdog(a,new Date("2026-12-07T08:55:00Z")).status,"SCHEDULE_COMMIT_VERIFIED");
 assert.equal(collectionWatchdog({},later).status,"UNVERIFIED");
});
test("failed source refresh does not advance successful acquisition timestamp",()=>{
 const a=recordScheduledCollection({},"schedule",at,true,true,official,market,"NOT_DUE");
 const later=new Date("2026-12-07T08:55:00Z");
 const b=recordScheduledCollection(a,"schedule",later,true,true,{results:[{id:"rates",status:"FAILED"}]},{status:"NO_NEW_DATA"},"UNAVAILABLE");
 assert.equal(b.lastAcquiredMarketAt,at.toISOString());assert.equal(b.lastUsableOfficialAt,at.toISOString());
 assert.equal(b.lastScheduledCommitAt,later.toISOString());assert.equal(b.marketOutcome,"NO_NEW_DATA");
});
