import test from "node:test";
import assert from "node:assert/strict";
import {yieldHistoryDue,parseJgbYieldPair,parseBundesbankYieldCsv,collectOfficialYieldHistory,readOfficialYieldDifferentials} from "../collectors/sovereign-yield-history.ts";
import {officialDashboard} from "../research/official-dashboard.ts";
const now=new Date("2026-12-22T12:00:00Z"),d="2026-12-21";
const jp="Interest Rate, (Unit : %)\nDate,1Y,2Y,3Y,4Y,5Y,6Y,7Y,8Y,9Y,10Y\n2026/12/21,1,2,2,2,2,2,2,2,2,3\n";
test("MOF CSV yields both exact tenors; no source extrapolation",()=>{
 assert.deepEqual(parseJgbYieldPair(jp,now),{JP02Y:[{date:d,value:2}],JP10Y:[{date:d,value:3}]});
 assert.throws(()=>parseJgbYieldPair(jp.replace("10Y","15Y"),now));
 assert.throws(()=>parseJgbYieldPair(jp+jp.split("\n")[2]+"\n",now));
});
test("Bundesbank CSV rejects wrong tenor and requires exact identity",()=>{
 const body="DATAFLOW,KEY,TIME_PERIOD,OBS_VALUE\nBBSSY,D.REN.EUR.A630.000000WT1010.A,2026-12-21,2.25\n";
 assert.deepEqual(parseBundesbankYieldCsv(body,"DE10Y",now),[{date:d,value:2.25}]);
 assert.throws(()=>parseBundesbankYieldCsv(body,"DE02Y",now));
});
test("official history collector capped at two requests, retains cooldown even if both fail",async()=>{
 let calls=0;const transport=(async()=>{calls++;return new Response("",{status:403});}) as typeof fetch;
 const a=await collectOfficialYieldHistory({version:1,entries:{}},transport,now);
 assert.equal(calls,2);assert.equal(Object.keys(a.statuses).length,2);
 const b=await collectOfficialYieldHistory(a.cache,transport,new Date(+now+1000));
 assert.equal(calls,4);assert.ok(Object.keys(b.statuses).every(k=>!(k in a.statuses)));
});
test("official-only projection produces signed JPY spread without provider payload or Canadian benchmark data",()=>{
 const cache={version:1,entries:{treasury:{value:{provider:"US Treasury",retrievedAt:now.toISOString(),payload:[{date:d,year2:4,year10:5,year30:6}]}}},sovereignYieldHistory:{version:1,rows:{JP02Y:[{date:d,value:2}],JP10Y:[{date:d,value:3}],CA02Y:[{date:d,value:3}]},attempts:{},successful:{}}};
 const r=readOfficialYieldDifferentials(cache,now);
 assert.equal(r.find(x=>x.pair==="USDJPY"&&x.tenor===10)?.spread,200);
 assert.equal(r.find(x=>x.pair==="USDCAD")?.status,"UNAVAILABLE");
 const projected=officialDashboard(cache,now).macro.yieldDifferentials;
 assert.equal(projected.length,14);
 assert.equal(projected.find(x=>x.pair==="USDJPY")?.spread,200);
 assert.ok(!JSON.stringify(projected).includes('"rows"'));
});

test("late primary under an official lease keeps yields, not standalone recovery or market-only runs",()=>{
 assert.equal(yieldHistoryDue(true,false,false,2000),true);
 assert.equal(yieldHistoryDue(true,true,true,2000),true);
 assert.equal(yieldHistoryDue(true,true,false,2000),false);
 assert.equal(yieldHistoryDue(false,true,true,2000),false);
 assert.equal(yieldHistoryDue(true,true,true,150000),false);
});
test("current US and JP legs prioritize the missing German pair without increasing the two-call cap",async()=>{
 const cache={version:1,entries:{treasury:{value:{provider:"US Treasury",retrievedAt:now.toISOString(),payload:[{date:d,year2:4,year10:5,year30:6}]}}},sovereignYieldHistory:{version:1,rows:{JP02Y:[{date:d,value:2}],JP10Y:[{date:d,value:3}]},attempts:{},successful:{}}};
 let calls=0;
 const transport=(async(input:URL)=>{calls++;const key=input.pathname.split("/").pop();
  return new Response("DATAFLOW,KEY,TIME_PERIOD,OBS_VALUE\nBBSSY,"+key+","+d+",2.25\n",{headers:{"content-type":"text/csv"}});
 }) as typeof fetch;
 const a=await collectOfficialYieldHistory(cache,transport,now);
 assert.equal(calls,2);assert.deepEqual(a.statuses,{DE02Y:"ACQUIRED",DE10Y:"ACQUIRED"});
 const result=readOfficialYieldDifferentials(a.cache,now);
 assert.equal(result.find(x=>x.pair==="EURUSD"&&x.tenor===2)?.spread,-175);
 assert.equal(result.find(x=>x.pair==="EURUSD"&&x.tenor===10)?.spread,-275);
 const next=await collectOfficialYieldHistory(a.cache,transport,new Date(+now+1000));
 assert.ok(!("DE02Y" in next.statuses||"DE10Y" in next.statuses));
});
