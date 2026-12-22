import test from "node:test";import assert from "node:assert/strict";import {collectHostedMarket,marketInput} from "../jobs/hosted-market-pilot.ts";
const cache={version:1,entries:{}},now=new Date("2026-12-04T18:00:00Z");
test("unapproved or absent key never calls providers",async()=>{let calls=0;const f=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;const x=await collectHostedMarket(cache,{},f,()=>now);assert.equal(x.receipt.status,"NOT_APPROVED");await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes"},f,()=>now);assert.equal(calls,0);});
test("provider block stops run; scope keeps allowlisted symbols only",async()=>{let calls=0;const f=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;const x=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},f,()=>now);assert.equal(calls,1);assert.equal(x.receipt.attempts,1);assert.equal(x.receipt.results.length,6);assert.deepEqual(marketInput({entries:{"market-pilot":{value:{history:{SPY:{},PRIVATE:{}}}}}}).history,{SPY:{}});});

import {planHostedMarket} from "../jobs/hosted-market-pilot.ts";
test("fresh attempts are not repeated, initial due jobs are mixed",()=>{const a=planHostedMarket(cache,now);assert.equal(a.length,6);assert.equal(a.filter(x=>x.lane==="history").length,4);const lastTried=Object.fromEntries(a.map(x=>[x.key,now.toISOString()]));const b=planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},now);assert.ok(b.every(x=>!lastTried[x.key]));});

test("new priority histories are allowlisted without expanding six-request reservation",()=>{const a=marketInput({entries:{"market-pilot":{value:{history:{TSLA:{},TTWO:{},NUKZ:{},PRIVATE:{}}}}}});assert.deepEqual(Object.keys(a.history),["TSLA","TTWO","NUKZ"]);const lastTried=Object.fromEntries(["SPY","QQQ","SMH","RSP","IWM","GLD"].map(s=>["history|"+s,now.toISOString()]));const p=planHostedMarket({entries:{"market-pilot":{value:{lastTried}}}},now);assert.equal(p.length,6);assert.deepEqual(p.filter(x=>x.lane==="history").map(x=>x.symbol),["HYG","LQD","XLK","XLP"]);});

import {HISTORY,DEEP_HISTORY_BARS,COMPACT_HISTORY_BARS,STANDARD_HISTORY_BARS,historyDepth} from "../jobs/hosted-market-pilot.ts";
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
test("routine planner never reserves weekly EMA acquisition or displaces daily prices",async()=>{
 const clock=new Date("2026-12-08T02:00:00Z"),dates:string[]=[];
 for(let t=Date.parse("2026-12-07");dates.length<250;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)dates.unshift(d);}
 const raw={provider:"Twelve Data",retrievedAt:clock.toISOString(),depthRequested:2505,provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST",adjustmentRequested:"splits",payload:{status:"ok",meta:{symbol:"SPY",interval:"1day",currency:"USD",type:"ETF",exchange_timezone:"America/New_York",mic_code:"ARCX"},values:dates.map(datetime=>({datetime,open:100,high:101,low:99,close:100,volume:1000}))}};
 const history={...Object.fromEntries(HISTORY.slice(0,25).map(s=>[s,{}])),SPY:raw};
 const lastTried=Object.fromEntries([...HISTORY.map(s=>"history|"+s),...["XAUUSD","USDJPY","EURUSD","SEMIS"].map(s=>"compass|"+s),...["TSLA","TTWO","XYL","SMR","NUKZ","GRAB"].map(s=>"quote|"+s)].map(k=>[k,clock.toISOString()]));
 const cache={version:1,entries:{"market-pilot":{value:{history,lastTried}}}};
 const plan=planHostedMarket(cache,clock);
 assert.equal(plan.length,0);
 const busy={version:1,entries:{"market-pilot":{value:{history,lastTried:{"history|SPY":clock.toISOString()}}}}};
 const busyPlan=planHostedMarket(busy,clock);
 assert.equal(busyPlan.length,6);
 assert.ok(busyPlan.every(j=>j.lane!=="weekly"));
 assert.ok(busyPlan.filter(j=>j.lane==="history").length>=4);
 const retained={...cache,higherPeriodHistory:{SPY:{"1week":{rows:[["2026-11-30",100]]}}}};
 let calls=0;
 const result=await collectHostedMarket(retained,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},(async()=>{calls++;throw Error("unexpected request");}) as typeof fetch,()=>clock);
 assert.equal(calls,0);
 assert.deepEqual((result.cache as any).higherPeriodHistory,retained.higherPeriodHistory);
 const rows=Array.from({length:605},(_,i)=>({datetime:new Date(Date.parse("2026-12-07")-i*7*86400000).toISOString().slice(0,10),close:100}));
 const meta={symbol:"SPY",interval:"1week",currency:"USD",type:"ETF",exchange_timezone:"America/New_York",mic_code:"XNYS"};
 const wrong=(async()=>new Response(JSON.stringify({status:"ok",meta,values:rows}))) as typeof fetch;
 await assert.rejects(()=>fetchTwelveWeeklyClose("SPY","fixture","ARCX",wrong,()=>clock));
});

