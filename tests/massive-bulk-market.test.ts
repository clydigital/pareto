import test from "node:test";import assert from "node:assert/strict";
import {retainedBulkSessions,BULK_RETAIN_SESSIONS,bulkSessions,parseGroupedDay,readBulkMarket,collectBulkMarket,groupedReleaseDue} from "../collectors/massive-bulk-market.ts";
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
 assert.equal(PUBLIC_RESEARCH_US.length,107);
 assert.equal(BULK_SYMBOLS.length,new Set(BULK_SYMBOLS).size);
 for(const s of ["AAPL","ADBE","GDX","TSM","ZROZ","AKAM","ALAB","APLD","DHI","DKNG","F","HPE","HUT","LEN","MOS","MRVL","PEP","QUBT","RCL","SCHW"])assert.ok(BULK_SYMBOLS.includes(s));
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

test("provider EOD release clock is ET and handles winter and summer",()=>{
 assert.equal(groupedReleaseDue("2026-12-08",new Date("2026-12-09T01:14:59Z")),false);
 assert.equal(groupedReleaseDue("2026-12-08",new Date("2026-12-09T01:15:00Z")),true);
 assert.equal(groupedReleaseDue("2026-07-20",new Date("2026-07-21T00:14:59Z")),false);
 assert.equal(groupedReleaseDue("2026-07-20",new Date("2026-07-21T00:15:00Z")),true);
 assert.equal(groupedReleaseDue("2026-12-07",new Date("2026-12-08T22:00:00Z")),true);
});
test("early collection never reserves latest session cooldown; it collects latest after release",async()=>{
 const early=new Date("2026-12-08T22:00:00Z"),ready=new Date("2026-12-09T01:15:00Z"),latest=bulkSessions(early)[0];
 assert.equal(latest,"2026-12-08");
 const env={PARETO_MARKET_APPROVED:"yes",PARETO_BULK_MARKET:"yes",MASSIVE_API_KEY:"fixture"};
 const days=Object.fromEntries(bulkSessions(early).slice(1).map(session=>[session,{session,retrievedAt:early.toISOString(),closes:Object.fromEntries(BULK_SYMBOLS.map(s=>[s,100]))}]));
 const cache={version:1,entries:{"bulk-market":{value:{days,attempts:{}}}}};let calls=0;
 const transport=(async(url:URL|string)=>{calls++;assert.equal(new URL(String(url)).pathname.split("/").at(-1),latest);return new Response(JSON.stringify(raw(latest)),{status:200});}) as typeof fetch;
 const before=await collectBulkMarket(cache,env,transport,()=>early);
 assert.equal(before.status,"NOT_DUE");assert.equal(before.reason,"WAITING_PROVIDER_EOD");assert.equal(calls,0);
 const after=await collectBulkMarket(before.cache,env,transport,()=>ready);
 assert.equal(after.status,"ACQUIRED");assert.equal(after.session,latest);assert.equal(calls,1);
});
test("safe grouped failure diagnostics distinguish HTTP and parse errors without leaking bodies",async()=>{
 const env={PARETO_MARKET_APPROVED:"yes",PARETO_BULK_MARKET:"yes",MASSIVE_API_KEY:"fixture"},cache={version:1,entries:{}};
 for(const [code,body,reason] of [[403,"private response","HTTP_403"],[429,"private response","HTTP_429"],[200,"not json","INVALID_JSON"],[200,JSON.stringify({status:"OK",adjusted:true,results:[]}),"INVALID_GROUPED_RESPONSE"]] as const){
  let calls=0;const transport=(async()=>{calls++;return new Response(body,{status:code});}) as typeof fetch;
  const r=await collectBulkMarket(cache,env,transport,()=>now);
  assert.equal(r.status,"UNAVAILABLE");assert.equal(r.reason,reason);assert.equal(calls,1);assert.ok(!JSON.stringify(r).includes("private response"));
 }
});

