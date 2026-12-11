import test from "node:test";import assert from "node:assert/strict";
import {FRED_SERIES,fetchFred} from "../collectors/official-sources.ts";
import {parseTreasuryReal,parseJgb,parseSdmx,parseBundesbankSdmx} from "../collectors/international-macro.ts";
import {macroConditions} from "../core/macro-conditions.ts";
const now=new Date("2026-12-04T18:00:00Z");
test("macro coverage separates lagged and recovered",()=>{const r=macroConditions({observations:[{id:"US_CPI_YOY",date:"2026-09-01",value:3,unit:"percent",publishedAt:now.toISOString(),source:"Fixture",url:"https://example.com"}]},now);assert.equal(r.coverage.recovered,1);assert.equal(r.coverage.lagged,1);assert.equal(r.coverage.available,0);assert.equal(r.coverage.missing,r.coverage.total-1);});
test("MoM FRED uses exact series and transformation",async()=>{const s=FRED_SERIES.find(x=>x[0]==="CPIAUCSL_MOM")!;const f=(async(url)=>{const u=new URL(String(url));assert.equal(u.searchParams.get("series_id"),"CPIAUCSL");assert.equal(u.searchParams.get("units"),"pch");return new Response(JSON.stringify({units:"pch",observations:[{date:"2026-10-01",value:"0.4"},{date:"2026-09-01",value:"."}]}));}) as typeof fetch;const v=await fetchFred(s,"fixture",f,now);assert.equal(v[0].id,"US_CPI_MOM");assert.equal(v.length,1);});
test("direct yields require exact tenor and date",()=>{const t=parseTreasuryReal("<m:properties><d:NEW_DATE>2026-12-03T00:00:00</d:NEW_DATE><d:TC_10YEAR>2.2</d:TC_10YEAR></m:properties>",now);assert.equal(t[0].id,"US10Y_REAL");const j=parseJgb("Preamble\nDate,1Y,2Y,3Y\n2026/12/3,1.2,1.3,1.4",now);assert.equal(j[0].value,1.3);assert.throws(()=>parseJgb("Date,1Y,3Y\n2026/12/3,1,2",now));const xml='<g:Series><g:SeriesKey><g:Value id="FREQ" value="D"/><g:Value id="REF_AREA" value="JP"/></g:SeriesKey><g:Obs><g:ObsDimension value="2026-12-03"/><g:ObsValue value="1.25"/></g:Obs></g:Series>';assert.equal(parseSdmx(xml,"JP",now)[0].id,"BOJ_POLICY");assert.throws(()=>parseSdmx(xml,"DE",now));});

test("Bundesbank structure-specific yield requires exact 2Y series",()=>{
 const xml='<Series FREQ="D" TYPE="REN" CURRENCY="EUR" SEGMENT="A610" SECURITY="000000WT0202" BASIS="A"><Obs TIME_PERIOD="2026-12-03" OBS_VALUE="3.05"/></Series>';
 assert.equal(parseBundesbankSdmx(xml,now)[0].value,3.05);
 assert.throws(()=>parseBundesbankSdmx(xml.replace("000000WT0202","000000WT1010"),now));
 assert.throws(()=>parseBundesbankSdmx(xml.replace("</Series>",'<Obs TIME_PERIOD="2026-12-03" OBS_VALUE="3.05"/></Series>'),now));
 const generic='<g:Series><g:SeriesKey>'+Object.entries({FREQ:"D",TYPE:"REN",CURRENCY:"EUR",SEGMENT:"A610",SECURITY:"000000WT0202",BASIS:"A"}).map(([id,v])=>'<g:Value id="'+id+'" value="'+v+'"/>').join("")+'</g:SeriesKey><g:Obs><g:ObsDimension value="2026-12-03"/><g:ObsValue value="3.05"/></g:Obs></g:Series>';
 assert.equal(parseBundesbankSdmx(generic,now)[0].value,3.05);
});

