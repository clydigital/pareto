import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fedDecisionCandidates,parseFedDecision,readFedDecision,fedStatementUrl,fedImplementationUrl} from "../collectors/fed-policy-decision.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {macroConditions} from "../core/macro-conditions.ts";
import {readCalendar} from "../contracts/economic-calendar.ts";
import {attachCalendarValues} from "../web/calendar-values.js";
import {mergeCalendarBootstrap} from "../web/calendar-bootstrap.js";
import {officialRefresh} from "../jobs/official-refresh.ts";
const event={title:"FOMC rate decision and projections",region:"US",scheduledAt:"2026-12-09T19:00:00Z"};
const now=new Date("2026-12-11T03:35:00Z"),observed=new Date("2026-12-09T19:15:00Z");
const statement="<h1>Federal Reserve issues FOMC statement</h1><p>December 09, 2026</p><p>For release at 2:00 p.m.</p><p>The Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent.</p>";
const directive="<h1>Implementation Note issued December 9, 2026</h1><h2>Decisions Regarding Monetary Policy Implementation</h2><p>Effective December 10, 2026, the Federal Open Market Committee directs the Desk to:</p><ul><li>Undertake open market operations as necessary to maintain the federal funds rate in a target range of 4 to 4-1/4 percent.</li><li>Conduct standing overnight repurchase agreement operations at 4.25 percent.</li></ul>";
const decision=parseFedDecision(statement,directive,event,observed);
const fred=(d:string,value:number)=>({id:"FED_UPPER",value,date:d,publishedAt:"2026-12-09T18:00:00Z",source:"FRED DFEDTARU",url:"https://fred.stlouisfed.org/series/DFEDTARU",unit:"percent",timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});
test("match exact statement and effective directive, fail closed on mismatch or future event",()=>{
 assert.equal(decision.upper,4.25);assert.equal(decision.lower,4);assert.equal(decision.effectiveDate,"2026-12-10");
 assert.equal(decision.observedAt,observed.toISOString());assert.equal(readFedDecision(decision,observed)?.upper,4.25);
 assert.throws(()=>parseFedDecision(statement,directive.replace("4-1/4 percent","4-1/2 percent"),event,now));
 assert.throws(()=>parseFedDecision(statement,directive.replace("December 9, 2026","October 28, 2026"),event,now));
 assert.throws(()=>parseFedDecision(statement,directive,event,new Date("2026-12-09T18:00:00Z")));
 assert.equal(readFedDecision({...decision,implementationUrl:"https://example.com"},now),null);
});
test("macro and calendar separate announcement, effective observation and first-print provenance",()=>{
 const cache={version:1,entries:{"fed-policy-decision":cacheEntry(decision,observed),DFEDTARU:cacheEntry([fred("2026-12-09",4)],observed)}};
 const before=mergeOfficial({},{},{},cache,observed),after=mergeOfficial({},{},{},cache,now);
 const a=macroConditions(before.macro,observed),b=macroConditions(after.macro,now);
 assert.equal(a.metrics.find(m=>m.id==="FED_UPPER")?.value,4);
 assert.equal(a.fedPolicyDecision?.basisStatus,"ANNOUNCED_NOT_EFFECTIVE");
 assert.equal(b.metrics.find(m=>m.id==="FED_UPPER")?.value,4.25);
 assert.equal(b.metrics.find(m=>m.id==="FED_UPPER")?.date,"2026-12-10");
 assert.equal(b.fedPolicyDecision?.observedAt,observed.toISOString());
 assert.equal(b.fedPolicyDecision?.basisStatus,"OFFICIAL_DIRECTIVE_MIRROR_LAG");
 const cal=attachCalendarValues(mergeCalendarBootstrap(readCalendar(after.calendar,now),+now),b,after.macro.observations,[],+now,+now);
 const e=cal.events.find(e=>e.policyDecision);
 assert.equal(e.status,"OBSERVED");assert.equal(e.firstActual,null);assert.equal(e.forecast,null);assert.equal(e.surprise,null);
 assert.equal(e.metricReadings[0].latest.value,4.25);assert.equal(e.metricReadings[0].latest.at,observed.toISOString());
 const mirror={...fred("2026-12-10",4.5),publishedAt:now.toISOString()};
 const conflict=macroConditions({...after.macro,observations:[mirror]},now);
 assert.equal(conflict.metrics.find(m=>m.id==="FED_UPPER")?.value,4.5);
 assert.equal(conflict.fedPolicyDecision?.basisStatus,"MIRROR_DISAGREES_REVIEW");
});
test("official feed supports subsequent decisions beyond static bootstrap without extra feed polling",()=>{
 const t=new Date("2027-01-28T04:00:00Z"),d="2027-01-27",p="2027-01-27T19:00:00Z";
 const row={title:"Federal Reserve issues FOMC statement",url:fedStatementUrl(d),publishedAt:p};
 const cache={keylessMacro:{version:1,sources:{fedPolicy:{successAt:t.toISOString(),value:[row]}}}};
 assert.equal(fedDecisionCandidates([],cache,t)[0].scheduledAt,new Date(p).toISOString());
 assert.deepEqual(fedDecisionCandidates([],{keylessMacro:{version:1,sources:{fedPolicy:{successAt:t.toISOString(),value:[{...row,url:"https://example.com"}]}}}},t),[]);
});
test("existing official release pass persists the validated decision, does not repeatedly fetch it",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"pareto-policy-test-"));
 try{
  await writeFile(join(dir,"official-cache.json"),JSON.stringify({version:1,entries:{}}));
  let calls=0;const transport=(async(input:URL|string)=>{
   const url=String(input);if(url===fedStatementUrl("2026-12-09")){calls++;return new Response(statement);}
   if(url===fedImplementationUrl("2026-12-09")){calls++;return new Response(directive);}
   return new Response("",{status:503});
  }) as typeof fetch;
  const receipt=await officialRefresh(dir,{},transport,()=>now,Infinity,"releases",true);
  assert.equal(calls,2);assert.ok(receipt.results.some(r=>r.id==="fed-policy-decision"&&r.status==="UPDATED"));
  const saved=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));
  const m=mergeOfficial({},{},{},saved,now);assert.equal(macroConditions(m.macro,now).metrics.find(x=>x.id==="FED_UPPER")?.value,4.25);
  await officialRefresh(dir,{},transport,()=>now,Infinity,"releases",true);assert.equal(calls,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});