test("one latest grouped session repairs existing five days without re-downloading or fabricating previous data",()=>{
 const days=Object.fromEntries(sessions.slice(1).map((session,i)=>[session,parseGroupedDay(raw(session,99-i),session,now)]));
 const cache={version:1,entries:{"bulk-market":{value:{days,attempts:{}}}}};
 const seed={id:"connector-repair-fixture",kind:"MASSIVE_GROUPED_CONNECTOR",adjusted:false,retrievedAt:now.toISOString(),days:[{session:sessions[0],results:raw(sessions[0]).results.filter(r=>r.T!=="PRIVATE")}]};
 const r=importMarketSeed(cache,seed,now);
 assert.equal(readBulkMarket(r.payload,now).coveredSessions,6);assert.equal(readBulkMarket(r.payload,now).rows.find(x=>x.symbol==="XLK")?.returns[5],(100/95-1)*100);
 assert.deepEqual(r.payload.entries["bulk-market"].value.days[sessions[1]],days[sessions[1]]);
 assert.equal(r.payload.entries["bulk-market"].value.attempts[sessions[0]],now.toISOString());
 assert.throws(()=>importMarketSeed(cache,{...seed,days:[{session:sessions[1],results:raw(sessions[1]).results.filter(r=>r.T!=="PRIVATE")}]},now));
});
test("connector repair retains real quote observation and expires on the normal quote clock",()=>{
 const seed={id:"connector-quote-repair",kind:"MASSIVE_GROUPED_CONNECTOR",adjusted:false,retrievedAt:now.toISOString(),days:[{session:sessions[0],results:raw(sessions[0]).results.filter(r=>r.T!=="PRIVATE")}],
 compassRecords:[{id:"XAUUSD",provider:"Twelve Data",retrievedAt:now.toISOString(),payload:{symbol:"XAU/USD",exchange:"Forex",is_market_open:true,close:100,previous_close:99,last_quote_at:Math.floor(+now/1000)-60}}]};
 const r=importMarketSeed({version:1,entries:{}},seed,now);
 assert.equal(r.payload.entries["market-pilot"].value.compass.XAUUSD.payload.last_quote_at,Math.floor(+now/1000)-60);
 assert.equal(r.results.at(-1)?.status,"ACQUIRED");
 assert.throws(()=>importMarketSeed({version:1,entries:{}},{...seed,compassRecords:[{...seed.compassRecords[0],provider:"other"}]},now));
});

test("retained closes support a rolling quarter without historical requests or relaxed gap checks",async()=>{
 const dates=retainedBulkSessions(now);
 assert.equal(dates.length,BULK_RETAIN_SESSIONS);
 const days=Object.fromEntries(dates.map((session,i)=>[session,{session,retrievedAt:now.toISOString(),closes:{XLK:200-i}}]));
 const cache={version:1,entries:{"bulk-market":{value:{days,attempts:{}}}}};
 const row=(c:any)=>readBulkMarket(c,now).rows.find(x=>x.symbol==="XLK")!;
 assert.equal(row(cache).longReturns[21],(200/179-1)*100);
 assert.equal(row(cache).longReturns[63],(200/137-1)*100);
 assert.equal(row(cache).bridgeCloses.length,15);
 delete days[dates[40]];
 assert.equal(row(cache).longReturns[63],null);
 assert.notEqual(row(cache).longReturns[21],null);
 let calls=0;
 const next=await collectBulkMarket(cache,{PARETO_MARKET_APPROVED:"yes",PARETO_BULK_MARKET:"yes",MASSIVE_API_KEY:"fixture"},(async(url:URL|string)=>{calls++;const d=new URL(String(url)).pathname.split("/").at(-1)!;assert.ok(sessions.includes(d));return new Response(JSON.stringify(raw(d)));}) as typeof fetch,()=>now);
 assert.equal(calls,1);
 assert.ok((next.cache as any).entries["bulk-market"].value.days[dates[64]]);
});
test("retention calendar boundary preserves available verified sessions",()=>{
 const d=retainedBulkSessions(new Date("2026-01-06T02:00:00Z"));
 assert.deepEqual(d,["2026-01-05","2026-01-02"]);
});

