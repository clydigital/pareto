import test from "node:test";
import assert from "node:assert/strict";
import {historyRequestDepth,reconcileIncrementalHistory} from "../collectors/incremental-history.ts";
import {parseTwelveHistory,packTwelveHistory} from "../collectors/twelve-data-history.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
const now=new Date("2026-12-08T01:00:00Z"),capture="2026-12-05T01:00:00Z";
const days:string[]=[];for(let t=Date.parse("2026-12-07");days.length<1001;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)days.unshift(d);}
const rows=days.map((datetime,i)=>({datetime,open:100+i,high:102+i,low:99+i,close:101+i,volume:10000+i}));
const meta={symbol:"SPY",currency:"USD",interval:"1day",type:"ETF",exchange_timezone:"America/New_York",mic_code:"ARCX"};
const make=(values:any[],retrievedAt:string,extra={})=>({provider:"Twelve Data",provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST",adjustmentRequested:"splits",retrievedAt,...extra,payload:{status:"ok",meta,values}});
const prior=packTwelveHistory("SPY",make(rows.slice(0,-1),capture,{provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST"}),new Date(capture));
const fresh=make(rows.slice(-40),now.toISOString());
test("eligible stale deep history gets an incremental request and preserves earlier observations",()=>{
 assert.equal(historyRequestDepth("SPY",prior,1005,now),40);
 const r=reconcileIncrementalHistory("SPY",prior,fresh,now);
 assert.equal(r.status,"ACQUIRED");
 const h=parseTwelveHistory("SPY",r.record,now);
 assert.equal(h.bars.length,1000);assert.equal(h.asOf,"2026-12-07");assert.equal(h.status,"CURRENT");
 assert.deepEqual(h.bars.slice(0,-1),parseTwelveHistory("SPY",prior,now).bars.slice(1));
 assert.equal(Date.parse(r.record.fullReconciledAt),Date.parse(capture));
 assert.equal(r.record.provenance,"VERIFIED_SPLIT_INCREMENTAL");
});
test("changed overlap and wrong venue force full reconciliation without losing prior history",()=>{
 for(const next of [make(rows.slice(-40).map((r,i)=>i===0?{...r,close:r.close+0.5}:r),now.toISOString()),{...fresh,payload:{...fresh.payload,meta:{...meta,mic_code:"XNYS"}}}]){
  const r=reconcileIncrementalHistory("SPY",prior,next,now);assert.equal(r.status,"FULL_RECONCILIATION_REQUIRED");
  assert.deepEqual(parseTwelveHistory("SPY",r.record,now).bars,parseTwelveHistory("SPY",prior,now).bars);
  assert.equal(historyRequestDepth("SPY",r.record,1005,now),1005);
 }
});
test("gaps, insufficient warmup and old baseline cannot qualify as incremental",()=>{
 const bad=make(rows.slice(-40).filter((_,i)=>i!==5),now.toISOString());
 assert.equal(reconcileIncrementalHistory("SPY",prior,bad,now).status,"FULL_RECONCILIATION_REQUIRED");
 assert.equal(historyRequestDepth("SPY",prior,2505,now),2505);
 assert.equal(historyRequestDepth("SPY",{...prior,fullReconciledAt:"2026-11-28T00:00:00Z"},1005,now),1005);
});

test("unknown adjustment lineage must reconcile before any append",()=>{const unknown={...prior,provenance:"CONNECTOR_CSV_PLUS_EXACT_REFERENCE",adjustmentRequested:undefined};assert.equal(historyRequestDepth("SPY",unknown,1005,now),1005);assert.equal(reconcileIncrementalHistory("SPY",unknown,fresh,now).status,"FULL_RECONCILIATION_REQUIRED");});
