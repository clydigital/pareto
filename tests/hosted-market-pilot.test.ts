import test from "node:test";import assert from "node:assert/strict";import {collectHostedMarket,marketInput} from "../jobs/hosted-market-pilot.ts";
const cache={version:1,entries:{}},now=new Date("2026-12-04T18:00:00Z");
test("unapproved or absent key never calls providers",async()=>{let calls=0;const f=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;const x=await collectHostedMarket(cache,{},f,()=>now);assert.equal(x.receipt.status,"NOT_APPROVED");await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes"},f,()=>now);assert.equal(calls,0);});
test("provider block stops run; scope keeps allowlisted symbols only",async()=>{let calls=0;const f=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;const x=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},f,()=>now);assert.equal(calls,1);assert.equal(x.receipt.attempts,1);assert.equal(x.receipt.results.length,6);assert.deepEqual(marketInput({entries:{"market-pilot":{value:{history:{SPY:{},PRIVATE:{}}}}}}).history,{SPY:{}});});

import {planHostedMarket} from "../jobs/hosted-market-pilot.ts";
test("fresh attempts are not repeated, initial due jobs are mixed",()=>{const a=planHostedMarket(cache,now);assert.equal(a.length,6);assert.equal(a.filter(x=>x.lane==="history").length,4);const lastTried=Object.fromEntries(a.map(x=>[x.key,now.toISOString()]));const b=planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},now);assert.ok(b.every(x=>!lastTried[x.key]));});

test("new priority histories are allowlisted without expanding six-request reservation",()=>{const a=marketInput({entries:{"market-pilot":{value:{history:{TSLA:{},TTWO:{},NUKZ:{},PRIVATE:{}}}}}});assert.deepEqual(Object.keys(a.history),["TSLA","TTWO","NUKZ"]);const lastTried=Object.fromEntries(["SPY","QQQ","SMH","RSP","IWM","GLD"].map(s=>["history|"+s,now.toISOString()]));const p=planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},now);assert.equal(p.length,6);assert.deepEqual(p.filter(x=>x.lane==="history").map(x=>x.symbol),["HYG","LQD","XLK","XLP"]);});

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

test("routine collection never schedules 4H even when missing or stale",()=>{for(const t of [now,new Date("2026-12-06T08:00:00Z")]){const p=planHostedMarket(cache,t);assert.equal(p.length,6);assert.ok(p.every(j=>!j.key.startsWith("four-hour|")));assert.ok(p.filter(j=>j.lane==="history").length>=4);}});

test("bulk-complete price tape reserves two Compass refreshes and four history requests",()=>{
 const days={"2026-12-03":{session:"2026-12-03",retrievedAt:"2026-12-04T00:00:00Z",closes:Object.fromEntries(HISTORY.map(s=>[s,100]))},"2026-12-02":{session:"2026-12-02",retrievedAt:"2026-12-03T00:00:00Z",closes:Object.fromEntries(HISTORY.map(s=>[s,99]))}};
 const p=planHostedMarket({version:1,entries:{"bulk-market":{value:{days,attempts:{}}}}},now);
 assert.equal(p.length,6);assert.equal(p.filter(j=>j.lane==="history").length,4);assert.equal(p.filter(j=>j.lane==="compass").length,2);assert.equal(p.filter(j=>j.key.startsWith("four-hour|")).length,0);
});

test("weekend FX gap preserves quota and previously validated index input",()=>{
 const sat=new Date("2026-12-05T12:00:00Z"),sun=new Date("2026-12-06T21:00:00Z");
 for(const t of [sat,sun])assert.ok(planHostedMarket(cache,t).every(j=>j.lane!=="compass"||j.symbol==="SEMIS"));
 const compass={SPX:{fixture:"exact index input"},NDX:{fixture:"exact index input"},UNKNOWN:{}};
 assert.deepEqual(marketInput({entries:{"market-pilot":{value:{compass}}}}).compass,{SPX:compass.SPX,NDX:compass.NDX});
});

import {studyRepairDepth} from "../jobs/hosted-market-pilot.ts";
test("frozen-study repair requests enough completed bars to retain prior depth after unfinished candle exclusion",()=>{
 assert.equal(studyRepairDepth("NVDA",1005),1010);
 assert.equal(studyRepairDepth("MSFT",1005),1010);
 assert.equal(studyRepairDepth("XLK",1005),1010);
 assert.equal(studyRepairDepth("NVDA",0),COMPACT_HISTORY_BARS);
 assert.equal(studyRepairDepth("SPY",2500),DEEP_HISTORY_BARS);
 assert.equal(studyRepairDepth("NVDA",5000),DEEP_HISTORY_BARS);
});

