import test from "node:test";
import assert from "node:assert/strict";
import {readPowerStackReview} from "../web/power-stack-review.js";
test("historical projection is bounded, strips other fields and rejects bad groups and dates",()=>{
 const x={edition_as_of:"2026-12-03T09:39:32Z",decision_watch:[{ticker:"TSLA",group:"SELL",asOf:"2026-12-02",summary:"Example",watch:"Review",allocation:42},{ticker:"X",group:"AUTO_TRADE",asOf:"2026-12-02",summary:"No"},{ticker:"Y",group:"BUY",asOf:"2026-12-04",summary:"Future"}],decision_history:[{name:"Fixture",asOf:"2026-12-01",verdict:"Wait",why:"Example",amount:123}]};
 const r=readPowerStackReview([x],Date.parse("2026-12-05T00:00:00Z"));
 assert.equal(r.status,"HISTORICAL");assert.equal(r.decisionWatch.length,1);assert.equal(r.history.length,1);assert.equal(r.rejected,2);
 assert.equal("allocation" in r.decisionWatch[0],false);assert.equal("amount" in r.history[0],false);
 assert.equal(readPowerStackReview([]).status,"UNAVAILABLE");assert.equal(readPowerStackReview([x,x]).status,"UNAVAILABLE");
 assert.equal(readPowerStackReview([{...x,edition_as_of:123}]).status,"UNAVAILABLE");
});
