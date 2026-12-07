import test from "node:test";import assert from "node:assert/strict";
import {bulkSessions,parseGroupedDay,readBulkMarket,collectBulkMarket} from "../collectors/massive-bulk-market.ts";
const now=new Date("2026-12-05T12:00:00Z"),sessions=bulkSessions(now);
const raw=(day:string,price=100)=>({status:"OK",adjusted:false,results:[{T:"XLK",c:price,t:Date.parse(day+"T21:00:00Z")},{T:"SPY",c:200,t:Date.parse(day+"T21:00:00Z")},{T:"PRIVATE",c:5,t:Date.parse(day+"T21:00:00Z")}]});
test("six official sessions skip Thanksgiving and validate grouped price identity",()=>{
 assert.deepEqual(sessions,["2026-12-04","2026-12-03","2026-12-02","2026-12-01","2026-11-30","2026-11-27"]);
 const d=parseGroupedDay(raw(sessions[0]),sessions[0],now);
 assert.deepEqual(d.closes,{XLK:100,SPY:200});
 assert.throws(()=>parseGroupedDay({...raw(sessions[0]),adjusted:true},sessions[0],now));
 assert.throws(()=>parseGroupedDay(raw(sessions[1]),sessions[0],now));
});
test("1/3/5 returns require all intervening sessions; no provider mixing",()=>{
 const days=Object.fromEntries(sessions.map((s,i)=>[s,parseGroupedDay(raw(s,100-i),s,now)]));
 const cache={entries:{"bulk-market":{value:{days}}}};
 const r=readBulkMarket(cache,now).rows.find(x=>x.symbol==="XLK")!;
 assert.equal(r.close,100);assert.equal(r.returns[1],(100/99-1)*100);assert.equal(r.returns[3],(100/97-1)*100);assert.equal(r.returns[5],(100/95-1)*100);
 delete days[sessions[2]];
 const q=readBulkMarket(cache,now).rows.find(x=>x.symbol==="XLK")!;
 assert.equal(q.returns[3],null);assert.equal(q.returns[5],null);assert.notEqual(q.returns[1],null);
});
test("one bounded request per invocation and explicit approvals",async()=>{
 const cache={version:1,entries:{}},env={PARETO_MARKET_APPROVED:"yes",PARETO_BULK_MARKET:"yes",MASSIVE_API_KEY:"fixture"};
 let requests=0;const transport=(async(url:URL|string)=>{requests++;const d=new URL(String(url)).pathname.split("/").at(-1)!;return new Response(JSON.stringify(raw(d)),{status:200});}) as typeof fetch;
 assert.equal((await collectBulkMarket(cache,{},transport,()=>now)).status,"NOT_APPROVED");
 assert.equal(requests,0);
 const next=await collectBulkMarket(cache,env,transport,()=>now);assert.equal(next.status,"ACQUIRED");assert.equal(requests,1);assert.equal(readBulkMarket(next.cache,now).coveredSessions,1);
 const second=await collectBulkMarket(next.cache,env,transport,()=>now);assert.equal(requests,2);assert.equal(readBulkMarket(second.cache,now).coveredSessions,2);
});

import {importMarketSeed} from "../jobs/market-seed.ts";
test("connector bulk bootstrap uses all six sessions without replacing history",()=>{
 const seed={id:"connector-bulk-fixture",kind:"MASSIVE_GROUPED_CONNECTOR",adjusted:false,retrievedAt:now.toISOString(),days:sessions.map((s,i)=>({session:s,results:raw(s,100-i).results.filter(r=>r.T!=="PRIVATE")}))};
 const previous={version:1,entries:{"market-pilot":{value:{history:{SPY:{fixture:true}}}}}};
 const r=importMarketSeed(previous,seed,now);
 assert.equal(r.payload.connectorSeedId,seed.id);assert.equal(readBulkMarket(r.payload,now).coveredSessions,6);
 assert.equal(readBulkMarket(r.payload,now).rows.find(x=>x.symbol==="XLK")!.returns[5],(100/95-1)*100);
 assert.deepEqual(r.payload.entries["market-pilot"],previous.entries["market-pilot"]);
 assert.throws(()=>importMarketSeed(previous,{...seed,adjusted:true},now));
 assert.throws(()=>importMarketSeed(previous,{...seed,days:[...seed.days.slice(0,5),seed.days[0]]},now));
 assert.throws(()=>importMarketSeed(previous,{...seed,days:seed.days.map((d,i)=>i?d:{...d,results:raw(d.session).results})},now));
});

test("bulk projection emits exact four closes only when every session exists",()=>{const days=Object.fromEntries(sessions.map((s,i)=>[s,parseGroupedDay(raw(s,100-i),s,now)]));const cache={entries:{"bulk-market":{value:{days}}}};const row=()=>readBulkMarket(cache,now).rows.find(x=>x.symbol==="XLK")!;assert.deepEqual(row().closeHistory,[{date:sessions[3],close:97},{date:sessions[2],close:98},{date:sessions[1],close:99},{date:sessions[0],close:100}]);delete days[sessions[2]];assert.deepEqual(row().closeHistory,[]);});

import {BULK_SYMBOLS,PUBLIC_RESEARCH_US} from "../collectors/massive-bulk-market.ts";
test("public research universe excludes non-US aliases, crypto and unresolved warrants",()=>{
 assert.equal(PUBLIC_RESEARCH_US.length,92);
 assert.equal(BULK_SYMBOLS.length,new Set(BULK_SYMBOLS).size);
 for(const s of ["AAPL","ADBE","GDX","TSM","ZROZ"])assert.ok(BULK_SYMBOLS.includes(s));
 for(const s of ["BTC","DAYANG","6742UW","ASML.AS","1164.HK","PRIVATE"])assert.ok(!BULK_SYMBOLS.includes(s));
 const result=parseGroupedDay({status:"OK",adjusted:false,results:[{T:"ADBE",c:100,t:Date.parse(sessions[0]+"T21:00:00Z")},{T:"PRIVATE",c:99,t:Date.parse(sessions[0]+"T21:00:00Z")}]},sessions[0],now);
 assert.deepEqual(result.closes,{ADBE:100});
});
test("new session wins over partial older sessions without adding requests",async()=>{
 const old=sessions[1],cache={version:1,entries:{"bulk-market":{value:{days:{[old]:parseGroupedDay(raw(old),old,now)},attempts:{}}}}};
 let calls=0;const transport=(async(url:URL|string)=>{calls++;const d=new URL(String(url)).pathname.split("/").at(-1)!;assert.equal(d,sessions[0]);return new Response(JSON.stringify(raw(d)),{status:200});}) as typeof fetch;
 const next=await collectBulkMarket(cache,{PARETO_MARKET_APPROVED:"yes",PARETO_BULK_MARKET:"yes",MASSIVE_API_KEY:"fixture"},transport,()=>now);
 assert.equal(calls,1);assert.equal(next.status,"ACQUIRED");
});
