import test from "node:test";
import assert from "node:assert/strict";
import {parseFourH,planFourHWatch,fourHCacheKey,validateFourHReadFreshness} from "../core/bluebelly-4h-levels.ts";
const now=new Date("2026-11-26T05:00:00Z");
const end=Date.parse("2026-11-26T04:00:00Z");
const values=Array.from({length:105},(_,i)=>({datetime:new Date(end-(104-i)*14400000).toISOString().slice(0,19).replace("T"," "),close:String(100+i)}));
const payload=(v=values)=>({meta:{symbol:"XAU/USD",interval:"4h",currency_base:"XAU",currency_quote:"USD"},values:v});
test("only elapsed UTC windows are admitted; common EMA periods remain intact",()=>{
 const x=parseFourH(payload(),"XAU/USD",now);
 assert.equal(x.status,"INDICATIVE");assert.equal(x.asOf,"2026-11-26T04:00:00.000Z");assert.equal(x.sampleCount,104);assert.equal(x.close,203);
 assert.equal(x.bands[0].status,"READY");assert.equal(x.bands[3].status,"INSUFFICIENT");
});
test("duplicates, future timestamps, overlap and listing mismatch fail closed",()=>{
 assert.equal(parseFourH(payload([...values,values[0]]),"XAU/USD",now).status,"INVALID_HISTORY");
 assert.equal(parseFourH(payload([...values,{datetime:"2026-11-26 08:00:00",close:"200"}]),"XAU/USD",now).status,"INVALID_HISTORY");
 assert.equal(parseFourH(payload(),"USD/JPY",now).status,"INVALID_HISTORY");
 assert.equal(parseFourH(payload([...values,{datetime:"2026-11-25 23:00:00",close:"200"}]),"XAU/USD",now).status,"INVALID_HISTORY");
});
test("gaps are explicit and stale history remains non-actionable",()=>{
 assert.equal(parseFourH(payload(values.filter((_,i)=>i!==50)),"XAU/USD",now).gapCount,1);
 assert.equal(parseFourH(payload(values.slice(0,-5)),"XAU/USD",now).status,"STALE");
});
test("4H boundary events require ready, adjacent elapsed windows",()=>{
 const end=Date.parse("2026-11-26T00:00:00Z");
 const series=Array.from({length:105},(_,i)=>({datetime:new Date(end-(104-i)*14400000).toISOString().slice(0,19).replace("T"," "),close:String(i===104?110:100)}));
 const r=parseFourH(payload(series),"XAU/USD",now);
 assert.ok(r.events.some(e=>e.period===20&&e.kind==="CROSS"&&e.boundary==="upper"&&e.direction==="up"));
 assert.equal(parseFourH(payload(series.filter((_,i)=>i!==103)),"XAU/USD",now).events.length,0);
 assert.equal(parseFourH(payload(series),"XAU/USD",new Date("2026-11-27T05:00:00Z")).events.length,0);
});

test("priority batch planning deduplicates, excludes unsupported, caps fanout and never repeats core",()=>{
 const allowed=["NVDA","PWR","AMD","MU","AVGO","TTWO","TLT","SPY"];
 const priority=["pwr","NVDA","PWR","MAA","SPY","AMD","MU","AVGO","TTWO","TLT","BAD"];
 const a=planFourHWatch(priority,allowed,"1");
 assert.deepEqual(a.symbols,["PWR","NVDA","AMD","MU","AVGO","TTWO"]);
 assert.deepEqual(a.excluded,["MAA","BAD"]);assert.equal(a.batches,2);
 assert.deepEqual(planFourHWatch(priority,allowed,"2").symbols,["TLT"]);
 assert.equal(planFourHWatch(priority,allowed,"999").symbols.length,0);
 assert.equal(planFourHWatch(priority,allowed,undefined).symbols.length,0);
 assert.equal(planFourHWatch(priority,allowed,"scan").symbols.length,6);
});

