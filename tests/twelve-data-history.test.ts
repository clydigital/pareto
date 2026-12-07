import test from "node:test";
import assert from "node:assert/strict";
import {parseTwelveHistory,fetchTwelveHistory,packTwelveHistory} from "../collectors/twelve-data-history.ts";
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
test("bounded transport uses authorization header",async()=>{const mock=(async(url,init)=>{assert.equal(new URL(String(url)).searchParams.get("interval"),"1day");assert.equal(new URL(String(url)).searchParams.get("adjust"),"splits");assert.equal(new Headers(init?.headers).get("Authorization"),"apikey fixture");return new Response(JSON.stringify(make("SPY").payload));}) as typeof fetch;assert.equal((await fetchTwelveHistory("SPY","fixture",mock,1500,()=>now)).provider,"Twelve Data");});

test("stock identity is distinct from ETF; private packed representation preserves the validated candles and capture metadata",()=>{
 const x=make("TSLA");x.payload.meta.type="Common Stock";x.payload.meta.mic_code="XNGS";
 const stock=parseTwelveHistory("TSLA",x,now),packed=packTwelveHistory("TSLA",{...x,provenance:"CONNECTOR_CSV_PLUS_EXACT_REFERENCE"},now);
 assert.equal(stock.status,"CURRENT");assert.equal(packed.provenance,"CONNECTOR_CSV_PLUS_EXACT_REFERENCE");
 assert.deepEqual(parseTwelveHistory("TSLA",packed,now),stock);
 assert.throws(()=>parseTwelveHistory("TSLA",make("TSLA"),now));assert.throws(()=>parseTwelveHistory("NUKZ",{...x,payload:{...x.payload,meta:{...x.payload.meta,symbol:"NUKZ"}}},now));
 assert.throws(()=>parseTwelveHistory("TSLA",{...packed,payload:{...packed.payload,packedValues:[["2026-12-02",100,99,98,101]]}},now));
 const m=readModel({TSLA:packed},now);assert.equal(m.coverage.available,1);assert.equal(m.coverage.total,33);assert.equal(m.rows.find(r=>r.symbol==="TSLA")?.status,"INDICATIVE");
 assert.equal(m.rows.find(r=>r.symbol==="TSLA")?.scan?.observations.find(o=>o.frame==="D"&&o.period===200),undefined);
});

import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
test("long compressed history preserves exact numerical values and rejects corrupted encoding",()=>{
 const r=make("SPY");const days:string[]=[];for(let t=Date.parse("2026-12-02T00:00:00Z");days.length<1000;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)days.push(d);}
 r.payload.values=days.map((datetime,i)=>({datetime,open:String(100+i/107),high:String(101+i/107),low:String(99+i/107),close:String(100+i/107),volume:String(1000+i)}));
 const p=packTwelveHistory("SPY",r,now);assert.equal(p.payload.format,"PACKED_OHLC_GZIP_V2");assert.deepEqual(parseTwelveHistory("SPY",p,now),parseTwelveHistory("SPY",r,now));assert.throws(()=>parseTwelveHistory("SPY",{...p,payload:{...p.payload,compressedValues:"bad"}},now));
});

test("deep authorized history is not truncated to the old 1000-bar cache",()=>{const r=make("SPY");const days:string[]=[];for(let t=Date.parse("2026-12-02T00:00:00Z");days.length<2500;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)days.push(d);}r.payload.values=days.map((datetime,i)=>({datetime,open:String(100+i/107),high:String(101+i/107),low:String(99+i/107),close:String(100+i/107),volume:String(1000+i)}));const p=packTwelveHistory("SPY",{...r,depthRequested:2505},now);assert.equal(parseTwelveHistory("SPY",p,now).bars.length,2500);assert.deepEqual(parseTwelveHistory("SPY",p,now),parseTwelveHistory("SPY",r,now));});
