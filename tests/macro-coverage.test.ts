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
