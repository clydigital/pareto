import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {parseCpiArchive,nextCpiRelease} from "../collectors/cpi-archive.ts";
import {readCpiRelease,cpiArchiveUrl} from "../web/cpi-release.js";
import {scheduleBootstrap} from "../web/calendar-bootstrap.js";
import {attachCalendarValues} from "../web/calendar-values.js";
import {mergeOfficial} from "../core/official-evidence.ts";
import {macroConditions} from "../core/macro-conditions.ts";
import {officialRefresh} from "../jobs/official-refresh.ts";
const now=new Date("2026-12-11T03:35:00Z"),event=scheduleBootstrap(+now).find(e=>e.id==="us-cpi-2026-11")!;
const row=(name:string,v:string[])=>"<tr><th>"+name+"</th>"+v.map(x=>"<td>"+x+"</td>").join("")+"</tr>";
// Compact structural fixture based on the dated November BLS release's Table 1.
// Not a claim that a full live HTTP response was retrieved.
const table="<table><caption>Table 1. Consumer Price Index for All Urban Consumers (CPI-U): U.S. city average, by expenditure category, November 2026</caption><thead><tr><th>Expenditure category</th><th>Relative importance</th><th colspan='3'>Unadjusted indexes</th><th colspan='2'>Unadjusted percent change</th><th colspan='3'>Seasonally adjusted percent change</th></tr></thead><tbody>"+
row("All items",["100.000","324.122","337.511","336.040","3.7","-0.4","0.6","0.4","-0.1"])+
row("All items less food and energy",["78.918","330.000","339.000","339.570","2.9","0.2","0.3","0.3","0.2"])+"</tbody></table>";
const html="<h1>CONSUMER PRICE INDEX - NOVEMBER 2026</h1><p>8:30 a.m. (ET) Thursday, December 10, 2026 USDL-26-1764</p>"+table;
test("official CPI archive exact date and distinct adjustment bases",()=>{
 const p=parseCpiArchive(html,event,now);
 assert.deepEqual([p.headlineMoM,p.coreMoM,p.headlineYoY,p.coreYoY],[-.1,.2,3.7,2.9]);
 assert.equal(p.url,cpiArchiveUrl("2026-12-10"));
 assert.throws(()=>parseCpiArchive(html.replace("December 10, 2026","December 9, 2026"),event,now));
 assert.throws(()=>parseCpiArchive(html.replace("Unadjusted percent change","Unknown basis"),event,now));
 assert.throws(()=>parseCpiArchive(html.replace("NOVEMBER 2026","OCTOBER 2026"),event,now));
 assert.throws(()=>parseCpiArchive(html,event,new Date("2026-12-10T13:00:00Z")));
 assert.equal(readCpiRelease({...p,url:"https://example.com"},+now),null);
 const missing=parseCpiArchive(html.replace("<td>3.7</td>","<td>-</td>"),event,now);
 assert.equal(missing.headlineYoY,null);
});
test("existing release pass persists one archive with cooldown, exact Calendar reading, no false consensus or series overwrite",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"pareto-cpi-test-"));
 try{
  await writeFile(join(dir,"official-cache.json"),JSON.stringify({version:1,entries:{}}));
  let calls=0;const transport=(async(input:URL|string)=>{
   if(String(input)===cpiArchiveUrl("2026-12-10")){calls++;return new Response(html);}
   return new Response("",{status:503});
  }) as typeof fetch;
  const receipt=await officialRefresh(dir,{},transport,()=>now,Infinity,"releases",true);
  assert.equal(calls,1);assert.ok(receipt.results.some(r=>r.id==="bls-cpi-archive"&&r.status==="UPDATED"));
  const saved=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));
  const merged=mergeOfficial({},{},{},saved,now),macro=macroConditions(merged.macro,now);
  assert.equal(macro.cpiReleases[0].headlineYoY,3.7);
  assert.equal(macro.metrics.find(m=>m.id==="US_CPI_YOY")?.value,null);
  const cal=attachCalendarValues({events:[event]},macro,[],[],+now,+now),e=cal.events[0];
  assert.equal(e.status,"OBSERVED");assert.equal(e.firstActual,null);assert.equal(e.surprise,null);
  assert.equal(e.metricReadings.find(r=>r.id==="US_CPI_MOM").releaseValue.value,-.1);
  assert.equal(e.metricReadings.find(r=>r.id==="US_CORE_CPI_YOY_NSA").releaseValue.value,2.9);
  assert.equal(e.metricReadings.find(r=>r.id==="US_CORE_CPI_YOY_NSA").releaseValue.at,now.toISOString());
  const later=+now+60000,repeated=attachCalendarValues(cal,macro,[],[],later,later);
  assert.equal(repeated.events[0].metricReadings.find(r=>r.id==="US_CPI_MOM").releaseValue.at,now.toISOString());
  assert.equal(nextCpiRelease([event],macro.cpiReleases,now),null);
  await officialRefresh(dir,{},transport,()=>now,Infinity,"releases",true);assert.equal(calls,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
