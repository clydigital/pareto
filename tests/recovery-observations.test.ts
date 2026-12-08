import test from "node:test";
import assert from "node:assert/strict";
import {reviewLongbridgeHistory,freezeExpectation,compareRelease,compareReaction} from "../research/recovery-observations.ts";
const now=new Date("2026-12-07T12:00:00Z");
const request={symbol:"SPY.US",period:"month" as const,forwardAdjust:true as const,tradeSessions:"intraday" as const,retrievedAt:"2026-12-07T00:00:00Z"};
const bar=(timestamp:string)=>({timestamp,open:"100",high:"102",low:"99",close:"101",trade_session:"Intraday",adjust:"forward"});
test("native monthly preview excludes unfinished month and keeps warm-up",()=>{
 const r=reviewLongbridgeHistory([bar("2026-10-01T00:00:00-04:00"),bar("2026-11-01T00:00:00-04:00"),bar("2026-12-01T00:00:00-05:00")],request,now);
 assert.equal(r.frame,"M");assert.equal(r.levels?.asOf,"2026-11-01");assert.equal(r.levels?.sampleCount,2);assert.equal(r.levels?.bands[0].status,"INSUFFICIENT");
 assert.throws(()=>reviewLongbridgeHistory([bar("2026-11-01T00:00:00-04:00"),bar("2026-11-01T00:00:00-04:00")],request,now));
});
const e={id:"nfp-2026-11",metric:"payrolls",period:"2026-11",unit:"thousands",source:"Example expectation",url:"https://example.com/forecast",scheduledAt:"2026-12-04T13:30:00Z",capturedAt:"2026-12-04T12:00:00Z",forecast:37};
test("expectations cannot be backfilled with post-release consensus",()=>{
 const p=freezeExpectation(e,now);
 assert.throws(()=>freezeExpectation({...e,capturedAt:e.scheduledAt},now));
 const a={id:e.id,metric:e.metric,period:e.period,unit:e.unit,basis:"OFFICIAL_FIRST_PRINT",actual:-6,releasedAt:e.scheduledAt,observedAt:"2026-12-04T13:35:00Z",url:"https://example.com/release"};
 assert.equal(compareRelease(p,a,now).surprise,-43);
 assert.equal(compareRelease(p,{...a,basis:"CURRENT_VINTAGE"},now).status,"UNQUALIFIED_ACTUAL");
 assert.equal(compareRelease(p,{...a,period:"2026-10"},now).surprise,null);
});
test("reaction windows and provider bases must match",()=>{
 const a={instrument:"SPY",source:"Example",basis:"ADJUSTED_CLOSE",unit:"USD",url:"https://example.com/price",observedAt:"2026-12-03T21:00:00Z",value:100};
 const b={...a,observedAt:"2026-12-04T21:00:00Z",value:102};
 const r={kind:"price",before:a,after:b,windowStart:a.observedAt,windowEnd:b.observedAt};
 assert.ok(Math.abs(compareReaction(r,now).change!-2)<1e-9);
 assert.equal(compareReaction({...r,windowEnd:"2026-12-04T13:35:00Z"},now).status,"UNMATCHED");
 assert.equal(compareReaction({...r,after:{...b,source:"Other"}},now).status,"UNMATCHED");
});

test("Longbridge expanded exact universe and rejects wrong adjustment",()=>{const r=reviewLongbridgeHistory([bar("2026-11-01T00:00:00-04:00")],{...request,symbol:"XLK.US"},now);assert.equal(r.symbol,"XLK.US");assert.throws(()=>reviewLongbridgeHistory([{...bar("2026-11-01T00:00:00-04:00"),adjust:"none"}],request,now));assert.throws(()=>reviewLongbridgeHistory([bar("2026-11-01T00:00:00-04:00")],{...request,symbol:"UNKNOWN.US"},now));});
