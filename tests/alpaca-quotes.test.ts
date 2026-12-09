import {test} from "node:test";
import assert from "node:assert/strict";
import {alpacaTrade,parseAlpacaSnapshots,collectAlpacaQuotes,readAlpacaQuotes,preferScanQuote} from "../collectors/alpaca-quotes.ts";
const now=new Date("2026-12-09T20:00:00Z");
const raw={SPY:{latestTrade:{p:680,t:"2026-12-09T19:59:00.123456789Z"}},QQQ:{latestTrade:{p:550,t:"2026-12-09T20:01:00Z"}}};
test("exact IEX batch trade timestamps, no previous-close or consolidated inference",()=>{
 const rows=parseAlpacaSnapshots(raw,now);
 assert.deepEqual(Object.keys(rows),["SPY"]);
 const q=alpacaTrade("SPY",rows.SPY,now)!;
 assert.equal(q.source,"Alpaca IEX");assert.equal(q.status,"RECENT");assert.equal(q.previousClose,null);assert.equal(q.changePct,null);
 assert.equal(alpacaTrade("SPY",rows.SPY,new Date(+now+16*60000))?.status,"STALE");
 assert.equal(preferScanQuote({...q,source:"Twelve Data"},q)?.source,"Twelve Data");
});
test("owner opt-in, one batch, cooldown and no raw persistence",async()=>{
 let calls=0;const tx=async(u:any,init:any)=>{calls++;assert.equal(new URL(u).searchParams.get("feed"),"iex");assert.equal(new URL(u).searchParams.get("symbols")?.split(",").length,39);assert.equal(init.headers["APCA-API-KEY-ID"],"fixture");return Response.json(raw);};
 const env={ALPACA_API_KEY:"fixture",ALPACA_SECRET_KEY:"fixture-secret",PARETO_ALPACA_PRIVATE_APPROVED:"yes"};
 assert.equal((await collectAlpacaQuotes({}, {},tx,()=>now)).status,"NOT_APPROVED");
 const a=await collectAlpacaQuotes({},env,tx,()=>now);assert.equal(a.status,"UPDATED");assert.equal(calls,1);assert.equal(readAlpacaQuotes(a.cache,now).SPY?.price,680);
 assert.ok(!JSON.stringify(a.cache).includes("fixture-secret"));assert.equal((await collectAlpacaQuotes(a.cache,env,tx,()=>new Date(+now+60000))).status,"COOLDOWN");
 const off=await collectAlpacaQuotes(a.cache,{},tx,()=>now);assert.deepEqual(readAlpacaQuotes(off.cache,now),{});
});
