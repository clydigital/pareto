import test from "node:test";
import assert from "node:assert/strict";
import {readModel} from "../web/read-model.ts";
const now=new Date("2026-11-28T01:00:00Z");
test("unconnected terminal is honest and all supported identities remain visible",()=>{
 const m=readModel({},now);assert.equal(m.rows.length,39);assert.equal(m.coverage.available,0);assert.ok(m.rows.every(r=>r.price===null&&r.scan===null&&r.returns===null));assert.equal(m.radar.leads.length,0);
});
test("validated input feeds the same quote, returns and EMA read model",()=>{
 const days=["19","20","23","24","25","27"];
 const p={chart:{error:null,result:[{meta:{symbol:"SPY",currency:"USD",instrumentType:"ETF",exchangeTimezoneName:"America/New_York"},timestamp:days.map(d=>Date.parse("2026-11-"+d+"T14:30:00Z")/1000),indicators:{quote:[{close:[100,101,102,103,104,105]}]}}]}};
 const m=readModel({SPY:p,QQQ:p},now),r=m.rows.find(r=>r.symbol==="SPY")!;
 assert.equal(m.coverage.available,1);assert.equal(r.price,105);assert.ok(Math.abs(r.returns![5]!-5)<1e-9);assert.equal(m.rows.find(r=>r.symbol==="QQQ")?.price,null);
});