test("grouped OHLC retains actual candles and leaves missing or invalid fields close-only",()=>{
 const candle=(day:string,c:number)=>({T:"XLK",o:c-1,h:c+2,l:c-2,c,v:1000,t:Date.parse(day+"T21:00:00Z")});
 const first=sessions[0],prior=sessions[1];
 const current=parseGroupedDay({status:"OK",adjusted:false,results:[candle(first,100),{...candle(first,200),T:"SPY",h:190},{...candle(first,90),T:"PRIVATE"}]},first,now);
 assert.deepEqual(current.closes,{XLK:100,SPY:200});
 assert.deepEqual(current.ohlc?.XLK,[99,102,98,100,1000,now.toISOString()]);
 assert.equal(current.ohlc?.SPY,undefined);assert.equal(current.ohlc?.PRIVATE,undefined);
 const older=parseGroupedDay({status:"OK",adjusted:false,results:[candle(prior,98)]},prior,now);
 const cache={entries:{"bulk-market":{value:{days:{[first]:current,[prior]:older}}}}};
 const rows=readBulkMarket(cache,now).rows,x=rows.find(r=>r.symbol==="XLK")!;
 assert.equal(x.ohlcSessions,2);assert.equal(x.groupedStructure?.source,"massive-grouped-unadjusted");
 assert.equal(x.groupedStructure?.levels.find(l=>l.label==="Previous day high")?.value,100);
 assert.equal(x.groupedStructure?.atr14,null);
 assert.equal(rows.find(r=>r.symbol==="SPY")?.groupedStructure,null);
 assert.equal(readBulkMarket(cache,now).ohlcLatest,1);
});
test("partial grouped revisions preserve matching candle clocks and discard mismatched close",async()=>{
 const session=sessions[0],earlier=new Date(+now-3600000);
 const initial=parseGroupedDay({status:"OK",adjusted:false,results:[{T:"XLK",o:99,h:102,l:98,c:100,v:1000,t:Date.parse(session+"T21:00:00Z")}]},session,earlier);
 const cache={version:1,entries:{"bulk-market":{value:{days:{[session]:initial},attempts:{}}}}};
 const env={PARETO_MARKET_APPROVED:"yes",PARETO_BULK_MARKET:"yes",MASSIVE_API_KEY:"fixture"};
 // Seed repair uses the same merge rules as unattended collection.
 const seed=(price:number)=>({id:"connector-candle-repair",kind:"MASSIVE_GROUPED_CONNECTOR",adjusted:false,retrievedAt:now.toISOString(),days:[{session,results:raw(session,price).results.filter(r=>r.T!=="PRIVATE")}]});
 const same=importMarketSeed(cache,seed(100),now).payload;
 assert.equal(same.entries["bulk-market"].value.days[session].ohlc.XLK[5],earlier.toISOString());
 const corrected=importMarketSeed(cache,seed(101),now).payload;
 assert.equal(corrected.entries["bulk-market"].value.days[session].ohlc?.XLK,undefined);
 assert.equal(corrected.entries["bulk-market"].value.days[session].closes.XLK,101);
 let calls=0;
 const fresh=await collectBulkMarket({version:1,entries:{},padding:"x".repeat(6700000)},env,(async()=>{calls++;return new Response(JSON.stringify({status:"OK",adjusted:false,results:[{T:"XLK",o:99,h:102,l:98,c:100,t:Date.parse(session+"T21:00:00Z")}]}));}) as typeof fetch,()=>now);
 assert.equal(calls,1);assert.equal(fresh.status,"ACQUIRED");
 const d=(fresh.cache as any).entries["bulk-market"].value.days[session];
 assert.equal(d.closes.XLK,100);assert.equal(d.ohlc,undefined);
});
