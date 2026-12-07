import test from "node:test";import assert from "node:assert/strict";import {importMarketSeed} from "../jobs/market-seed.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
const now=new Date("2026-12-05T00:00:00Z"),cache={version:1,entries:{}};
const csv="datetime;open;high;low;close;volume\n"+Array.from({length:60},(_,i)=>new Date(Date.parse("2026-10-01")-i*86400000)).filter(d=>scheduledUsEquityCloseHourET(d.toISOString().slice(0,10))!==null).map(d=>d.toISOString().slice(0,10)+";100;101;99;100;1000").join("\n");
const r={symbol:"SPY",requestMic:"ARCX",interval:"1day",csv,reference:{symbol:"SPY",country:"United States",currency:"USD",instrument_type:"ETF",exchange_timezone:"America/New_York",mic_code:"ARCX"}};
const seed={id:"connector-fixture",retrievedAt:"2026-12-04T23:00:00Z",records:[r]};
test("seed preserves original date, explicit reference and private provenance",()=>{const v=importMarketSeed(cache,seed,now);assert.equal(v.payload.connectorSeedId,seed.id);assert.equal(v.payload.entries["market-pilot"].value.history.SPY.provenance,"CONNECTOR_CSV_PLUS_EXACT_REFERENCE");assert.equal(v.results[0].status,"ACQUIRED");});
test("mismatched reference rejected",()=>{assert.throws(()=>importMarketSeed(cache,{...seed,records:[{...r,requestMic:"XNAS"}]},now));});

import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
test("manual seed stores packed history without changing validated observations",()=>{const v=importMarketSeed(cache,seed,now),h=v.payload.entries["market-pilot"].value.history.SPY;assert.match(h.payload.format,/^PACKED_OHLC_/);assert.equal(h.payload.values,undefined);assert.equal(parseTwelveHistory("SPY",h,now).bars.length,csv.split("\n").length-1);});
