import test from "node:test";import assert from "node:assert/strict";
import {parseFredRateCsv,parseFred,FRED_SERIES,parseTreasury,parseBlsCalendar,parseCot,cotSummary,cacheEntry,parseSecFilings} from "../collectors/official-sources.ts";
import {mergeOfficial} from "../core/official-evidence.ts";import {macroConditions} from "../core/macro-conditions.ts";
const now=new Date("2026-12-03T20:00:00Z"),at=now.toISOString();
test("FRED units and current-vintage observation time; ignore missing not zero",()=>{const s=FRED_SERIES.find(x=>x[0]==="WALCL")!;const o=parseFred(s,{units:"lin",observations:[{date:"2026-12-02",value:"6500000"},{date:"2026-11-25",value:"."}]},now);assert.equal(o[0].value,6500);assert.equal(o[0].timeBasis,"OBSERVED_BY_NOT_RELEASE_TIME");assert.equal(o.length,1);assert.throws(()=>parseFred(s,{units:"pc1",observations:[]},now));const c=cacheEntry(o,now);assert.equal(cacheEntry(o.map(x=>({...x,publishedAt:"2026-12-04T00:00:00Z"})),new Date("2026-12-04T00:00:00Z"),c).hash,c.hash);});
test("Treasury XML source and no inferred nominal yields",()=>{const t=parseTreasury("<m:properties><d:NEW_DATE>2026-12-02T00:00:00</d:NEW_DATE><d:BC_2YEAR>4</d:BC_2YEAR><d:BC_10YEAR>5</d:BC_10YEAR><d:BC_30YEAR>5.5</d:BC_30YEAR></m:properties>",now);assert.equal(macroConditions({nominal:t},now).metrics.find(x=>x.id==="US10Y")?.source,"US Treasury");assert.throws(()=>parseTreasury("<!DOCTYPE test>",now));});
test("BLS Eastern time converted to UTC and merged without invented forecast",()=>{const events=parseBlsCalendar("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:test\r\nSUMMARY:Employment Situation\r\nDTSTART;TZID=America/New_York:20261204T083000\r\nEND:VEVENT\r\nEND:VCALENDAR",now);assert.equal(events[0].scheduledAt,"2026-12-04T13:30:00.000Z");const c={version:1,entries:{bls:cacheEntry(events,now)}};assert.equal(mergeOfficial({}, {}, {},c,now).calendar.events[0].forecasts.length,0);});
test("CFTC positioning actual net and weekly change; no invented percentile with short sample",()=>{const a={cftc_contract_market_code:"088691",noncomm_positions_long_all:"100",noncomm_positions_short_all:"50",open_interest_all:"200"};const r=cotSummary(parseCot([{...a,report_date_as_yyyy_mm_dd:"2026-11-24"},{...a,noncomm_positions_long_all:"90",report_date_as_yyyy_mm_dd:"2026-11-17"}],now));assert.equal(r[0].net,50);assert.equal(r[0].weeklyNetChange,10);assert.equal(r[0].percentile,null);});
test("SEC exact issuer and filing leads, no claimed financial interpretation",()=>{const r={cik:"1318605",tickers:["TSLA"],filings:{recent:{accessionNumber:["0001318605-26-000001"],form:["8-K"],acceptanceDateTime:["2026-12-02T18:00:00Z"],primaryDocument:["doc.htm"],filingDate:["2026-12-02"]}}};assert.equal(parseSecFilings("TSLA",r,now).length,1);assert.throws(()=>parseSecFilings("NVDA",r,now));});

