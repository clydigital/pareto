import test from "node:test";
import assert from "node:assert/strict";
import {quantReadiness,quantSession,QUANT_UNIVERSE} from "../core/quant-readiness.ts";
import {packTwelveHistory,fetchTwelveHistory} from "../collectors/twelve-data-history.ts";
import {HISTORY,planHostedMarket} from "../jobs/hosted-market-pilot.ts";
const now=new Date("2026-12-07T07:00:00Z");
function make(symbol:string,count=1002){
 const days:string[]=[];for(let t=Date.parse("2026-12-04");days.length<count;t-=86400000){const d=new Date(t).toISOString().slice(0,10),session=quantSession(d);if(session===null)throw Error("Fixture out of calendar");if(session)days.push(d);}
 return {provider:"Twelve Data",retrievedAt:now.toISOString(),adjustmentRequested:"splits",provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST",payload:{status:"ok",meta:{symbol,interval:"1day",currency:"USD",type:["NVDA","MSFT"].includes(symbol)?"Common Stock":"ETF",exchange_timezone:"America/New_York",mic_code:["NVDA","MSFT"].includes(symbol)?"XNGS":"ARCX"},values:days.map((datetime,i)=>({datetime,open:String(100+i/100),high:String(101+i/100),low:String(99+i/100),close:String(100+i/100)}))}};
}
test("historical calendar includes extraordinary closure, holiday and early-close sessions",()=>{
 assert.equal(quantSession("2022-06-20"),false);assert.equal(quantSession("2022-01-03"),true);assert.equal(quantSession("2025-01-09"),false);assert.equal(quantSession("2025-11-28"),true);assert.equal(quantSession("2026-11-27"),true);assert.equal(quantSession("2026-11-26"),false);assert.equal(quantSession("2021-12-31"),null);
});
test("readiness reuses compressed history, distinguishes presence and explicit provenance; never writes signals",()=>{
 const raw=make("SPY"),packed=packTwelveHistory("SPY",raw,now);
 const r=quantReadiness({SPY:packed,QQQ:make("QQQ",1001),SMH:{...make("SMH"),provenance:"CONNECTOR_CSV_PLUS_EXACT_REFERENCE"},NVDA:make("NVDA")},now);
 assert.equal(r.total,9);assert.equal(r.present,4);assert.equal(r.readyForReview,2);assert.equal(r.signalPresence,"UNKNOWN");assert.equal(r.ledgerMutated,false);
 assert.equal(r.rows.find(x=>x.symbol==="SPY")?.status,"READY_FOR_PROTOCOL_REVIEW");
 assert.ok(r.rows.find(x=>x.symbol==="QQQ")?.blockers.includes("INSUFFICIENT_WARMUP"));
 assert.ok(r.rows.find(x=>x.symbol==="SMH")?.blockers.includes("ADJUSTMENT_REQUEST_UNVERIFIED"));
 assert.ok(r.rows.find(x=>x.symbol==="MSFT")?.blockers.includes("MISSING_HISTORY"));
 assert.ok(!JSON.stringify(r).includes("compressedValues"));
});
test("one missing interior session or spurious historical holiday blocks readiness",()=>{
 const raw=make("SPY",1003);raw.payload.values.splice(100,1);
 assert.ok(quantReadiness({SPY:raw},now).rows[0].blockers.includes("GAPPED_OR_UNEXPECTED_SESSION"));
 const bogus=make("SPY");const row=bogus.payload.values.find(x=>x.datetime==="2025-01-08")!;row.datetime="2025-01-09";
 assert.ok(quantReadiness({SPY:bogus},now).rows[0].blockers.includes("GAPPED_OR_UNEXPECTED_SESSION"));
});
test("two fixed-universe equity histories use existing queue only",()=>{
 assert.equal(HISTORY.length,33);assert.ok(QUANT_UNIVERSE.every(s=>HISTORY.includes(s)));
 const histories=Object.fromEntries(HISTORY.filter(s=>!["NVDA","MSFT"].includes(s)).map(s=>[s,{}]));
 const p=planHostedMarket({entries:{"market-pilot":{value:{history:histories}}}},now);
 assert.equal(p.length,6);assert.ok(p.some(x=>x.lane==="history"&&["NVDA","MSFT"].includes(x.symbol)));
});
test("explicit split adjustment request survives the provider cache",async()=>{
 const f=(async(u:URL)=>{assert.equal(u.searchParams.get("adjust"),"splits");return new Response(JSON.stringify(make("NVDA").payload));}) as typeof fetch;
 const raw=await fetchTwelveHistory("NVDA","fixture",f,1005,()=>now);
 const packed=packTwelveHistory("NVDA",raw,now);assert.equal(packed.adjustmentRequested,"splits");assert.equal(packed.provenance,"DIRECT_TIME_SERIES_EXPLICIT_ADJUST");
});
