import test from "node:test";
import assert from "node:assert/strict";
import {parseTwelveHistory,fetchTwelveHistory} from "../collectors/twelve-data-history.ts";
import {readModel} from "../web/read-model.ts";
import {analyzeEtfDivergences} from "../core/history-divergence.ts";
const now=new Date("2026-12-03T09:15:00Z");
const dates=["2026-12-02","2026-12-01","2026-11-30","2026-11-27","2026-11-25","2026-11-24"];
const make=(symbol:string)=>({provider:"Twelve Data",retrievedAt:now.toISOString(),payload:{status:"ok",meta:{symbol,interval:"1day",currency:"USD",type:"ETF",exchange_timezone:"America/New_York",mic_code:"ARCX"},values:dates.map((datetime,i)=>({datetime,open:String(100-i),high:String(101-i),low:String(99-i),close:String(100-i),volume:"1000"}))}});
test("completed ETF histories share analytics; early close and holiday respected",()=>{
 const spy=parseTwelveHistory("SPY",make("SPY"),now);assert.equal(spy.status,"CURRENT");assert.equal(spy.bars.length,6);assert.equal(spy.asOf,"2026-12-02");
 const m=readModel({SPY:make("SPY"),QQQ:make("QQQ")},now);assert.equal(m.coverage.available,2);assert.ok(m.rows.find(r=>r.symbol==="SPY")?.returns?.[5]);assert.ok(m.rows.find(r=>r.symbol==="SPY")?.scan);
 const q=parseTwelveHistory("QQQ",make("QQQ"),now);assert.equal(analyzeEtfDivergences([spy,q],now).status,"INDICATIVE");assert.equal(analyzeEtfDivergences([spy,{...q,source:"yahoo-secondary"}],now).status,"UNAVAILABLE");
});
test("rejects missing metadata, duplicates and wrong identity; excludes unfinished session",()=>{
 const r=make("SPY");assert.throws(()=>parseTwelveHistory("QQQ",r,now));assert.throws(()=>parseTwelveHistory("SPY",{...r,payload:{...r.payload,meta:{...r.payload.meta,type:"Stock"}}},now));assert.throws(()=>parseTwelveHistory("SPY",{...r,payload:{...r.payload,values:[...r.payload.values,r.payload.values[0]]}},now));
 const current={...r.payload.values[0],datetime:"2026-12-03"};assert.equal(parseTwelveHistory("SPY",{...r,payload:{...r.payload,values:[current,...r.payload.values]}},now).bars.length,6);
});
test("bounded transport uses authorization header",async()=>{const mock=(async(url,init)=>{assert.equal(new URL(String(url)).searchParams.get("interval"),"1day");assert.equal(new Headers(init?.headers).get("Authorization"),"apikey fixture");return new Response(JSON.stringify(make("SPY").payload));}) as typeof fetch;assert.equal((await fetchTwelveHistory("SPY","fixture",mock,1500,()=>now)).provider,"Twelve Data");});