import {parseJapanCpi,fetchJapanCpi,JAPAN_CPI_URL} from "../collectors/japan-cpi.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
const nationalCpiFixture='<h1>2025年基準　消費者物価指数　全国　2026年（令和8年）10月分（2026年11月20日公表）</h1><p>≪ポイント≫</p><p>（1）総合指数は2025年を100として103.1<br>前年同月比は2.3％の上昇</p><p>（2）生鮮食品を除く総合指数は103.2<br>前年同月比は2.4％の上昇</p>';
test("national CPI uses explicit all-items YoY and dated release, not index/core/Tokyo",()=>{
 const rows=parseJapanCpi(nationalCpiFixture,now);assert.equal(rows.length,1);assert.equal(rows[0].id,"JP_CPI_YOY");assert.equal(rows[0].value,2.3);assert.equal(rows[0].date,"2026-10-01");
 assert.equal(rows[0].timeBasis,"OBSERVED_BY_NOT_RELEASE_TIME");
 assert.equal(parseJapanCpi(nationalCpiFixture.replace("2.3％の上昇","0.4％の下落"),now)[0].value,-0.4);
 for(const h of [nationalCpiFixture.replace("全国","東京都区部"),nationalCpiFixture.replace("2025年基準","2020年基準"),nationalCpiFixture.replace("11月20日","12月20日"),nationalCpiFixture.replace("11月20日","11月31日"),nationalCpiFixture+nationalCpiFixture,nationalCpiFixture.replace("（1）総合指数","（1）生鮮食品を除く総合指数")])assert.throws(()=>parseJapanCpi(h,now));
});
test("Japan CPI uses one keyless request and existing macro observation projection",async()=>{
 let calls=0;const transport=(async(u:URL)=>{calls++;assert.equal(u.href,JAPAN_CPI_URL);return new Response(nationalCpiFixture);}) as typeof fetch;
 const value=await fetchJapanCpi(transport,now);assert.equal(calls,1);
 const merged=mergeOfficial({}, {}, {},{version:1,entries:{"jp-cpi":{checkedAt:now.toISOString(),value}}},now);
 assert.ok(merged.macro.observations.some(r=>r.id==="JP_CPI_YOY"&&r.value===2.3));
});

test("Japan CPI uses the current official HTML endpoint and preserves exact October headline identity",()=>{
 assert.equal(JAPAN_CPI_URL,"https://www.stat.go.jp/data/cpi/sokuhou/tsuki/index-z.html");
 const html='<h1>2025年基準　消費者物価指数　全国　2026年（令和8年）10月分（2026年11月20日公表）</h1><p>≪ポイント≫</p><p>(1)　総合指数は2025年を100として103.1<br>前年同月比は2.3%の上昇</p><p>(2)　生鮮食品を除く総合指数は102.9<br>前年同月比は2.2％の上昇</p><p>(3)　生鮮食品及びエネルギーを除く総合指数は103.3<br>前年同月比は2.2%の上昇</p>';
 const rows=parseJapanCpi(html,new Date("2026-12-07T18:00:00Z"));
 assert.equal(rows.length,1);assert.equal(rows[0].date,"2026-10-01");assert.equal(rows[0].value,2.3);assert.equal(rows[0].url,JAPAN_CPI_URL);
 assert.ok(rows[0].source.includes("2026-11-20"));
});

test("full Treasury real curve retains exact tenor identity and monthly proxy remains monthly",()=>{const xml="<m:properties><d:NEW_DATE>2026-12-03T00:00:00</d:NEW_DATE>"+[5,7,10,20,30].map(t=>"<d:TC_"+t+"YEAR>"+t/10+"</d:TC_"+t+"YEAR>").join("")+"</m:properties>";const obs=parseTreasuryReal(xml,now);assert.deepEqual(obs.map(x=>x.id),["US05Y_REAL","US07Y_REAL","US10Y_REAL","US20Y_REAL","US30Y_REAL"]);const extra=[{...obs[0],id:"US02Y_NOMINAL_MONTHLY",date:"2026-11-01",value:4.5},{...obs[0],id:"US02Y_EXPECTED_INFLATION",date:"2026-11-01",value:2.5}];const merged=mergeOfficial({observations:extra},{},{},{version:1,entries:{"treasury-real":{checkedAt:now.toISOString(),value:obs}}},now);const r=macroConditions(merged.macro,now);assert.equal(r.metrics.find(x=>x.id==="US02Y_REAL_EST")?.value,2);assert.equal(r.metrics.find(x=>x.id==="US02Y_REAL_EST")?.change5,null);assert.equal(r.metrics.find(x=>x.id==="US_REAL_10_5")?.value,.5);assert.equal(r.metrics.find(x=>x.id==="US30Y_REAL")?.value,3);assert.throws(()=>parseTreasuryReal(xml+xml,now));});

