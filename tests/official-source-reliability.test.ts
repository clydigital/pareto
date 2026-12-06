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
