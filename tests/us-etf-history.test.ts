import test from "node:test";
import assert from "node:assert/strict";
import {parseEtfHistory,fetchEtfHistory,PILOT_ETFS} from "../collectors/us-etf-history.ts";
import {analyzeHistory} from "../core/history-analytics.ts";
const now=new Date("2026-11-28T01:00:00Z");
const days=["19","20","23","24","25","27"];
const fixture=()=>({chart:{error:null,result:[{meta:{symbol:"QQQ",currency:"USD",instrumentType:"ETF",exchangeTimezoneName:"America/New_York"},timestamp:days.map(d=>Date.parse("2026-11-"+d+"T14:30:00Z")/1000),indicators:{quote:[{close:[100,101,102,103,104,105]}]}}]}});
test("pilot covers all XL sectors, benchmarks and bond proxies",()=>{assert.equal(PILOT_ETFS.filter(s=>s.startsWith("XL")).length,11);assert.equal(new Set(PILOT_ETFS).size,25);});
test("six actual completed sessions include Thanksgiving early close; analytics never called live",()=>{
 const h=parseEtfHistory(fixture(),"QQQ",now);assert.equal(h.status,"CURRENT");assert.equal(h.asOf,"2026-11-27");
 const a=analyzeHistory(h,now);assert.equal(a.status,"INDICATIVE");assert.ok(a.returns);assert.ok(Math.abs(a.returns![5]! - 5)<1e-9);
 assert.equal(analyzeHistory(h,new Date("2026-12-01T02:00:00Z")).status,"UNAVAILABLE");
});
test("missing session, stale data, invalid identity and duplicate dates fail closed",()=>{
 const p=fixture();p.chart.result[0].timestamp.splice(2,1);p.chart.result[0].indicators.quote[0].close.splice(2,1);
 const h=parseEtfHistory(p,"QQQ",now);assert.equal(h.status,"GAPPED");assert.equal(analyzeHistory(h,now).scan,null);
 const q=fixture();q.chart.result[0].timestamp.pop();q.chart.result[0].indicators.quote[0].close.pop();assert.equal(parseEtfHistory(q,"QQQ",now).status,"STALE");
 assert.throws(()=>parseEtfHistory(fixture(),"SPY",now),/identity/);
 const z=fixture();z.chart.result[0].timestamp[1]=z.chart.result[0].timestamp[0];assert.throws(()=>parseEtfHistory(z,"QQQ",now),/Duplicate/);
});
test("not-yet-completed session is excluded",()=>{
 const h=parseEtfHistory(fixture(),"QQQ",new Date("2026-11-27T17:59:00Z"));assert.equal(h.asOf,"2026-11-25");assert.equal(h.bars.length,5);
});
test("one bounded request; no synthetic recovery on provider failure",async()=>{
 let calls=0;const f=(async()=>{calls++;return new Response(JSON.stringify(fixture()));}) as typeof fetch;
 assert.equal((await fetchEtfHistory("QQQ",now,f)).asOf,"2026-11-27");assert.equal(calls,1);
 await assert.rejects(()=>fetchEtfHistory("QQQ",now,(async()=>new Response("",{status:429})) as typeof fetch),/429/);
 await assert.rejects(()=>fetchEtfHistory("QQQ",now,f,100000),/bounds/);
});