import {parseFredRateCsv,parseTreasury} from "../collectors/official-sources.ts";
test("long FRED CSV fallback validates full identity and retains bounded recent observations",()=>{const spec=FRED_SERIES.find(s=>s[0]==="DFII5")!;const rows=Array.from({length:601},(_,i)=>new Date(+now-(601-i)*86400000).toISOString().slice(0,10)+",2.5");const result=parseFredRateCsv(spec,"DATE,DFII5\n"+rows.join("\n"),now);assert.equal(result.length,100);assert.equal(result.at(-1)?.value,2.5);assert.throws(()=>parseFredRateCsv(spec,"DATE,DFII5\n"+rows.join("\n")+"\n"+rows[0],now));});
test("Treasury nominal parser preserves 5Y without breaking legacy three-tenor fixture",()=>{const xml="<m:properties><d:NEW_DATE>2026-12-03</d:NEW_DATE><d:BC_2YEAR>4.5</d:BC_2YEAR><d:BC_5YEAR>4.6</d:BC_5YEAR><d:BC_10YEAR>4.7</d:BC_10YEAR><d:BC_30YEAR>5</d:BC_30YEAR></m:properties>";assert.equal(parseTreasury(xml,now).payload[0].year5,4.6);assert.equal(parseTreasury(xml.replace("<d:BC_5YEAR>4.6</d:BC_5YEAR>",""),now).payload[0].year5,undefined);});

test("regional demand surveys preserve source, monthly observation and separate PMI identity",async()=>{
 const spec=FRED_SERIES.find(s=>s[0]==="NOFDFSA066MSFRBPHI")!;
 assert.equal(spec[5],168);
 const transport=(async(u:URL)=>{assert.equal(u.searchParams.get("series_id"),spec[0]);assert.equal(u.searchParams.get("units"),"lin");return new Response(JSON.stringify({units:"lin",observations:[{date:"2026-11-01",value:"-12.5"}]}));}) as typeof fetch;
 const rows=await fetchFred(spec,"fixture",transport,now);
 const merged=mergeOfficial({}, {}, {}, {version:1,entries:{[spec[0]]:{checkedAt:now.toISOString(),value:rows}}},now);
 const m=macroConditions(merged.macro,now);
 assert.equal(m.metrics.find(x=>x.id==="US_PHILLY_FUTURE_ORDERS")?.value,-12.5);
 assert.equal(m.metrics.find(x=>x.id==="US_PHILLY_FUTURE_ORDERS")?.change5,null);
 assert.equal(m.metrics.find(x=>x.id==="US_ISM_MFG")?.value,null);
});

test("JOLTS and PCE freshness uses official calendar reference months, not generic age",()=>{
 const clock=new Date("2026-12-11T12:00:00Z"),check="2026-12-10T12:00:00Z";
 const event=(title:string,period:string,scheduledAt:string,scheduleUrl:string)=>({title,period,scheduledAt,scheduleUrl,region:"US",scheduleCheckedAt:check});
 const jolts=event("JOLTS job openings","October 2026","2026-12-01T15:00:00Z","https://www.bls.gov/schedule/2026/12_sched_list.htm");
 const pce=event("Personal Income and Outlays, November 2026","See official release","2026-12-23T13:30:00Z","https://www.bea.gov/news/schedule");
 const observation=(id:string,unit:string,value:number,date="2026-10-01")=>({id,unit,value,date,publishedAt:clock.toISOString(),source:"FRED",url:"https://fred.stlouisfed.org/series/"+(id==="US_JOB_OPENINGS"?"JTSJOL":"PCEPILFE")});
 const raw={observations:[observation("US_JOB_OPENINGS","thousands",7739),observation("US_CORE_PCE_MOM","percent",0.29)]};
 const read=(events:unknown[])=>macroConditions(raw,clock,{version:1,events}).metrics;
 assert.equal(read([jolts,pce]).find(m=>m.id==="US_JOB_OPENINGS")?.status,"LATEST_RELEASE");
 assert.equal(read([jolts,pce]).find(m=>m.id==="US_CORE_PCE_MOM")?.status,"LATEST_RELEASE");
 assert.equal(read([{...jolts,scheduleUrl:"https://example.com"},pce]).find(m=>m.id==="US_JOB_OPENINGS")?.status,"STALE_OR_LAGGED");
 assert.equal(read([{...jolts,scheduleCheckedAt:"2026-11-01T12:00:00Z"}]).find(m=>m.id==="US_JOB_OPENINGS")?.status,"STALE_OR_LAGGED");
 assert.equal(read([jolts,{...pce,scheduledAt:"2026-12-10T13:30:00Z"}]).find(m=>m.id==="US_CORE_PCE_MOM")?.status,"STALE_OR_LAGGED");
 assert.equal(read([jolts,pce]).find(m=>m.id==="US_CORE_PCE_MOM")?.date,"2026-10-01");
});
