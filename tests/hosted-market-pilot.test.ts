import test from "node:test";import assert from "node:assert/strict";import {collectHostedMarket,marketInput} from "../jobs/hosted-market-pilot.ts";
const cache={version:1,entries:{}},now=new Date("2026-12-04T18:00:00Z");
test("unapproved or absent key never calls providers",async()=>{let calls=0;const f=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;const x=await collectHostedMarket(cache,{},f,()=>now);assert.equal(x.receipt.status,"NOT_APPROVED");await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes"},f,()=>now);assert.equal(calls,0);});
test("provider block stops run; scope keeps allowlisted symbols only",async()=>{let calls=0;const f=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;const x=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},f,()=>now);assert.equal(calls,1);assert.equal(x.receipt.attempts,1);assert.equal(x.receipt.results.length,6);assert.deepEqual(marketInput({entries:{"market-pilot":{value:{history:{SPY:{},PRIVATE:{}}}}}}).history,{SPY:{}});});

import {planHostedMarket} from "../jobs/hosted-market-pilot.ts";
test("fresh attempts are not repeated, initial due jobs are mixed",()=>{const a=planHostedMarket(cache,now);assert.equal(a.length,6);assert.equal(a.filter(x=>x.lane==="history").length,3);const lastTried=Object.fromEntries(a.map(x=>[x.key,now.toISOString()]));const b=planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},now);assert.ok(b.every(x=>!lastTried[x.key]));});

test("new priority histories are allowlisted without expanding six-request reservation",()=>{const a=marketInput({entries:{"market-pilot":{value:{history:{TSLA:{},TTWO:{},NUKZ:{},PRIVATE:{}}}}}});assert.deepEqual(Object.keys(a.history),["TSLA","TTWO","NUKZ"]);const lastTried=Object.fromEntries(["SPY","QQQ","SMH","RSP","IWM","GLD"].map(s=>["history|"+s,now.toISOString()]));const p=planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},now);assert.equal(p.length,6);assert.deepEqual(p.filter(x=>x.lane==="history").map(x=>x.symbol),["HYG","LQD","XLK"]);});

import {HISTORY,DEEP_HISTORY_BARS,COMPACT_HISTORY_BARS,historyDepth} from "../jobs/hosted-market-pilot.ts";
import {HISTORY_SYMBOLS} from "../collectors/us-etf-history.ts";
test("all registered histories and XL cache entries survive projection",()=>{
 assert.deepEqual(new Set(HISTORY),new Set(HISTORY_SYMBOLS));
 const sectors=HISTORY.filter(s=>s.startsWith("XL"));assert.equal(sectors.length,11);
 const history=Object.fromEntries(sectors.map(s=>[s,{fixture:s}]));
 assert.deepEqual(marketInput({entries:{"market-pilot":{value:{history}}}}).history,history);
 const visited=new Set<string>(),lastTried:Record<string,string>={};
 for(let i=0;i<20;i++){const t=new Date(+now+i*60000);for(const j of planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},t)){lastTried[j.key]=t.toISOString();if(j.lane==="history")visited.add(j.symbol);}}
 assert.ok(sectors.every(s=>visited.has(s)));
});
test("compact missing-history requests preserve existing per-run provider limit",async()=>{
 const sizes:string[]=[];
 const f=(async(url:URL|string)=>{const u=new URL(String(url));if(u.pathname.endsWith("/time_series"))sizes.push(u.searchParams.get("outputsize")??"");return new Response("",{status:429});}) as typeof fetch;
 const result=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},f,()=>now);
 assert.equal(result.receipt.attempts,1);assert.deepEqual(sizes,[String(DEEP_HISTORY_BARS)]);assert.equal(historyDepth("XLY"),COMPACT_HISTORY_BARS);
});

test("core missing relationship histories get two protected slots but cannot consume all requests",()=>{const p=planHostedMarket({entries:{"market-pilot":{value:{lastTried:{"history|SPY":now.toISOString(),"history|QQQ":now.toISOString(),"history|SMH":now.toISOString(),"history|RSP":now.toISOString(),"history|IWM":now.toISOString(),"history|GLD":now.toISOString()}}}}},now);assert.deepEqual(p.filter(x=>x.lane==="history").slice(0,2).map(x=>x.symbol),["HYG","LQD"]);assert.equal(p.length,6);});

test("one 4H request reserved inside six-request cap; no weekend macro retry",()=>{const weekend=new Date("2026-12-06T08:00:00Z"),p=planHostedMarket(cache,weekend);assert.equal(p.length,6);assert.equal(p.filter(j=>j.lane==="four-hour").length,1);assert.equal(p.find(j=>j.lane==="four-hour")?.symbol,"SPY");const lastTried=Object.fromEntries(["SPY","QQQ","SMH"].map(s=>["four-hour|"+s,weekend.toISOString()]));assert.equal(planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},weekend).filter(j=>j.lane==="four-hour").length,0);});

test("bulk-complete price tape reserves two Compass refreshes and one 4H without increasing the budget",()=>{
 const days={"2026-12-03":{session:"2026-12-03",retrievedAt:"2026-12-04T00:00:00Z",closes:Object.fromEntries(HISTORY.map(s=>[s,100]))},"2026-12-02":{session:"2026-12-02",retrievedAt:"2026-12-03T00:00:00Z",closes:Object.fromEntries(HISTORY.map(s=>[s,99]))}};
 const p=planHostedMarket({version:1,entries:{"bulk-market":{value:{days,attempts:{}}}}},now);
 assert.equal(p.length,6);assert.equal(p.filter(j=>j.lane==="history").length,3);assert.equal(p.filter(j=>j.lane==="compass").length,2);assert.equal(p.filter(j=>j.lane==="four-hour").length,1);
});

test("weekend FX gap preserves quota and previously validated index input",()=>{
 const sat=new Date("2026-12-05T12:00:00Z"),sun=new Date("2026-12-06T21:00:00Z");
 for(const t of [sat,sun])assert.ok(planHostedMarket(cache,t).every(j=>j.lane!=="compass"||j.symbol==="SEMIS"));
 const compass={SPX:{fixture:"exact index input"},NDX:{fixture:"exact index input"},UNKNOWN:{}};
 assert.deepEqual(marketInput({entries:{"market-pilot":{value:{compass}}}}).compass,{SPX:compass.SPX,NDX:compass.NDX});
});
