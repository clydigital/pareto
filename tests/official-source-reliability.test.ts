import test from "node:test";import assert from "node:assert/strict";
import {parseMalaysiaCsv,fetchMalaysiaMacro,MALAYSIA_CSV} from "../collectors/malaysia-macro.ts";
import {boundedText,officialFailure} from "../collectors/official-sources.ts";
const now=new Date("2026-12-06T00:00:00Z");
test("official Malaysia CSV preserves newest exact observations and category",()=>{
 const cpi="date,division,inflation_mom,inflation_yoy\n2026-10-01,overall,0.1,1.9\n2026-10-01,01,3,5\n2026-09-01,overall,0.2,1.7";
 const rows=parseMalaysiaCsv("cpi",cpi,now);assert.equal(rows.find(r=>r.id==="MY_CPI_YOY"&&r.date==="2026-10-01")?.value,1.9);assert.equal(rows.length,4);
 assert.throws(()=>parseMalaysiaCsv("cpi",cpi+"\n2026-10-01,overall,0.2,1.9",now));
 const labour=parseMalaysiaCsv("labour","date,lf_employed,u_rate,p_rate\n2026-09-01,16889.5,2.9,71",now);assert.equal(labour.find(r=>r.id==="MY_EMPLOYED")?.value,16889.5);
 const fx=parseMalaysiaCsv("fx","date,rate_type,usd,sgd\n2026-12-02,middle,4.1635,3.217\n2026-12-02,buying,4,3",now);assert.equal(fx.length,2);
});
test("official download supports binary-labelled CSV and rejects access denial",async()=>{
 const visited:string[]=[];const fetcher=(async(u:URL)=>{visited.push(u.href);return new Response("date,lf_employed,u_rate,p_rate\n2026-09-01,16889.5,2.9,71",{headers:{"content-type":"binary/octet-stream"}});}) as typeof fetch;
 assert.equal((await fetchMalaysiaMacro("labour",fetcher,now)).length,3);assert.deepEqual(visited,[MALAYSIA_CSV.labour]);
 const denied=(async()=>new Response("secret",{status:403})) as typeof fetch;
 await assert.rejects(fetchMalaysiaMacro("labour",denied,now),e=>officialFailure(e)==="HTTP_403");
 await assert.rejects(boundedText(new URL("https://example.com/?api_key=secret"),denied),e=>officialFailure(e)==="HTTP_403"&&!String(e).includes("secret"));
});

test("BNM direct CSV uses exact 1700 middle rate and preserves attribution",async()=>{
 const visited:string[]=[];
 const transport=(async(u:URL)=>{visited.push(u.href);return new Response("date,rate_type,usd,sgd\n2026-12-04,middle,4.1905,3.2232\n2026-12-04,buying,4,3");}) as typeof fetch;
 const rows=await fetchMalaysiaMacro("fx",transport,now);
 assert.deepEqual(visited,["https://data.bnm.gov.my/dataset/exchangerates_daily_1700.csv"]);
 assert.equal(rows.length,2);assert.equal(rows.find(r=>r.id==="MY_USDMYR_BNM")?.value,4.1905);
 assert.ok(rows.every(r=>r.source.includes("Source: Bank Negara Malaysia")&&r.source.includes("https://data.bnm.gov.my/terms-of-use")));
 const denied=(async()=>new Response("",{status:403})) as typeof fetch;
 await assert.rejects(fetchMalaysiaMacro("fx",denied,now),e=>officialFailure(e)==="HTTP_403");
});

