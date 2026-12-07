import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const code=app.slice(app.indexOf("function dailyVerdictModel("),app.indexOf("function v05Overview("));
const now=Date.parse("2026-12-07T16:00:00Z");
const a={direction:"LEAN_BEARISH",confidence:"MEDIUM",asOf:"2026-12-07T12:00:00Z",reviewBy:"2026-12-08T12:00:00Z",thesis:"Weak participation.",reviewTrigger:"Reclaim resistance."};
const base={expectedSession:"2026-12-04",biases:[{id:"NDX",label:"Nasdaq",proxy:"QQQ",horizons:[{id:"SHORT",status:"CURRENT",assessment:a}]}],compassQuotes:[{id:"NDX",status:"RECENT",observedAt:"2026-12-07T15:58:00Z",changePct:-0.9,symbol:"NDX",provider:"test"}],rows:[]};
function model(s:any){return runInNewContext(code+"dailyVerdictModel(fixture,clock)",{fixture:s,clock:now})[0];}
test("daily verdict separates aligned price context, counter move, missing live confirmation and stale research",()=>{
 assert.equal(model(base).verdict,"SHORT BIAS");
 assert.equal(model({...base,compassQuotes:[{...base.compassQuotes[0],changePct:1}]}).verdict,"WAIT · COUNTER MOVE");
 assert.equal(model({...base,compassQuotes:[{...base.compassQuotes[0],observedAt:"2026-12-07T14:00:00Z"}]}).verdict,"WAIT FOR LIVE CONFIRMATION");
 assert.equal(model({...base,biases:[{...base.biases[0],horizons:[{id:"SHORT",status:"CURRENT",assessment:{...a,reviewBy:"2026-12-07T15:00:00Z"}}]}]}).verdict,"WAIT");
});
test("newer qualitative caution does not silently become a short recommendation",()=>{
 const review={kind:"MARKET",instrument:"NDX",horizon:"1–5 sessions",asOf:"2026-12-07T15:00:00Z",reviewBy:"2026-12-08T12:00:00Z",stance:"CAUTION",thesis:"Mixed drivers",trigger:"Confirm breadth",confidence:"LOW"};
 const x=model({...base,researchVault:{status:"CONNECTED",reviews:[review]}});
 assert.equal(x.verdict,"WAIT");assert.equal(x.bias,"CAUTION");assert.equal(x.why,"Mixed drivers");
 assert.equal(model({...base,researchVault:{status:"CONNECTED",reviews:[{...review,stance:"RECOVERY_TEST"}]}}).verdict,"WATCH CONFIRMATION");
});
test("decision panel is first on both overview and Power Stack",()=>{
 assert.match(app,/function v05Overview\(\)[\s\S]*?return dailyOpportunityPanel\(snapshot\)\+deskBrief/);
 assert.match(app,/function psPage\(\)[\s\S]*?dailyOpportunityPanel\(snapshot\)\+powerContinuityPanel/);
});
