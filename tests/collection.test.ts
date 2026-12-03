import test from "node:test";
import assert from "node:assert/strict";
import {collect,plan} from "../jobs/collect-etfs.ts";
import {persistenceSql} from "../storage/psql-store.ts";
const now=new Date("2026-11-28T01:00:00Z");
const dates=["19","20","23","24","25","27"];
const transport=(async(url:unknown)=>{
 const s=new URL(String(url)).pathname.split("/").at(-1);
 if(s==="SMH")return new Response("",{status:429});
 return new Response(JSON.stringify({chart:{error:null,result:[{meta:{symbol:s,currency:"USD",instrumentType:"ETF",exchangeTimezoneName:"America/New_York"},timestamp:dates.map(d=>Date.parse("2026-11-"+d+"T14:30:00Z")/1000),indicators:{quote:[{close:[100,101,102,103,104,105]}]}}]}}));
}) as typeof fetch;
test("plan bounds requests and rejects arbitrary instruments",()=>{
 assert.equal(plan(["SPY","QQQ"],now).expected,"2026-11-27");
 for(const s of [[],["SPY","SPY"],["SPY","QQQ","SMH","RSP"],["BAD"]])assert.throws(()=>plan(s,now));
});
test("partial provider failure remains partial, stable content identity deduplicates retries",async()=>{
 const a=await collect(["SPY","SMH"],now,transport),b=await collect(["SPY"],now,transport);
 assert.equal(a.run.status,"PARTIAL");assert.equal(a.candles.length,6);assert.deepEqual(a.candles.map(c=>c.id),b.candles.map(c=>c.id));
 assert.equal(a.run.receipt.results[1].status,"UNAVAILABLE");
 assert.equal((await collect(["SMH"],now,transport)).run.status,"UNAVAILABLE");
 const sql=persistenceSql(a);assert.match(sql,/on conflict\(id\) do nothing/);assert.match(sql,/readback failed/);assert.ok(!sql.includes("SPY"));
});
