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

test("US-listed TSM ADR is admitted only with its exact provider identity",()=>{
 const adr={...r,symbol:"TSM",requestMic:"XNYS",reference:{...r.reference,symbol:"TSM",instrument_type:"American Depositary Receipt",mic_code:"XNYS"}};
 const result=importMarketSeed(cache,{...seed,records:[adr]},now);
 assert.equal(result.results[0].status,"ACQUIRED");
 assert.equal(result.payload.entries["market-pilot"].value.history.TSM.payload.meta.type,"American Depositary Receipt");
 assert.throws(()=>importMarketSeed(cache,{...seed,records:[{...adr,reference:{...adr.reference,instrument_type:"Common Stock"}}]},now));
});
test("newer connector seed cannot replace a parseable explicit split baseline",()=>{
 const previous=importMarketSeed(cache,seed,now).payload;
 const old=previous.entries["market-pilot"].value.history.SPY;
 old.adjustmentRequested="splits";old.provenance="DIRECT_TIME_SERIES_EXPLICIT_ADJUST";
 const newer={...r,csv:r.csv.replace("2026-10-01;","2026-10-02;")};
 const result=importMarketSeed(previous,{...seed,id:"connector-newer",records:[newer]},now);
 assert.equal(result.results[0].status,"RETAINED_VERIFIED_BASELINE");
 assert.deepEqual(result.payload.entries["market-pilot"].value.history.SPY,old);
});
test("newer but shorter connector history retains longer parseable baseline",()=>{
 const previous=importMarketSeed(cache,seed,now).payload;
 const old=previous.entries["market-pilot"].value.history.SPY;
 const shorter={...r,csv:r.csv.split("\n").slice(0,32).join("\n").replace("2026-10-01;","2026-10-02;")};
 const result=importMarketSeed(previous,{...seed,id:"connector-shorter",records:[shorter]},now);
 assert.equal(result.results[0].status,"RETAINED_LONGER_HISTORY");
 assert.deepEqual(result.payload.entries["market-pilot"].value.history.SPY,old);
});

test("BTC connector seed preserves exact completed spot candles and rejects stale, gapped or future input",()=>{
 const day=86400000,base=Date.parse("2026-12-04T00:00:00Z"),clock=new Date("2026-12-05T04:00:00Z");
 const raw=Array.from({length:300},(_,i)=>{const t=base-(299-i)*day;return [t,"100","105","95","102","12",t+day-1];});
 const s={kind:"PIZZINO_BTC_CONNECTOR",id:"connector-pizzino-btc-20261205-0400",provider:"Binance spot BTCUSDT",retrievedAt:"2026-12-05T04:00:00Z",raw};
 const v=importMarketSeed(cache,s,clock);assert.equal(Date.parse(v.payload.pizzinoBtc.successAt),Date.parse(s.retrievedAt));assert.deepEqual(v.payload.pizzinoBtc.raw,raw);assert.equal(v.results[0].status,"ACQUIRED");assert.equal(importMarketSeed(v.payload,s,clock).results[0].status,"RETAINED_NEWER");
 assert.throws(()=>importMarketSeed(cache,{...s,raw:raw.filter((_,i)=>i!==50)},clock));assert.throws(()=>importMarketSeed(cache,{...s,raw:raw.slice(0,-1)},clock));assert.throws(()=>importMarketSeed(cache,{...s,provider:"other"},clock));
});
