import test from "node:test";
import assert from "node:assert/strict";
import {analyzeEtfDivergences} from "../core/history-divergence.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
import type {History,PilotEtf} from "../collectors/us-etf-history.ts";
const now=new Date("2026-11-28T01:00:00Z");
const sessions=Array.from({length:40},(_,i)=>new Date(Date.parse("2026-11-27")-(39-i)*86400000).toISOString().slice(0,10)).filter(d=>scheduledUsEquityCloseHourET(d)!==null).slice(-11);
const history=(symbol:PilotEtf,up:boolean):History=>({symbol,source:"yahoo-secondary",sourceUrl:"https://example.com/"+symbol,basis:"provider_close_unverified",retrievedAt:now.toISOString(),expectedSession:"2026-11-27",asOf:"2026-11-27",status:"CURRENT",missingRecentSessions:[],bars:sessions.map((d,i)=>({time:Date.parse(d)/1000,close:up?100+i:100}))});
test("ETF identities map to legacy radar without pretending cash index or OAS",()=>{
 const r=analyzeEtfDivergences([history("SMH",true),history("QQQ",false),history("SPY",false),history("RSP",true)],now);
 assert.equal(r.status,"INDICATIVE");assert.ok(r.radar.checks.find(x=>x.id==="chips")?.historyAvailable);assert.ok(r.radar.checks.find(x=>x.id==="broad")?.historyAvailable);
 assert.equal(r.radar.checks.find(x=>x.id==="hy-oas")?.historyAvailable,false);
});
test("stale, duplicate or gapped histories cannot create qualifying relative lead",()=>{
 const a=history("SMH",true),b=history("QQQ",false);
 for(const x of [[a,{...b,status:"STALE" as const}],[a,b,b],[a,{...b,bars:b.bars.filter((_,i)=>i!==7)}]]){
 const r=analyzeEtfDivergences(x,now);assert.equal(r.radar.checks.find(c=>c.id==="chips")?.historyAvailable,false);
 }
});
