import test from "node:test";import assert from "node:assert/strict";import {powerResearchCoverage} from "../web/power-stack-review.js";
test("new source-dated review does not mutate historical grouping or hide missing symbols",()=>{const now=Date.parse("2026-12-06T12:00:00Z");const a={status:"HISTORICAL",decisionWatch:[{ticker:"NVDA",group:"CONSIDER",asOf:"2026-12-03"},{ticker:"DAYANG",group:"BUY",asOf:"2026-12-03"},{ticker:"TSLA",group:"SELL",asOf:"2026-12-03"}]};const r={kind:"EQUITY",instrument:"US:NVDA",asOf:"2026-12-05T00:00:00Z",reviewBy:"2026-12-07T00:00:00Z"};const x=powerResearchCoverage(a,[r,{...r,instrument:"US:DAYANG"},{...r,instrument:"US:TSLA",reviewBy:"2026-12-06T00:00:00Z"}],now);assert.equal(x.current,1);assert.equal(x.due,1);assert.equal(x.missing,1);assert.equal(x.rows[1].reviews.length,0);assert.equal(x.rows[2].group,"SELL");assert.equal(a.decisionWatch[0].group,"CONSIDER");});

test("expired latest review supersedes an older unexpired view; unsupported local identities remain separate",()=>{
 const now=Date.parse("2026-12-11T12:00:00Z");
 const a={status:"HISTORICAL",decisionWatch:["NVDA","DAYANG","YTLPOWR","TNB"].map(ticker=>({ticker,group:"CONSIDER",asOf:"2026-12-06"}))};
 const old={kind:"EQUITY",instrument:"US:NVDA",horizon:"2–6 weeks",asOf:"2026-12-07T00:00:00Z",reviewBy:"2026-12-14T00:00:00Z",status:"DRAFT"};
 const newest={...old,asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-11T00:00:00Z",status:"REVIEW_DUE"};
 const x=powerResearchCoverage(a,[old,newest,...["DAYANG","YTLPOWR","TNB"].map(s=>({...old,instrument:"US:"+s}))],now);
 assert.equal(x.current,0);assert.equal(x.due,1);assert.equal(x.outside,0);assert.equal(x.other.length,0);
 assert.deepEqual(x.rows[0].reviews,[newest]);assert.ok(x.rows.slice(1).every(r=>r.scope==="MY_REVIEW"&&r.reviews.length===0));
 const mixed=powerResearchCoverage(a,[old,newest,{...old,horizon:"1–5 sessions"}],now);
 assert.equal(mixed.current,1);assert.equal(mixed.rows[0].reviews.length,2);
});

test("verified Bursa aliases match exact MY codes and never resurrect US alias reviews",()=>{
 const now=Date.parse("2026-12-11T12:00:00Z");
 const a={status:"HISTORICAL",decisionWatch:["TNB","YTLPOWR","DAYANG","XAUUSD"].map(ticker=>({ticker,group:"CONSIDER",asOf:"2026-12-06"}))};
 const candidate={kind:"EQUITY",horizon:"2–6 weeks",asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-14T00:00:00Z",status:"DRAFT"};
 const x=powerResearchCoverage(a,["MY:5347","MY:6742","MY:5141","US:DAYANG","MY:9999"].map(instrument=>({...candidate,instrument})),now);
 assert.equal(x.current,3);assert.equal(x.outside,1);assert.equal(x.other.length,0);
 assert.deepEqual(x.rows.slice(0,3).map(r=>r.instrument),["MY:5347","MY:6742","MY:5141"]);
 assert.ok(x.rows.slice(0,3).every(r=>r.scope==="MY_REVIEW"&&r.reviews.length===1));
});
