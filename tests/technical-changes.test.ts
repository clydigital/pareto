import test from "node:test";import assert from "node:assert/strict";
import {technicalChanges} from "../core/technical-changes.ts";
import {emptyMomentum,type Momentum} from "../core/stoch-rsi.ts";
import type {EquityEmaScan} from "../core/bluebelly-equity-ema.ts";
import type {FourHRead} from "../core/bluebelly-4h-levels.ts";
const now=new Date("2026-12-03T09:15:00Z"),date="2026-12-02";
const d:Momentum={...emptyMomentum("D","fixture"),status:"INDICATIVE",asOf:date,k:36,d:25,deltaK:18,deltaD:10,zone:"MID",cross:"BULLISH"};
const w:Momentum={...d,frame:"W",asOf:"2026-11-27",d:75,k:68,deltaD:-10,deltaK:-15,cross:"BEARISH"};
const scan:EquityEmaScan={asOf:date,method:"FIRST_CLOSE_EMA_ROLLING_CLOSE_POPULATION_SD",unavailable:[],recentSessionQuality:{status:"VERIFIED",expectedSession:date,missingSessions:[],unexpectedSessions:[]},observations:[{frame:"W",period:20,multiplier:1,asOf:date,anchorDay:"2026-11-27",warmup:"READY",ema:100,upper:105,lower:95,distancePct:7,side:"above",band:"above_upper",priorBand:"inside",windows:{"1":{returnPct:3,approach:"away",emaCross:"none",upperCross:"up",lowerCross:"none",events:[{session:date,boundary:"upper",direction:"up"}]},"3":null,"5":null}}]};
const row={symbol:"QQQ",status:"INDICATIVE",scan,momentum:[d,w],price:107,sourceUrl:"https://example.com"};
test("rank, date and label distinct events without calling daily cross weekly candle",()=>{
 const t=technicalChanges([row],[],now);assert.equal(t.items[0].kind,"BAND_BREAK");assert.equal(t.items[0].frame,"1D vs 1W");assert.ok(t.items.some(e=>e.kind==="TIMEFRAME_CONFLICT"));assert.equal(t.items.filter(e=>e.kind==="ZONE_EXIT").length,2);assert.equal(t.items.filter(e=>e.kind==="STOCH_CROSS").length,2);assert.equal(t.coverage.weeklyMomentum,1);
});
test("unavailable, stale and short warmup suppress observations",()=>{
 assert.equal(technicalChanges([{...row,status:"STALE"}],[],now).items.length,0);
 const t=technicalChanges([{...row,scan:{...scan,observations:scan.observations.map(o=>({...o,warmup:"SHORT_WARMUP"}))},momentum:[{...d,asOf:"2026-11-25"},{...w,asOf:"2026-11-13"}]}],[],now);assert.equal(t.items.length,0);assert.equal(t.status,"UNAVAILABLE");
});
test("4H event requires ready, current, gap-free completed data",()=>{
 const q:FourHRead={symbol:"EUR/USD",status:"INDICATIVE",reason:"fixture",asOf:"2026-12-03T08:00:00Z",sampleCount:1100,gapCount:0,close:1.1,bands:[{period:20,multiplier:1,ema:1.08,sd:.01,upper:1.09,lower:1.07,status:"READY",distancePct:1,position:"ABOVE"}],events:[{period:20,boundary:"upper",direction:"up",kind:"CROSS",level:1.09,distancePct:1,asOf:"2026-12-03T08:00:00Z",closes:1}]};
 assert.equal(technicalChanges([],[q],now).items[0].kind,"BAND_BREAK");assert.equal(technicalChanges([],[{...q,gapCount:1}],now).items.length,0);assert.equal(technicalChanges([],[{...q,status:"STALE"}],now).items.length,0);
});
