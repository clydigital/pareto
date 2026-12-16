import test from "node:test";
import assert from "node:assert/strict";
import {technicalBacklog,historyBacklog} from "../research/technical-backlog.ts";
const session="2026-12-15",now=new Date("2026-12-16T02:00:00Z");
const pair=[20,50].map(period=>({frame:"D",period,warmup:"READY"}));
const native={symbol:"SPY",session,historySession:session,basis:"NATIVE_HISTORY",close:100,bands:pair,dailyStochRsi:{asOf:session,d:50}};
const projected={...native,symbol:"XLK",historySession:"2026-12-14",basis:"PROVISIONAL_CLOSE_BRIDGE"};
const universe=(rows:any[],stored=rows.length)=>({session,rows,coverage:{total:rows.length,stored,prices:rows.filter(r=>r.close!==null).length,native:rows.filter(r=>r.basis==="NATIVE_HISTORY").length}});
test("coverage backlog retains missing history and closes only verified gaps",()=>{
 const empty={...projected,historySession:null,basis:"UNAVAILABLE",close:null,bands:[],dailyStochRsi:null};
 const partial=technicalBacklog(universe([native,empty],1),["SPY"],null,now);
 assert.equal(partial.status,"PARTIAL");assert.equal(partial.requiredGaps,1);assert.equal(partial.coreReady,1);
 assert.deepEqual(partial.gaps[0].reasons,["GROUPED_CLOSE_MISSING","HISTORY_MISSING","D20_D50_UNAVAILABLE","STOCH_RSI_UNAVAILABLE"]);
 assert.equal(historyBacklog(partial).get("XLK"),2);
 const retained=technicalBacklog(universe([native,empty],1),["SPY"],partial,new Date(+now+3600000));
 assert.equal(retained.gaps[0].firstSeen,partial.gaps[0].firstSeen);
 const repaired=technicalBacklog(universe([native,projected]),["SPY"],retained,new Date(+now+7200000));
 assert.equal(repaired.status,"VERIFIED");assert.equal(repaired.requiredGaps,0);assert.deepEqual(repaired.gaps,[]);
});
test("valid non-core bridges need not be native, but core and missing prices stay open",()=>{
 const missingPrice={...native,symbol:"QQQ",close:null};
 const partial=technicalBacklog(universe([{...projected,symbol:"SPY"},missingPrice,projected]),["SPY","QQQ"],null,now);
 assert.equal(partial.requiredGaps,2);assert.equal(partial.coreReady,1);
 assert.deepEqual(partial.gaps.find(g=>g.symbol==="SPY")?.reasons,["CORE_NATIVE_REQUIRED"]);
 assert.deepEqual(partial.gaps.find(g=>g.symbol==="QQQ")?.reasons,["GROUPED_CLOSE_MISSING"]);
 assert.equal(historyBacklog(partial).has("QQQ"),false);
 assert.equal(historyBacklog(partial).has("SPY"),true);
});

test("full-depth short history and source-basis mismatch stay visible without repeated same-session history repairs",()=>{
 const symbol="SPCX",short={...native,symbol,technicalClose:100,bands:[pair[0],{...pair[1],warmup:"SHORT_WARMUP",sampleCount:130}]};
 const raw={provider:"Twelve Data",provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST",adjustmentRequested:"splits",payload:{meta:{symbol}},depthRequested:265,fullReconciledAt:now.toISOString(),retrievedAt:now.toISOString()};
 const mismatch={...native,symbol:"QQQ",technicalClose:99.9},iwm={...projected,symbol:"IWM"};
 const result=technicalBacklog(universe([short,mismatch,iwm]),["QQQ","IWM"],null,now,{SPCX:raw});
 assert.equal(result.status,"PARTIAL");assert.equal(result.requiredGaps,3);
 assert.deepEqual(result.gaps.find(g=>g.symbol===symbol)?.reasons,["D50_SHORT_AFTER_FULL_REQUEST"]);
 assert.deepEqual(result.gaps.find(g=>g.symbol==="QQQ")?.reasons,["CLOSE_BASIS_MISMATCH"]);
 assert.deepEqual([...historyBacklog(result).keys()],["IWM"]);
 for(const invalid of [{...raw,depthRequested:100},{...raw,reconciliationRequired:true},{...raw,fullReconciledAt:"2026-12-14T00:00:00Z"},{...raw,payload:{meta:{symbol:"OTHER"}}}]){
  const gap=technicalBacklog(universe([short]),[],null,now,{SPCX:invalid});assert.equal(historyBacklog(gap).has(symbol),true);
 }
 assert.equal(technicalBacklog(universe([{...native,technicalClose:100.00001}]),[],null,now).requiredGaps,0);
 assert.equal(historyBacklog(technicalBacklog(universe([{...short,dailyStochRsi:null}]),[],null,now,{SPCX:raw})).has(symbol),true);
});
