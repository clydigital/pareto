import test from "node:test";
import assert from "node:assert/strict";
import {parseCompassQuote,fetchCompassQuote} from "../collectors/compass-quotes.ts";
import {readModel} from "../web/read-model.ts";
const now=new Date("2026-12-03T09:15:00Z"),at=Date.parse("2026-12-03T09:14:00Z")/1000,retrievedAt=now.toISOString();
const fx={provider:"Twelve Data",retrievedAt,payload:{symbol:"EUR/USD",exchange:"Forex",close:"1.08",previous_close:"1.09",last_quote_at:at,is_market_open:true}};
const idx={provider:"FMP",retrievedAt,payload:[{symbol:"^GSPC",exchange:"INDEX",price:7400,previousClose:7410,timestamp:Date.parse("2026-12-02T21:00:00Z")/1000}]};
test("exact FX and index identities, source session, no synthetic values",()=>{
 assert.equal(parseCompassQuote("EURUSD",fx,now).status,"RECENT");assert.equal(parseCompassQuote("USDJPY",fx,now).price,null);assert.equal(parseCompassQuote("SPX",idx,now).status,"LAST_SESSION");assert.equal(parseCompassQuote("NDX",idx,now).price,null);
 const m=readModel({},now,{},{},{EURUSD:fx,SPX:idx});assert.equal(m.compassQuoteCoverage.available,2);assert.equal(m.compassQuotes.length,6);assert.equal(m.coverage.available,0);
});
test("future and stale data never become recent",()=>{assert.equal(parseCompassQuote("EURUSD",{...fx,payload:{...fx.payload,last_quote_at:at+120}},now).price,null);assert.equal(parseCompassQuote("EURUSD",fx,new Date("2026-12-03T10:15:00Z")).status,"STALE");assert.equal(parseCompassQuote("EURUSD",{...fx,payload:{...fx.payload,is_market_open:false}},now).changePct,null);});
test("direct provider fetch preserves identity and hides transport errors",async()=>{const mock=(async(url,init)=>{assert.equal(new URL(String(url)).searchParams.get("symbol"),"EUR/USD");assert.equal(new Headers(init?.headers).get("Authorization"),"apikey fixture");return new Response(JSON.stringify(fx.payload));}) as typeof fetch;assert.equal((await fetchCompassQuote("EURUSD","fixture",mock,()=>now)).provider,"Twelve Data");await assert.rejects(fetchCompassQuote("SPX","fixture",(async()=>{throw Error("credential")}) as typeof fetch,()=>now),/Quote transport unavailable/);});
