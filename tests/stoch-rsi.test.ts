import test from "node:test";import assert from "node:assert/strict";
import {stochRsi,equityMomentum} from "../core/stoch-rsi.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
import type {History} from "../collectors/us-etf-history.ts";
test("flat RSI range stays unavailable; valid oscillating values stay 0–100",()=>{assert.ok(stochRsi(Array(100).fill(100)).every(x=>x===null));const a=stochRsi(Array.from({length:150},(_,i)=>100+i*.2+Math.sin(i/4)*8));assert.ok(a.at(-1));assert.ok(a.every(x=>!x||x.k>=-1e-9&&x.k<=100+1e-9&&x.d>=-1e-9&&x.d<=100+1e-9));});
test("weekly values use completed holiday-shortened weeks, changes compare adjacent weekly bars",()=>{
 const now=new Date("2026-12-03T09:15:00Z"),end="2026-12-02",bars:History["bars"]=[];for(let t=Date.parse("2026-01-01");t<=Date.parse(end);t+=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)bars.push({time:t/1000,close:100+bars.length*.2+Math.sin(bars.length/9)*12});}
 const h:History={symbol:"SPY",source:"twelve-data",sourceUrl:"https://example.com",basis:"provider_close_unverified",retrievedAt:now.toISOString(),expectedSession:end,asOf:end,status:"CURRENT",missingRecentSessions:[],bars};
 const [d,w]=equityMomentum(h,now);assert.equal(d.asOf,end);assert.equal(w.asOf,"2026-11-27");assert.equal(d.status,"INDICATIVE");assert.equal(w.status,"INDICATIVE");assert.ok(Number.isFinite(w.deltaD));assert.equal(equityMomentum({...h,status:"STALE"},now)[0].status,"UNAVAILABLE");
});
