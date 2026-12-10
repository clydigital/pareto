import test from "node:test";import assert from "node:assert/strict";
import {nyRegularOpenToUtc,importFourHourSeed} from "../jobs/four-hour-seed.ts";
import {importMarketSeed} from "../jobs/market-seed.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
import {readFourHour} from "../collectors/four-hour.ts";
const now=new Date("2026-12-07T06:00:00Z");
const days:string[]=[];
for(let t=Date.parse("2026-12-04");days.length<70;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)days.push(d);}
const csv="datetime;open;high;low;close;volume\n"+days.flatMap(d=>[...(scheduledUsEquityCloseHourET(d)!>13.5?[d+" 13:30:00"]:[]),d+" 09:30:00"]).map(d=>d+";100;101;99;100;1000").join("\n");
const r={symbol:"SMH",requestMic:"XNMS",interval:"4h",prepost:false,timestampBasis:"EXCHANGE_LOCAL_DEFAULT",csv,reference:{symbol:"SMH",country:"United States",currency:"USD",instrument_type:"ETF",exchange_timezone:"America/New_York",mic_code:"XNMS"}};
const seed={kind:"TWELVE_EQUITY_4H_CONNECTOR",id:"connector-4h-fixture",retrievedAt:"2026-12-07T05:59:00Z",records:[r]};
test("equity 4H clock maps DST and winter opens exactly",()=>{assert.equal(nyRegularOpenToUtc("2026-10-30 09:30:00"),"2026-10-30 13:30:00");assert.equal(nyRegularOpenToUtc("2026-11-02 13:30:00"),"2026-11-02 18:30:00");assert.throws(()=>nyRegularOpenToUtc("2026-12-04 12:30:00"));assert.throws(()=>nyRegularOpenToUtc("2026-02-30 09:30:00"));});
test("4H seed validates regular session and preserves existing cache",()=>{const old={version:1,entries:{other:{value:1}}};const v=importFourHourSeed(old,seed,now);assert.equal(v.results[0].status,"ACQUIRED");assert.deepEqual(v.payload.entries.other,old.entries.other);const raw=v.payload.entries["market-pilot"].value.fourHour.SMH;assert.equal(raw.provenance,"CONNECTOR_CSV_EXCHANGE_LOCAL_CONVERTED");const h=readFourHour("SMH",raw,now);assert.equal(h.status,"INDICATIVE");assert.equal(h.asOf,"2026-12-04T21:00:00.000Z");assert.equal(h.gapCount,0);assert.equal(importFourHourSeed(v.payload,seed,now).results[0].status,"RETAINED_NEWER");});
test("4H seed rejects missing final window, incorrect metadata and premarket",()=>{const old={version:1,entries:{}};for(const change of [{csv:csv.split("\n").filter((_,i)=>i!==1).join("\n")},{timestampBasis:"UNKNOWN"},{prepost:true},{reference:{...r.reference,exchange_timezone:"UTC"}},{csv:csv.replace("13:30:00","12:30:00")}])assert.throws(()=>importFourHourSeed(old,{...seed,records:[{...r,...change}]},now));});

test("retired 4H production seed router rejects new imports",()=>{assert.throws(()=>importMarketSeed({version:1,entries:{}},seed,now),/retired/);});
