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
test("decision panel is exclusive to Power Stack",()=>{
 const overview=app.slice(app.indexOf("function v05Overview("),app.indexOf("function changesPage("));assert.doesNotMatch(overview,/dailyOpportunityPanel|dailyVerdictPanel/);
 assert.match(app,/function psPage\(\)[\s\S]*?dailyOpportunityPanel\(snapshot\)\+powerContinuityPanel/);
});

test("opportunity shortlist prefers corroborated equity reviews, includes transcript, mover and divergence, and excludes stale or duplicate items",()=>{
 const equity=(instrument:string)=>({kind:"EQUITY",instrument,stance:"RECOVERY_TEST",confidence:"MEDIUM",horizon:"1–5 sessions",asOf:"2026-12-07T12:00:00Z",reviewBy:"2026-12-08T12:00:00Z",thesis:"Dated issuer evidence",trigger:"Reclaim daily band",marker:"report"});
 const record=(id:string,symbol:string,status="FULL",publishedAt="2026-12-07T12:00:00Z")=>({id,kind:"CREATOR",publisher:"Test creator",transcriptStatus:status,publishedAt,instruments:[symbol],whyItMatters:"Attributed reasoning"});
 const input={...base,researchVault:{status:"CONNECTED",reviews:[equity("US:AAA"),equity("US:BBB"),{...equity("US:STALE"),reviewBy:"2026-12-07T10:00:00Z"}]},intelligence:{records:[record("a","AAA"),record("b","CCC"),record("pending","ZZZ","UNAVAILABLE"),record("old","OLD","FULL","2026-12-01T12:00:00Z")]},radar:{leads:[{id:"chips",title:"Chips vs Nasdaq",asOf:"2026-12-04",score:3,summary:"Relative weakness",nextTest:"Compare next session",chart:"SMH/QQQ",sources:[{url:"https://example.com",label:"Source"}]}]}};
 const tape=[{symbol:"AAA",group:"Equities",session:"2026-12-04",returns:{1:5},kind:"Native",d:10},{symbol:"DDD",group:"Equities",session:"2026-12-04",returns:{1:-8},kind:"Native",d:90},{symbol:"EEE",group:"Equities",session:"2026-12-04",returns:{1:4},kind:"Native",d:5}];
 const out=runInNewContext(code+"dailyOpportunityModel(fixture,clock)",{fixture:input,clock:now,screenerModel:()=>tape});
 assert.equal(out.rows[0].key,"AAA");
 assert.equal(out.rows.length,6);
 assert.equal(new Set(out.rows.map((x:any)=>x.key)).size,6);
 assert.ok(out.rows.some((x:any)=>x.category==="Transcript"&&x.key==="CCC"));
 assert.ok(out.rows.some((x:any)=>x.category==="Divergence"));
 assert.ok(out.rows.some((x:any)=>x.category==="Key mover"&&x.key==="DDD"));
 assert.ok(out.rows.every((x:any)=>!["ZZZ","OLD","STALE"].includes(x.key)));
});