test("ordinary history seeds cover one year while retaining frozen depth and longer existing history",()=>{
 assert.equal(STANDARD_HISTORY_BARS,265);
 for(const s of ["XLB","XLC","XLRE","XLU","XLV","TTWO","XYL","AAPL"])assert.equal(historyDepth(s),STANDARD_HISTORY_BARS,s);
 for(const s of ["XLY","XLP","XLK","XLE","HYG","LQD","NVDA","MSFT","UUP","TLT"])assert.equal(historyDepth(s),COMPACT_HISTORY_BARS,s);
 for(const s of ["SPY","QQQ","SMH","RSP","IWM","GLD"])assert.equal(historyDepth(s),DEEP_HISTORY_BARS,s);
 assert.equal(studyRepairDepth("XLB",1000),1005);
 assert.equal(studyRepairDepth("XLB",1400),1405);
 assert.equal(studyRepairDepth("XLB",0),STANDARD_HISTORY_BARS);
});

import {targetedHistoryPlan} from "../jobs/hosted-market-pilot.ts";
test("explicit repair is allowlisted, bounded, daily-only and respects per-symbol cooldown",()=>{
 assert.deepEqual(targetedHistoryPlan(cache,"SPY, QQQ, GLD",now).map(j=>j.symbol),["SPY","QQQ","GLD"]);
 assert.throws(()=>targetedHistoryPlan(cache,"SPY,SPY",now));
 assert.throws(()=>targetedHistoryPlan(cache,"SPY,UNKNOWN",now));
 assert.throws(()=>targetedHistoryPlan(cache,"SPY,QQQ,GLD,SMH,IWM,RSP,TLT",now));
 const recent={version:1,entries:{"market-pilot":{value:{lastTried:{"history|SPY":now.toISOString()}}}}};
 assert.deepEqual(targetedHistoryPlan(recent,"SPY,QQQ",now).map(j=>j.symbol),["QQQ"]);
});
test("manual targeted collection requests full-depth split-adjusted exact daily history; scheduled collection ignores targets",async()=>{
 const calls:URL[]=[];
 const f=(async(url:URL|string)=>{calls.push(new URL(String(url)));return new Response("",{status:429});}) as typeof fetch;
 const env={PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture",GITHUB_EVENT_NAME:"workflow_dispatch",PARETO_PERSIST_MODE:"collect",PARETO_HISTORY_TARGETS:"GLD,QQQ"};
 const x=await collectHostedMarket(cache,env,f,()=>now);
 assert.equal(calls.length,1);
 assert.equal(calls[0].searchParams.get("symbol"),"GLD");
 assert.equal(calls[0].searchParams.get("adjust"),"splits");
 assert.equal(calls[0].searchParams.get("interval"),"1day");
 assert.equal(calls[0].searchParams.get("outputsize"),String(DEEP_HISTORY_BARS));
 assert.deepEqual(x.receipt.results.map(r=>r.id),["GLD","QQQ"]);
 calls.length=0;
 await collectHostedMarket(cache,{...env,GITHUB_EVENT_NAME:"schedule"},f,()=>now);
 assert.equal(calls[0].searchParams.get("symbol"),"SPY");
});

import {DESK_HISTORY,planDecisionDesk} from "../jobs/hosted-market-pilot.ts";
test("focused desk rotates all eleven sectors within four existing six-call slots",()=>{
 const t=new Date("2026-12-07T02:00:00Z"),lastTried:Record<string,string>={},visited=new Set<string>();
 for(let i=0;i<4;i++){
  const at=new Date(+t+i*6*3600000);
  const plan=planDecisionDesk({entries:{"market-pilot":{value:{lastTried}}}},at);
  assert.ok(plan.length<=6);
  for(const j of plan){lastTried[j.key]=at.toISOString();if(j.lane==="history")visited.add(j.symbol);else assert.equal(j.lane,"compass");}
 }
 assert.equal(DESK_HISTORY.filter(s=>s.startsWith("XL")).length,11);
 assert.deepEqual(visited,new Set(DESK_HISTORY));
});
test("scheduled collection uses focused mode and preserves provider stop",async()=>{
 let calls=0;
 const f=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;
 const x=await collectHostedMarket(cache,{GITHUB_EVENT_NAME:"schedule",PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},f,()=>now);
 assert.equal(calls,1);assert.equal(x.receipt.attempts,1);
 assert.ok(x.receipt.results.every(r=>DESK_HISTORY.includes(r.id as typeof DESK_HISTORY[number])||["XAUUSD","USDJPY","EURUSD","SEMIS"].includes(r.id)));
});
