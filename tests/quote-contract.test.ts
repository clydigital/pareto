import test from "node:test";
import assert from "node:assert/strict";
import {compareToClose,type Observation} from "../contracts/quote.ts";
const prior:Observation={id:"a",instrumentId:"fixture",value:100,unit:"USD",currency:"USD",basis:"unadjusted",observedAt:"2026-11-25T21:00:00Z",retrievedAt:"2026-11-25T21:10:00Z",session:"2026-11-25",source:"fixture",sourceUrl:"https://example.com",kind:"official_close"};
const curr:Observation={...prior,id:"b",value:102,session:"2026-11-27",observedAt:"2026-11-27T16:00:00Z",retrievedAt:"2026-11-27T16:01:00Z",kind:"delayed"};
const asOf="2026-11-27T16:10:00Z";
test("price change uses the verified previous session, preserving IDs",()=>{
 const r=compareToClose(curr,prior,prior.session,asOf,"price");
 assert.equal(r.status,"available");if(r.status==="available"){assert.ok(Math.abs(r.value-2)<1e-9);assert.equal(r.unit,"percent");assert.equal(r.baselineId,"a");}
});
test("yields use basis points, including negative rates",()=>{
 const r=compareToClose({...curr,value:-0.25,unit:"percent"},{...prior,value:-0.5,unit:"percent"},prior.session,asOf,"yield");
 assert.equal(r.status,"available");if(r.status==="available")assert.equal(r.value,25);
});
test("missing, future, stale baseline and mixed identity fail closed",()=>{
 for(const b of [null,{...prior,session:"2026-11-24"},{...prior,currency:"JPY"},{...prior,basis:"total_return" as const},{...prior,source:"another"},{...prior,kind:"indicative" as const}])assert.equal(compareToClose(curr,b,prior.session,asOf,"price").status,"unavailable");
 assert.equal(compareToClose({...curr,retrievedAt:"2026-11-28T00:00:00Z"},prior,prior.session,asOf,"price").status,"unavailable");
});