import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
import {fetchTwelveWeeklyClose} from "../collectors/twelve-data-history.ts";
test("weekly acquisition uses an existing spare slot, validated current baseline, and private overlap guard",async()=>{
 const clock=new Date("2026-12-08T02:00:00Z"),dates:string[]=[];
 for(let t=Date.parse("2026-12-07");dates.length<250;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)dates.unshift(d);}
 const raw={provider:"Twelve Data",retrievedAt:clock.toISOString(),depthRequested:2505,provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST",adjustmentRequested:"splits",payload:{status:"ok",meta:{symbol:"SPY",interval:"1day",currency:"USD",type:"ETF",exchange_timezone:"America/New_York",mic_code:"ARCX"},values:dates.map(datetime=>({datetime,open:100,high:101,low:99,close:100,volume:1000}))}};
 const history={...Object.fromEntries(HISTORY.slice(0,25).map(s=>[s,{}])),SPY:raw};
 const lastTried=Object.fromEntries([...HISTORY.map(s=>"history|"+s),...["XAUUSD","USDJPY","EURUSD","SEMIS"].map(s=>"compass|"+s),...["TSLA","TTWO","XYL","SMR","NUKZ","GRAB"].map(s=>"quote|"+s)].map(k=>[k,clock.toISOString()]));
 const cache={version:1,entries:{"market-pilot":{value:{history,lastTried}}}};
 const plan=planHostedMarket(cache,clock);assert.equal(plan.length,1);assert.equal(plan[0].key,"weekly|SPY");
 // A populated cache with simultaneous quote/history demand must still
 // rotate one weekly request in, while preserving four daily and one quote.
 const busy={version:1,entries:{"market-pilot":{value:{history,lastTried:{"history|SPY":clock.toISOString()}}}}};
 const busyPlan=planHostedMarket(busy,clock);
 assert.equal(busyPlan.length,6);
 assert.equal(busyPlan.filter(j=>j.lane==="weekly").length,1);
 assert.equal(busyPlan.filter(j=>j.lane==="history").length,4);
 assert.equal(busyPlan.filter(j=>j.lane==="compass"||j.lane==="quote").length,1);

 const rows=Array.from({length:605},(_,i)=>({datetime:new Date(Date.parse("2026-12-07")-i*7*86400000).toISOString().slice(0,10),close:100}));
 const meta={symbol:"SPY",interval:"1week",currency:"USD",type:"ETF",exchange_timezone:"America/New_York",mic_code:"ARCX"};
 let calls=0;const f=(async(url:URL|string)=>{calls++;const u=new URL(String(url));assert.equal(u.searchParams.get("interval"),"1week");assert.equal(u.searchParams.get("adjust"),"splits");return new Response(JSON.stringify({status:"ok",meta,values:rows}));}) as typeof fetch;
 const x=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},f,()=>clock);
 assert.equal(calls,1);assert.equal(x.receipt.results[0].status,"ACQUIRED");
 const stored=(x.cache as any).higherPeriodHistory.SPY["1week"];assert.equal(stored.rows.length,604);assert.equal(stored.rows.at(-1)[0],"2026-11-30");assert.equal(stored.provenance,"DIRECT_WEEKLY_EXPLICIT_ADJUST");
 assert.equal(planHostedMarket(x.cache,clock).filter(j=>j.lane==="weekly").length,0);
 const mismatch=(async()=>new Response(JSON.stringify({status:"ok",meta,values:rows.map(r=>({...r,close:120}))}))) as typeof fetch;
 const bad=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},mismatch,()=>clock);
 assert.equal(bad.receipt.results[0].status,"UNAVAILABLE");assert.equal((bad.cache as any).higherPeriodHistory,undefined);
 assert.ok(planHostedMarket({...cache,padding:"x".repeat(6700001)},clock).every(j=>j.lane!=="weekly"));
 const wrong=(async()=>new Response(JSON.stringify({status:"ok",meta:{...meta,mic_code:"XNYS"},values:rows}))) as typeof fetch;
 await assert.rejects(()=>fetchTwelveWeeklyClose("SPY","fixture","ARCX",wrong,()=>clock));
});
