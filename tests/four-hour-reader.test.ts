import test from "node:test";import assert from "node:assert/strict";import {readFourHour,fetchFourHour,packFourHour} from "../collectors/four-hour.ts";
const now=new Date("2026-12-03T09:15:00Z"),payload={status:"ok",meta:{symbol:"EUR/USD",interval:"4h",currency_base:"EUR",currency_quote:"USD"},values:[{datetime:"2026-12-03 00:00:00",close:"1.08"},{datetime:"2026-12-03 04:00:00",close:"1.09"},{datetime:"2026-12-03 08:00:00",close:"1.10"}]},raw={provider:"Twelve Data",requestTimezone:"UTC",retrievedAt:now.toISOString(),payload};
test("macro window not promoted from unfinished acquisition, exact identity required",()=>{const q=readFourHour("EUR/USD",raw,now);assert.equal(q.status,"INDICATIVE");assert.equal(q.close,1.09);assert.equal(q.asOf,"2026-12-03T08:00:00.000Z");const stale=readFourHour("EUR/USD",raw,new Date("2026-12-03T13:00:00Z"));assert.equal(stale.status,"STALE");assert.equal(stale.close,1.09);assert.equal(readFourHour("USD/JPY",raw,now).status,"INVALID_HISTORY");});
test("4h requests are explicitly UTC",async()=>{const f=(async(url)=>{assert.equal(new URL(String(url)).searchParams.get("timezone"),"UTC");return new Response(JSON.stringify(payload));}) as typeof fetch;assert.equal((await fetchFourHour("EUR/USD","fixture",f,()=>now)).requestTimezone,"UTC");});

test("lossless compressed 4H history retains forming-bar exclusion and stale state",()=>{
 const vals=Array.from({length:1100},(_,i)=>({datetime:new Date(Date.parse("2026-12-03T08:00:00Z")-(1099-i)*4*3600000).toISOString().slice(0,19).replace("T"," "),close:String(1.07+i/100000)}));
 const source={...raw,payload:{...payload,values:vals}};
 const packed=packFourHour("EUR/USD",source,now);
 assert.equal(packed.payload.format,"PACKED_4H_GZIP_V1");
 assert.ok(Buffer.byteLength(JSON.stringify(packed))<Buffer.byteLength(JSON.stringify(source))/2);
 assert.deepEqual(readFourHour("EUR/USD",packed,now),readFourHour("EUR/USD",source,now));
 const later=new Date("2026-12-03T13:00:00Z");
 assert.deepEqual(readFourHour("EUR/USD",packed,later),readFourHour("EUR/USD",source,later));
 assert.equal(readFourHour("EUR/USD",{...packed,payload:{...packed.payload,compressedValues:"not-valid"}},now).status,"INVALID_HISTORY");
 assert.equal(readFourHour("EUR/USD",{...packed,payload:{...packed.payload,values:vals}},now).status,"INVALID_HISTORY");
});