import {parseBundesbankCsv,fetchInternational} from "../collectors/international-macro.ts";
import {fetchBlsDirect} from "../collectors/bls-direct.ts";
import {parseEiaStocks,fetchEiaStocks,parseEiaWeeklySummary,fetchEiaWeeklySummary,EIA_STOCKS,EIA_FLOWS,EIA_WEEKLY_SUMMARY_API} from "../collectors/eia-stocks-api.ts";
const deCsv="DATAFLOW,KEY,TIME_PERIOD,OBS_VALUE\nBBK:BBSSY(1.0),D.REN.EUR.A610.000000WT0202.A,2026-12-04,2.15";
test("Bundesbank official alternate format preserves exact identity; access denials stop",async()=>{
 assert.equal(parseBundesbankCsv(deCsv,now)[0].value,2.15);
 assert.throws(()=>parseBundesbankCsv(deCsv.replace("WT0202","WT1010"),now));
 assert.throws(()=>parseBundesbankCsv(deCsv.replace("BBSSY","OTHER"),now));
 const visited:string[]=[];const transport=(async(u:URL)=>{const f=u.searchParams.get("format")!;visited.push(f);return new Response(f==="sdmx"?"unrecognized XML":deCsv);}) as typeof fetch;
 assert.equal((await fetchInternational("DE",transport,now))[0].id,"DE02Y");assert.deepEqual(visited,["sdmx","sdmx_csv"]);
 let calls=0;const denied=(async()=>{calls++;return new Response("",{status:429});}) as typeof fetch;
 await assert.rejects(fetchInternational("DE",denied,now),e=>officialFailure(e)==="HTTP_429");assert.equal(calls,1);
});
test("registered BLS request is bounded and credential absent from URL or returned observations",async()=>{
 const payload={status:"REQUEST_SUCCEEDED",Results:{series:[{seriesID:"LNS14000000",data:[{year:"2026",period:"M11",value:"4.0"}]}]}};
 const transport=(async(u:URL,init:RequestInit)=>{assert.equal(init.method,"POST");assert.equal(u.href,"https://api.bls.gov/publicAPI/v2/timeseries/data/");assert.equal(JSON.parse(String(init.body)).registrationkey,"fixture");return new Response(JSON.stringify(payload));}) as typeof fetch;
 const out=await fetchBlsDirect("LNS14000000",transport,now,"fixture");assert.equal(out[0].value,4);assert.ok(!JSON.stringify(out).includes("fixture"));
});
test("EIA stock fallback exact weekly identity, units, derived stock changes, and no fake flows",async()=>{
 const rows=[{series:"WCESTUS1",period:"2026-11-27",value:"422194",units:"MBBL"},{series:"WCESTUS1",period:"2026-11-20",value:"418906",units:"MBBL"},{series:"WDISTUS1",period:"2026-11-27",value:106809,units:"MBBL"}];
 const payload={response:{data:rows}};const out=parseEiaStocks(payload,now);assert.equal(out.find(r=>r.id==="EIA_CRUDE_STOCK_CHANGE")?.value,3.288);assert.ok(!out.some(r=>r.id==="EIA_CRUDE_IMPORTS"));
 assert.throws(()=>parseEiaStocks({response:{data:[{...rows[0],units:"MBBL/D"}]}},now));assert.throws(()=>parseEiaStocks({response:{data:[rows[0],rows[0]]}},now));assert.throws(()=>parseEiaStocks({response:{data:[{...rows[0],series:"OTHER"}]}},now));
 let calls=0;const transport=(async(u:URL)=>{calls++;assert.equal(u.hostname,"api.eia.gov");assert.equal(u.searchParams.get("frequency"),"weekly");assert.equal(u.searchParams.getAll("facets[series][]").length,4);return new Response(JSON.stringify(payload));}) as typeof fetch;
 assert.equal((await fetchEiaStocks(transport,now,"fixture")).length,4);assert.equal(calls,1);assert.ok(!JSON.stringify(out).includes("fixture"));
});
test("Malaysia catalogue documented envelope works after static-source failure",async()=>{
 const transport=(async(u:URL)=>u.hostname==="api.data.gov.my"?new Response(JSON.stringify({data:[{date:"2026-12-04",rate_type:"middle",usd:4.19,sgd:3.22}]})):new Response("unrecognized CSV")) as typeof fetch;
 const rows=await fetchMalaysiaMacro("fx",transport,now);assert.equal(rows.find(r=>r.id==="MY_USDMYR_BNM")?.value,4.19);
});

test("weekly supply fallback adds exact physical flows with one existing request; keeps stock panel",async()=>{
 const period="2026-11-27";
 const stocks=Object.keys(EIA_STOCKS).map(series=>({series,period,units:"MBBL",value:100000}));
 const flows=Object.keys(EIA_FLOWS).map(series=>({series,period,units:"MBBL/D",value:14000}));
 const payload={response:{data:[...stocks,...flows]}};
 const out=parseEiaWeeklySummary(payload,now);
 assert.equal(out.length,9);
 assert.equal(out.find(r=>r.id==="EIA_CRUDE_STOCKS")?.value,100);
 assert.equal(out.find(r=>r.id==="EIA_CRUDE_PRODUCTION")?.value,14000);
 assert.equal(out.find(r=>r.id==="EIA_PRODUCT_SUPPLIED")?.unit,"thousand_bpd");
 assert.ok(!out.some(r=>r.id==="EIA_PRODUCT_SUPPLIED_4W"));
 assert.throws(()=>parseEiaWeeklySummary({response:{data:[...stocks.slice(1),...flows]}},now));
 assert.throws(()=>parseEiaWeeklySummary({response:{data:[...stocks,{...flows[0],units:"MBBL"}]}},now));
 assert.throws(()=>parseEiaWeeklySummary({response:{data:[...stocks,flows[0],flows[0]]}},now));
 assert.throws(()=>parseEiaWeeklySummary({response:{data:[...stocks,{...flows[0],series:"OTHER"}]}},now));
 let calls=0;
 const transport=(async(u:URL)=>{calls++;assert.equal(u.origin+u.pathname,EIA_WEEKLY_SUMMARY_API);assert.equal(u.searchParams.get("frequency"),"weekly");assert.equal(u.searchParams.getAll("facets[series][]").length,9);return new Response(JSON.stringify(payload));}) as typeof fetch;
 assert.equal((await fetchEiaWeeklySummary(transport,now,"fixture")).length,9);
 assert.equal(calls,1);
});
