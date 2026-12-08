import test from "node:test";import assert from "node:assert/strict";
import {dailyUniverse} from "../core/universe-daily.ts";
import {BULK_SYMBOLS} from "../collectors/massive-bulk-market.ts";
import {HISTORY_SYMBOLS} from "../collectors/us-etf-history.ts";
import {HISTORY,planHostedMarket} from "../jobs/hosted-market-pilot.ts";
const now=new Date("2026-12-08T02:00:00Z"),session="2026-12-07";
test("full daily registry exactly matches 113 grouped symbols and bounded history planner",()=>{assert.equal(BULK_SYMBOLS.length,113);assert.deepEqual([...HISTORY_SYMBOLS].sort(),[...BULK_SYMBOLS].sort());assert.deepEqual([...HISTORY].sort(),[...BULK_SYMBOLS].sort());assert.ok(planHostedMarket({},now).length<=6);});
test("current grouped close never promotes missing history to EMA coverage",()=>{const bulk={session,rows:BULK_SYMBOLS.map(symbol=>({symbol,session,status:"COMPLETED_CLOSE",close:100}))};const u=dailyUniverse({},bulk,now);assert.equal(u.coverage.prices,113);assert.equal(u.coverage.native,0);assert.equal(u.coverage.projected,0);assert.equal(u.changes.length,0);assert.ok(u.rows.every(r=>r.basis==="UNAVAILABLE"));});
test("prior session does not count as current price coverage",()=>{const u=dailyUniverse({}, {session:"2026-12-04",rows:BULK_SYMBOLS.map(symbol=>({symbol,session:"2026-12-04",status:"COMPLETED_CLOSE",close:100}))},now);assert.equal(u.coverage.prices,0);});
