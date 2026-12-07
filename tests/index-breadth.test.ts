import test from "node:test";
import assert from "node:assert/strict";
import {BREADTH_URL,BREADTH_FIELDS,parseIndexBreadth,readIndexBreadth,collectIndexBreadth,mergeIndexBreadthRadar} from "../collectors/index-breadth.ts";
import {buildDivergenceRadar} from "../core/bluebelly-divergence-radar.ts";
const now=new Date("2026-12-07T12:00:00Z");
const days=["2026-11-19","2026-11-20","2026-11-23","2026-11-24","2026-11-25","2026-11-27","2026-11-30","2026-12-01","2026-12-02","2026-12-03","2026-12-04"];
const fixture={data:days.map((date,i)=>({date,...Object.fromEntries(BREADTH_FIELDS.map(([,field])=>[field,40+i]))}))};
test("scheduled breadth collects six explicitly identified same-source series and derives completed-session pp changes",async()=>{
 let calls=0;const fetcher=(async(url:any)=>{assert.equal(url,BREADTH_URL);calls++;return new Response(JSON.stringify(fixture));}) as typeof fetch;
 const a=await collectIndexBreadth({version:1,entries:{}},fetcher,now);assert.equal(a.status,"CURRENT");assert.equal(calls,1);assert.equal(readIndexBreadth(a.cache,now).length,6);
 const b=await collectIndexBreadth(a.cache,fetcher,now);assert.equal(b.status,"CURRENT");assert.equal(calls,1);
 const radar=mergeIndexBreadthRadar(buildDivergenceRadar([],[],now),a.cache,now);
 const check=radar.checks.find(c=>c.id==="breadth-S5FI")!;
 assert.equal(check.asOf,"2026-12-04");assert.equal(check.metrics.find(m=>m.label==="Level")?.value,50);
 for(const [label,value] of [["1 session",1],["3 sessions",3],["Latest 5",5],["Prior 5",5],["Acceleration",0]] as const)assert.equal(check.metrics.find(m=>m.label===label)?.value,value);
 assert.ok(radar.checks.find(c=>c.id==="breadth-R2TH")?.sources[0].label.includes("proxy"));
 assert.equal(radar.checks.find(c=>c.id==="breadth-DIFI")?.metrics.length,0);
});
test("duplicate, invalid and future observations never fill a missing session",()=>{
 const data=[...fixture.data,{...fixture.data.at(-1)},{date:"2026-12-07",spx_pct_above_50d:100},{date:"2026-12-05",spx_pct_above_50d:100}];
 const r=parseIndexBreadth({data},now);assert.equal(r.find(x=>x.symbol==="S5FI")?.points.at(-1)?.date,"2026-12-03");
});
test("failed source keeps prior observations and enforces bounded retry",async()=>{
 const first=await collectIndexBreadth({},(async()=>new Response(JSON.stringify(fixture))) as typeof fetch,now);
 const tomorrow=new Date("2026-12-08T12:00:00Z");let calls=0;const bad=(async()=>{calls++;return new Response("",{status:503});}) as typeof fetch;
 const a=await collectIndexBreadth(first.cache,bad,tomorrow);assert.equal(a.status,"UNAVAILABLE");assert.equal(readIndexBreadth(a.cache,tomorrow).length,6);
 const b=await collectIndexBreadth(a.cache,bad,tomorrow);assert.equal(b.status,"COOLDOWN");assert.equal(calls,1);
});
