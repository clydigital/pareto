import test from "node:test";import assert from "node:assert/strict";
import {macroConditions} from "../core/macro-conditions.ts";import {readCalendar} from "../contracts/economic-calendar.ts";import {fetchTreasuryRates} from "../collectors/treasury-rates.ts";
const now=new Date("2026-12-03T10:00:00Z"),nominal={provider:"FMP",retrievedAt:now.toISOString(),payload:["2026-11-27","2026-11-30","2026-12-01","2026-12-02"].map((date,i)=>({date,year2:4+i*.05,year10:5+i*.05,year30:5.5+i*.1}))};
test("basis points, matched-date spreads, missing real yields not inferred",()=>{const m=macroConditions({nominal},now).metrics;assert.equal(m.find(x=>x.id==="US10Y")?.change3,15);assert.equal(m.find(x=>x.id==="US_30_2")?.value,1.65);assert.equal(m.find(x=>x.id==="US10Y_REAL")?.value,null);assert.equal(m.find(x=>x.id==="US10Y_BREAKEVEN_PROXY")?.value,null);const extra={id:"US10Y_REAL",value:2,date:"2026-12-01",publishedAt:"2026-12-01T22:00:00Z",unit:"percent",source:"Fixture",url:"https://example.com"};const d=macroConditions({nominal,observations:[extra]},now).metrics.find(x=>x.id==="US10Y_BREAKEVEN_PROXY");assert.equal(d?.date,"2026-12-01");assert.equal(d?.status,"STALE_OR_LAGGED");});
const e={id:"fixture",title:"Payrolls",period:"November",region:"US",importance:"HIGH",unit:"thousands",scheduledAt:"2026-12-04T13:30:00Z",scheduleCheckedAt:now.toISOString(),scheduleUrl:"https://example.com/schedule"};
const v=(value:number,at:string)=>({value,at,source:"Fixture",url:"https://example.com/data"});
test("pre-release forecast frozen, future values excluded, revisions not used for surprise",()=>{const event={...e,forecasts:[v(100,"2026-12-03T09:00:00Z"),v(200,"2026-12-04T13:31:00Z")],releases:[v(120,"2026-12-04T13:30:00Z"),v(110,"2026-12-04T14:00:00Z")]};assert.equal(readCalendar({version:1,events:[event]},now).events[0].firstActual,null);const r=readCalendar({version:1,events:[event]},new Date("2026-12-04T15:00:00Z")).released[0];assert.equal(r.forecast?.value,100);assert.equal(r.surprise,20);assert.equal(r.latestActual?.value,110);assert.equal(readCalendar({version:1,events:[e,e]},now).events.length,0);});
test("bounded Treasury transport accepts dated provider payload",async()=>{const f=(async()=>new Response(JSON.stringify(nominal.payload))) as typeof fetch;assert.equal((await fetchTreasuryRates("fixture",f,()=>now)).provider,"FMP");});

test("liquidity matches Wednesday observations, signed contributions, exact horizons and separate daily RRP",()=>{
 const clock=new Date("2026-12-10T07:00:00Z");
 const obs=(id:string,ticker:string,date:string,value:number)=>({id,value,date,publishedAt:clock.toISOString(),unit:"usd_billions",source:"FRED "+ticker,url:"https://fred.stlouisfed.org/series/"+ticker});
 const week=(date:string,a:number,t:number,r:number,b:number)=>[obs("FED_ASSETS","WALCL",date,a),obs("US_TGA","WTREGEN",date,t),obs("US_RRP","RRPONTSYD",date,r),obs("US_RESERVES","WRESBAL",date,b)];
 const observations=[...week("2026-11-04",6800,1000,50,3000),...week("2026-11-25",6800,800,10,2950),...week("2026-12-02",6700,600,0,3100),obs("US_RRP","RRPONTSYD","2026-12-09",.281)];
 const m=macroConditions({observations},clock).liquidity;
 assert.equal(m.asOf,"2026-12-02");assert.equal(m.latest?.net,6100);assert.equal(m.latest?.rrp,0);
 assert.deepEqual(m.changes.w1,{from:"2026-11-25",net:110,assets:-100,tga:200,rrp:10,reserves:150});
 assert.equal(m.changes.w4?.net,350);assert.equal(m.changes.w13,null);
 assert.equal(m.sources.find(x=>x.ticker==="RRPONTSYD")?.date,"2026-12-09");
 assert.equal(macroConditions({observations},new Date("2026-12-15T07:00:00Z")).liquidity.status,"STALE_OR_LAGGED");
 const conflict=[...observations,obs("US_RRP","RRPONTSYD","2026-12-02",99)];
 assert.equal(macroConditions({observations:conflict},clock).liquidity.asOf,"2026-11-25");
 assert.equal(macroConditions({observations:observations.filter(x=>x.id!=="US_TGA")},clock).liquidity.latest,null);
});
