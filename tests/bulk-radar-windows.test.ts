import test from "node:test";
import assert from "node:assert/strict";
import {buildDivergenceRadar} from "../core/bluebelly-divergence-radar.ts";
import {recoverBulkRadarWindows} from "../core/bulk-radar-windows.ts";
import type {readBulkMarket} from "../collectors/massive-bulk-market.ts";
const now=new Date("2026-12-07T04:00:00Z"),session="2026-12-04",source="Massive grouped daily · unadjusted price";
const rows=[{symbol:"XLE",session,close:100,status:"COMPLETED_CLOSE",source,returns:{1:1,3:2,5:3}},{symbol:"SPY",session,close:200,status:"COMPLETED_CLOSE",source,returns:{1:0.5,3:1,5:2}}];
const bulk={session,source,sourceUrl:"https://massive.com/docs/rest/stocks/aggregates/daily-market-summary",sessions:[session],rows} as unknown as ReturnType<typeof readBulkMarket>;
test("existing same-source grouped closes restore 1/3/5-day price relationships only",()=>{
 const base=buildDivergenceRadar([],[],now),r=recoverBulkRadarWindows(base,bulk,session),c=r.checks.find(x=>x.id==="energy")!;
 assert.equal(c.windows.length,3);assert.equal(c.windows[2].gap,1);assert.equal(c.windowBasis,"BULK_COMPLETED_CLOSE");
 assert.equal(c.historyAvailable,false);assert.equal(c.metrics.length,0);assert.equal(r.coverage.eligible,base.coverage.eligible);assert.deepEqual(r.leads,base.leads);
});
test("stale or mixed-source observations do not recover comparisons",()=>{
 const base=buildDivergenceRadar([],[],now);
 assert.equal(recoverBulkRadarWindows(base,bulk,"2026-12-07"),base);
 const mixed={...bulk,rows:bulk.rows.map(r=>r.symbol==="SPY"?{...r,source:"another source"}:r)} as typeof bulk;
 assert.equal(recoverBulkRadarWindows(base,mixed,session),base);
});

test("stale complete price history cannot mask a newer same-source short window",()=>{
 const base=buildDivergenceRadar([],[],now),stale={...base,checks:base.checks.map(c=>c.id==="energy"?{...c,historyAvailable:true,asOf:"2026-12-03",windows:[{window:"5D" as const,left:2,right:1,gap:1,asOf:"2026-12-03"}]}:c)};
 const c=recoverBulkRadarWindows(stale,bulk,session).checks.find(x=>x.id==="energy")!;
 assert.equal(c.asOf,session);assert.equal(c.historyAvailable,false);assert.equal(c.windowBasis,"BULK_COMPLETED_CLOSE");assert.equal(c.windows.length,3);
});