test("US 4H session close, Thanksgiving and early-close continuity",()=>{
 const bar=(datetime:string,close=100)=>({datetime,close:String(close)});
 const pwr=(v:ReturnType<typeof bar>[])=>({meta:{symbol:"PWR",interval:"4h",currency:"USD"},values:v});
 // Synthetic regular-session seed, official recent window covers Nov 25 and Nov 27.
 const recent=[bar("2026-11-25 14:30:00"),bar("2026-11-25 18:30:00"),bar("2026-11-27 14:30:00",110)];
 const holiday=parseFourH(pwr(recent.slice(0,2)),"PWR",new Date("2026-11-26T22:00:00Z"));
 assert.equal(holiday.status,"INDICATIVE");assert.equal(holiday.asOf,"2026-11-25T21:00:00.000Z");assert.equal(holiday.gapCount,0);
 const before=parseFourH(pwr(recent),"PWR",new Date("2026-11-27T17:59:00Z"));
 assert.equal(before.sampleCount,2);
 const after=parseFourH(pwr(recent),"PWR",new Date("2026-11-27T18:00:00Z"));
 assert.equal(after.sampleCount,3);assert.equal(after.asOf,"2026-11-27T18:00:00.000Z");assert.equal(after.gapCount,0);
 assert.equal(parseFourH(pwr(recent.filter((_,i)=>i!==1)),"PWR",new Date("2026-11-27T18:00:00Z")).gapCount,1);
 assert.equal(parseFourH(pwr(recent.slice(0,2)),"PWR",new Date("2026-11-27T18:00:00Z")).status,"STALE");
 assert.equal(parseFourH(pwr([...recent,bar("2026-11-27 18:30:00")]),"PWR",new Date("2026-11-27T22:00:00Z")).status,"INVALID_HISTORY");
});

test("4H cache follows scheduled US candle closes, not generic UTC blocks",()=>{
 const key=(time:string)=>fourHCacheKey("PWR",new Date(time));
 // Friday after Thanksgiving: one shortened window closes 18:00 UTC.
 assert.equal(key("2026-11-26T22:00:00Z"),key("2026-11-27T17:59:00Z"));
 assert.notEqual(key("2026-11-27T17:59:00Z"),key("2026-11-27T18:00:00Z"));
 assert.notEqual(key("2026-11-27T18:00:00Z"),key("2026-11-27T18:15:00Z"));
 assert.equal(key("2026-11-27T20:00:00Z"),key("2026-11-28T12:00:00Z"));
 // Daylight saving: regular first window closes 17:30 UTC.
 assert.notEqual(key("2026-07-15T17:29:00Z"),key("2026-07-15T17:30:00Z"));
 assert.notEqual(fourHCacheKey("BTC/USD",new Date("2026-11-27T07:59:00Z")),fourHCacheKey("BTC/USD",new Date("2026-11-27T08:00:00Z")));
});
test("cached equity boundary events expire immediately when a newer scheduled window completes",()=>{
 const payload={meta:{symbol:"PWR",interval:"4h",currency:"USD"},values:[{datetime:"2026-11-25 14:30:00",close:"100"},{datetime:"2026-11-25 18:30:00",close:"101"}]};
 const read=parseFourH(payload,"PWR",new Date("2026-11-26T22:00:00Z"));
 const withEvent={...read,events:[{period:20,boundary:"ema" as const,direction:"up" as const,kind:"CROSS" as const,level:100,distancePct:1,asOf:read.asOf!,closes:1}]};
 assert.equal(validateFourHReadFreshness(withEvent,new Date("2026-11-27T17:59:00Z")).events.length,1);
 const stale=validateFourHReadFreshness(withEvent,new Date("2026-11-27T18:00:00Z"));
 assert.equal(stale.status,"STALE");assert.equal(stale.events.length,0);
 assert.equal(validateFourHReadFreshness(stale,new Date("2026-11-27T18:01:00Z")).events.length,0);
});