import {parseBlsScheduleHtml,parseBeaScheduleHtml,calendarMonths} from "../collectors/official-sources.ts";
import {mergeCalendarBootstrap,scheduleBootstrap} from "../web/calendar-bootstrap.js";
import {readCalendar} from "../contracts/economic-calendar.ts";
test("BLS HTML fallback reads exact Eastern times, excludes holidays, rejects wrong month",()=>{
 const url="https://www.bls.gov/schedule/2026/12_sched_list.htm",html='<h1>December 2026</h1><table><tr><td>Thursday, December 10, 2026</td><td>08:30 AM</td><td>Consumer Price Index for November 2026</td></tr><tr><td>Friday, December 25, 2026</td><td>&nbsp;</td><td>Christmas Day</td></tr></table>';
 const r=parseBlsScheduleHtml(html,2026,12,url,now);assert.equal(r.length,1);assert.equal(r[0].scheduledAt,"2026-12-10T13:30:00.000Z");assert.equal(r[0].period,"November 2026");assert.throws(()=>parseBlsScheduleHtml(html,2027,1,url,now));
});
test("BEA schedule checks correct year and supports rolling year boundary",()=>{
 const url="https://www.bea.gov/news/schedule",html='<table><tr><th>Year 2026</th><th></th><th>Release</th></tr><tr><td>December 23 <span>8:30 AM</span></td><td>News</td><td>Personal Income and Outlays, November 2026</td></tr></table>';
 const rows=parseBeaScheduleHtml(html,2026,url,now);assert.equal(rows[0].scheduledAt,"2026-12-23T13:30:00.000Z");assert.equal(rows[0].importance,"HIGH");assert.throws(()=>parseBeaScheduleHtml(html,2027,url,now));
 assert.ok(calendarMonths(now).some(m=>m.year===2027&&m.month===1));
 const cache={version:1,entries:{"bea-2026":cacheEntry(rows,now)}};assert.equal(mergeOfficial({}, {}, {},cache,now).calendar.events.length,1);
});
test("official bootstrap bounded, preserves actual values, expires instead of inventing future releases",()=>{
 const t=Date.parse("2026-12-06T02:00:00Z"),r=scheduleBootstrap(t),fed=r.find(e=>e.id==="us-fed-2026-12")!;
 assert.equal(fed.scheduledAt,"2026-12-09T19:00:00.000Z");assert.ok(r.length>=18);assert.ok(r.every(e=>e.forecast===null&&e.firstActual===null));assert.equal(scheduleBootstrap(Date.parse("2027-02-01T00:00:00Z")).length,0);
 const e=r.find(e=>e.id==="us-cpi-2026-11")!,actual={...e,id:"other",title:"Consumer Price Index",firstActual:{value:0.3,at:"2026-12-10T13:30:00Z",source:"BLS",url:e.scheduleUrl},scheduleBasis:undefined};
 const merged=mergeCalendarBootstrap({events:[actual]},Date.parse("2026-12-10T15:00:00Z"));assert.equal(merged.events.filter(x=>x.scheduledAt===e.scheduledAt&&/cpi|consumer price/i.test(x.title)).length,1);assert.equal(merged.released[0].firstActual.value,0.3);
});

test("calendar duplicate merge preserves initial actual when newer schedule is found and ignores malformed title",()=>{
 const t=new Date("2026-12-11T00:00:00Z"),at="2026-12-10T13:30:00.000Z",url="https://www.bls.gov/schedule/2026/12_sched_list.htm";
 const base={id:"cpi-record",title:"Consumer Price Index",period:"November 2026",region:"US",importance:"HIGH",unit:"percent",scheduledAt:at,scheduleCheckedAt:"2026-12-05T00:00:00Z",scheduleUrl:url,forecasts:[],releases:[{value:0.3,at,source:"BLS",url}]};
 const next={...base,id:"cpi-schedule",title:"Consumer Price Index for November 2026",scheduleCheckedAt:"2026-12-10T18:00:00Z",releases:[]};
 const bad={...next,id:"bad",title:123};
 const cache={version:1,entries:{bls:cacheEntry([next,bad],t)}};
 const merged=readCalendar(mergeOfficial({},{events:[base]},{},cache,t).calendar,t);
 assert.equal(merged.events.length,1);assert.equal(merged.released.length,1);assert.equal(merged.released[0].firstActual?.value,0.3);assert.equal(merged.released[0].scheduleCheckedAt,next.scheduleCheckedAt);
});
test("rescheduled authoritative event supersedes dated fallback for identical reference period only",()=>{
 const t=Date.parse("2026-12-06T03:00:00Z"),seed=scheduleBootstrap(t).find(e=>e.id==="us-cpi-2026-11")!;
 const newer={...seed,id:"official-cpi",title:"Consumer Price Index for November 2026",scheduledAt:"2026-12-11T13:30:00.000Z",scheduleBasis:undefined};
 const unrelated={...newer,id:"other-month",period:"December 2026",title:"Consumer Price Index for December 2026",scheduledAt:"2027-01-12T13:30:00.000Z"};
 const merged=mergeCalendarBootstrap({events:[seed,newer,unrelated]},t);
 assert.equal(merged.events.filter(e=>e.id===seed.id).length,0);assert.equal(merged.events.filter(e=>e.id===newer.id).length,1);assert.equal(merged.events.filter(e=>e.id===unrelated.id).length,1);
});

