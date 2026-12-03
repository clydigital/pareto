import test from "node:test";
import assert from "node:assert/strict";
import {parseTwelveQuote,fetchTwelveQuote,QUOTE_SYMBOLS} from "../collectors/twelve-data-quote.ts";
import {readModel} from "../web/read-model.ts";
const now=new Date("2026-12-03T15:00:00Z");
const fixture={symbol:"SPY",currency:"USD",mic_code:"ARCX",datetime:"2026-12-03",last_quote_at:Date.parse("2026-12-03T14:59:00Z")/1000,close:"105",previous_close:"100",is_market_open:true};
test("source timestamp drives quote independently of completed returns",()=>{
 const q=parseTwelveQuote("SPY",fixture,now,now)!;assert.equal(q.status,"RECENT");assert.ok(Math.abs(q.changePct!-5)<1e-9);
 const m=readModel({},now,{SPY:{payload:fixture,retrievedAt:now.toISOString()}}),r=m.rows.find(r=>r.symbol==="SPY")!;
 assert.equal(r.quote?.price,105);assert.equal(r.price,null);assert.equal(r.returns,null);assert.equal(r.scan,null);assert.equal(m.quoteCoverage.total,QUOTE_SYMBOLS.length);
});
test("wrong instrument, missing timestamp, future and old observations fail closed",()=>{
 assert.equal(parseTwelveQuote("QQQ",fixture,now,now),null);
 assert.equal(parseTwelveQuote("SPY",{...fixture,currency:"CAD"},now,now),null);
 assert.equal(parseTwelveQuote("SPY",{...fixture,last_quote_at:undefined},now,now),null);
 assert.equal(parseTwelveQuote("SPY",{...fixture,last_quote_at:+now/1000+1},now,now),null);
 assert.equal(parseTwelveQuote("SPY",fixture,now,new Date("2026-12-03T16:00:00Z"))?.status,"STALE");
});
test("closed session remains last-session quote, never advertised live",()=>{
 const end=new Date("2026-12-03T22:00:00Z"),p={...fixture,last_quote_at:Date.parse("2026-12-03T20:59:00Z")/1000,is_market_open:false};
 assert.equal(parseTwelveQuote("SPY",p,end,end)?.status,"LAST_SESSION");
});
test("direct provider transport does not put key in URL",async()=>{
 const f=(async(url,init)=>{assert.ok(!String(url).includes("fixture-key"));assert.equal(new Headers(init?.headers).get("Authorization"),"apikey fixture-key");return new Response(JSON.stringify(fixture));}) as typeof fetch;
 assert.equal((await fetchTwelveQuote("SPY","fixture-key",f,()=>now)).retrievedAt,now.toISOString());
});
