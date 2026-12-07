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
 assert.equal(HISTORY.length,69);assert.ok(QUANT_UNIVERSE.every(s=>HISTORY.includes(s)));
 const histories=Object.fromEntries(HISTORY.filter(s=>!["NVDA","MSFT"].includes(s)).map(s=>[s,{}]));
 const p=planHostedMarket({entries:{"market-pilot":{value:{history:histories}}}},now);
 assert.equal(p.length,6);assert.ok(p.some(x=>x.lane==="history"&&["NVDA","MSFT"].includes(x.symbol)));
});
test("explicit split adjustment request survives the provider cache",async()=>{
 const f=(async(u:URL)=>{assert.equal(u.searchParams.get("adjust"),"splits");return new Response(JSON.stringify(make("NVDA").payload));}) as typeof fetch;
 const raw=await fetchTwelveHistory("NVDA","fixture",f,1005,()=>now);
 const packed=packTwelveHistory("NVDA",raw,now);assert.equal(packed.adjustmentRequested,"splits");assert.equal(packed.provenance,"DIRECT_TIME_SERIES_EXPLICIT_ADJUST");
});

test("verified incremental descendants remain structurally ready only within reconciled provenance window",()=>{
 const raw=make("SPY");
 const valid={...raw,provenance:"VERIFIED_SPLIT_INCREMENTAL",fullReconciledAt:"2026-12-05T06:00:00.000Z"};
 const blocked=(x:unknown)=>quantReadiness({SPY:x},now).rows[0].blockers.includes("ADJUSTMENT_REQUEST_UNVERIFIED");
 assert.equal(blocked(valid),false);
 assert.equal(blocked({...valid,fullReconciledAt:"2026-11-28T06:00:00.000Z"}),true);
 assert.equal(blocked({...valid,fullReconciledAt:"2026-12-08T06:00:00.000Z"}),true);
 assert.equal(blocked({...valid,reconciliationRequired:true}),true);
 assert.equal(blocked({...raw,reconciliationRequired:true}),true);
});
test("current but unqualified study history is retried within existing request budget",()=>{
 const raw=make("SPY",1005),legacy={...raw,provenance:"CONNECTOR_CSV_PLUS_EXACT_REFERENCE",adjustmentRequested:undefined};
 const cache=(history:unknown,lastTried:Record<string,string>={})=>({entries:{"market-pilot":{value:{history,lastTried}}}});
 const due=planHostedMarket(cache({SPY:legacy}),now);
 assert.ok(due.some(x=>x.lane==="history"&&x.symbol==="SPY"));
 assert.ok(due.length<=6);
 assert.ok(!planHostedMarket(cache({SPY:raw}),now).some(x=>x.lane==="history"&&x.symbol==="SPY"));
 assert.ok(!planHostedMarket(cache({SPY:legacy},{"history|SPY":new Date(+now-3600000).toISOString()}),now).some(x=>x.lane==="history"&&x.symbol==="SPY"));
});

test("established cache repairs nine legacy study histories in bounded rotating slots",()=>{
 const histories:Record<string,unknown>=Object.fromEntries(HISTORY.map(s=>[s,{}]));
 for(const s of QUANT_UNIVERSE)histories[s]={...make(s,s==="XLE"?1000:1005),provenance:"CONNECTOR_CSV_PLUS_EXACT_REFERENCE",adjustmentRequested:undefined};
 const repaired=new Set<string>();const lastTried:Record<string,string>={};
 for(let round=0;round<3;round++){
  const plan=planHostedMarket({entries:{"market-pilot":{value:{history:histories,lastTried}}}},now);
  assert.ok(plan.length<=6);assert.equal(new Set(plan.map(j=>j.key)).size,plan.length);
  assert.ok(plan.filter(j=>j.lane!=="history").length<=2);
  const repairs=plan.filter(j=>j.lane==="history"&&(QUANT_UNIVERSE as readonly string[]).includes(j.symbol)&&!repaired.has(j.symbol));
  assert.equal(repairs.length,3);
  for(const j of repairs){repaired.add(j.symbol);histories[j.symbol]=make(j.symbol,1005);lastTried[j.key]=now.toISOString();}
 }
 assert.equal(repaired.size,9);
 assert.equal(quantReadiness(histories,now).readyForReview,9);
});

import {quantMeasurementReceipt} from "../core/quant-measurement-receipt.ts";
test("private cached measurement is numerical only, never qualified coverage or ledger",()=>{
 const raw=make("SPY"),legacy={...make("QQQ"),provenance:"CONNECTOR_CSV_PLUS_EXACT_REFERENCE",adjustmentRequested:undefined};
 const result=quantMeasurementReceipt({SPY:packTwelveHistory("SPY",raw,now),QQQ:legacy},now);
 assert.equal(result.readyForReview,1);assert.equal(result.measuredUnqualified,1);assert.equal(result.qualified,0);
 assert.equal(result.signalPresence,"UNKNOWN");assert.equal(result.ledgerMutated,false);
 const spy=result.rows.find(x=>x.symbol==="SPY")!;
 assert.equal(spy.measurementStatus,"MEASURED_UNQUALIFIED");assert.equal(spy.measurement?.measurementOnly,true);
 assert.equal(spy.measurement?.seedSamples,1002);assert.equal(spy.measurement?.retainedCalendar,"COMPLETE");
 assert.equal(spy.measurement?.session,"2026-12-04");
 assert.ok(spy.measurementBlockers.includes("CANONICAL_SEED_AND_CORPORATE_ACTION_PARITY_REVIEW_REQUIRED"));
 assert.equal(result.rows.find(x=>x.symbol==="QQQ")?.measurement,null);
 assert.ok(!JSON.stringify(result).includes("compressedValues"));
});
test("a known missing calendar session outside the 1002-bar tail blocks full-seed measurement",()=>{
 const raw=make("SPY",1005);raw.payload.values.splice(1003,1);
 const r=quantMeasurementReceipt({SPY:raw},now);
 assert.equal(r.readyForReview,1);assert.equal(r.measuredUnqualified,0);
 assert.ok(r.rows[0].measurementBlockers.includes("FULL_RETAINED_SEED_CALENDAR_GAPPED"));
});