import {attachCalendarValues,eventMetrics,vintageJobs} from "../web/calendar-values.js";
import {parseCalendarVintage} from "../collectors/calendar-vintages.ts";
test("exact monthly calendar values never substitute prior for actual or manufacture consensus",()=>{
 const now=Date.parse("2026-12-06T12:00:00Z"),e=scheduleBootstrap(now).find(x=>x.id==="us-cpi-2026-11")!,m=eventMetrics(e)[0];
 const obs={id:m.id,date:m.prior,value:.4,unit:m.unit,publishedAt:new Date(now).toISOString(),source:"FRED CPIAUCSL",url:"https://fred.stlouisfed.org/series/CPIAUCSL"};
 const cal=attachCalendarValues({events:[e]},{metrics:[]},[obs],[],now,now);assert.equal(cal.events[0].metricReadings[0].priorLatest.value,.4);assert.equal(cal.events[0].metricReadings[0].latest,null);assert.equal(cal.events[0].forecast,null);
 const later=Date.parse("2026-12-11T15:00:00Z"),jobs=vintageJobs([e],later),release=jobs.find(j=>j.series==="CPIAUCSL"&&j.date==="2026-12-10")!;
 const prior=jobs.find(j=>j.series==="CPIAUCSL"&&j.date==="2026-12-09")!;
 const envelope=(j:any,vals:any[])=>({units:j.transform,realtime_start:j.date,realtime_end:j.date,output_type:1,observations:vals.map(([date,value])=>({date,value:String(value),realtime_start:j.date,realtime_end:j.date}))});
 const rows=[parseCalendarVintage(prior,envelope(prior,[[m.prior,.4]]),new Date(later)),parseCalendarVintage(release,envelope(release,[[m.prior,.3],[m.ref,.2]]),new Date(later))];
 const result=attachCalendarValues({events:[e]},{},[],rows,later,later);const v=result.events[0].metricReadings[0];assert.equal(v.priorVintage.value,.4);assert.equal(v.revisedPrior.value,.3);assert.equal(v.releaseValue.value,.2);assert.equal(result.events[0].firstActual,null);assert.equal(result.events[0].surprise,null);assert.equal(result.released.length,1);
 assert.throws(()=>parseCalendarVintage(release,{...envelope(release,[]),realtime_end:"2026-12-11"},new Date(later)));
});

import {parseMalaysiaMacro} from "../collectors/malaysia-macro.ts";
test("official Malaysia observations keep exact units and reference dates",()=>{const now=new Date("2026-12-06T00:00:00Z"),fx=parseMalaysiaMacro("fx",[{date:"2026-12-02",rate_type:"middle",usd:4.1635,sgd:3.217}],now),cpi=parseMalaysiaMacro("cpi",[{date:"2026-10-01",division:"overall",inflation_mom:0.1,inflation_yoy:1.9}],now);assert.equal(fx[0].unit,"myr_per_usd");assert.equal(fx[0].date,"2026-12-02");assert.equal(cpi[1].value,1.9);assert.throws(()=>parseMalaysiaMacro("fx",[{date:"2026-12-02",rate_type:"buying",usd:4.1635}],now));assert.throws(()=>parseMalaysiaMacro("fx",[{date:"2026-12-06",rate_type:"middle",usd:4.1635}],now));const cache={version:1,entries:{"my-fx":cacheEntry(fx,now),"my-cpi":cacheEntry(cpi,now)}};const official=mergeOfficial({},{},{},cache,now);assert.equal(macroConditions(official.macro,now).metrics.find(x=>x.id==="MY_USDMYR_BNM")?.value,4.1635);assert.equal(macroConditions(official.macro,now).metrics.find(x=>x.id==="MY_CPI_YOY")?.value,1.9);});

test("public FRED rate fallback preserves identity and missing values",()=>{const t=new Date("2026-12-10T00:00:00Z"),spec=FRED_SERIES.find(x=>x[0]==="T10YIE")!;const o=parseFredRateCsv(spec,"observation_date,T10YIE\n2026-12-07,2.30\n2026-12-08,\n2026-12-09,2.60",t);assert.equal(o.length,2);assert.equal(o[1].id,"US10Y_BREAKEVEN");assert.equal(o[1].value,2.6);assert.equal(o[1].source,"FRED T10YIE (observed by)");assert.throws(()=>parseFredRateCsv(spec,"DATE,DFII10\n2026-12-09,2.60",t));assert.throws(()=>parseFredRateCsv(spec,"DATE,T10YIE\n2026-12-09,2.60\n2026-12-09,2.30",t));assert.throws(()=>parseFredRateCsv(spec,"DATE,T10YIE\n2026-12-11,2.60",t));});


test("December catalyst bootstrap uses verified call clocks and keeps uncertain event times date-only",()=>{
 const now=Date.parse("2026-12-11T09:01:00Z"),rows=scheduleBootstrap(now),get=(id:string)=>rows.find(e=>e.id===id)!;
 assert.equal(get("us-orcl-fy27q2-call").scheduledAt,"2026-12-14T22:00:00.000Z");
 assert.equal(get("us-mu-fy27q1-call").scheduledAt,"2026-12-17T21:30:00.000Z");
 assert.equal(get("jp-boj-2026-12-meeting").timeMode,"date_only");
 assert.equal(get("us-export-controls-2026-12-17").timeMode,"date_only");
 assert.ok(rows.every(e=>e.forecast===null&&e.firstActual===null));
 assert.ok(!scheduleBootstrap(Date.parse("2026-12-06T02:00:00Z")).some(e=>e.id==="us-orcl-fy27q2-call"));
 assert.equal(mergeCalendarBootstrap({events:rows},now).events.length,rows.length);
});
