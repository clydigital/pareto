import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {releasePriorityPlan,fitsOfficialCache} from "../jobs/official-refresh.ts";
import {cacheEntry,FRED_SERIES,parseFredRateCsv} from "../collectors/official-sources.ts";
const now=new Date("2026-12-11T03:35:00Z");
const fed={region:"US",title:"FOMC rate decision and projections",scheduledAt:"2026-12-09T19:00:00Z"};
const cpi={region:"US",title:"US CPI",scheduledAt:"2026-12-10T13:30:00Z"};
test("elapsed releases prioritize target rate and direct BLS, never treat calendar as an actual",()=>{
 const plan=releasePriorityPlan([fed,cpi],now,{},{});assert.equal(plan[0],"DFEDTARU");assert.deepEqual(plan.slice(1,3),["bls-direct-CUSR0000SA0","bls-direct-CUSR0000SA0L1E"]);assert.equal(plan.length,6);
 assert.deepEqual(releasePriorityPlan([{...cpi,scheduledAt:"2026-12-12T13:30:00Z"},{...fed,region:"EU"},{...fed,title:"FOMC press conference"},{...fed,scheduledAt:"2026-12-01T19:00:00Z"}],now,{},{}),[]);
});
test("pre-release cache can refresh once; actual post-release attempt suppresses repeat including failure",()=>{
 const pre=cacheEntry([],new Date("2026-12-10T12:00:00Z")),post=cacheEntry([],new Date("2026-12-10T14:00:00Z"));
 const plan=releasePriorityPlan([cpi],now,{"CPIAUCSL_MOM":pre,"bls-direct-CUSR0000SA0":post},{"bls-direct-CUSR0000SA0L1E":"2026-12-10T14:00:00Z"});
 assert.ok(plan.includes("CPIAUCSL_MOM"));assert.ok(!plan.includes("bls-direct-CUSR0000SA0"));assert.ok(!plan.includes("bls-direct-CUSR0000SA0L1E"));
});
test("official target-rate fallback validates series and preserves observation date",()=>{
 const s=FRED_SERIES.find(s=>s[0]==="DFEDTARU")!;
 const out=parseFredRateCsv(s,"observation_date,DFEDTARU\n2026-12-09,4.00\n2026-12-10,4.25\n",now);
 assert.equal(out.at(-1)?.value,4.25);assert.equal(out.at(-1)?.date,"2026-12-10");
 assert.throws(()=>parseFredRateCsv(s,"observation_date,SOFR\n2026-12-10,4.25\n",now));
});
test("funding recovery uses actual cache candidate capacity, not obsolete 2.4MB cutoff",()=>{
 const entries={existing:cacheEntry("x".repeat(3000000),now)};
 assert.ok(fitsOfficialCache({},entries,"nyfed-sofr",cacheEntry({rows:[{date:"2026-12-10",percent:4.2}]},now)));
 const source=readFileSync(new URL("../jobs/official-refresh.ts",import.meta.url),"utf8");
 assert.doesNotMatch(source,/2_400_000/);
 const worker=readFileSync(new URL("../jobs/persistent-official-oidc.ts",import.meta.url),"utf8");
 assert.ok(worker.indexOf('stage("RELEASE_PRIORITY"')<worker.indexOf('stage("KEYLESS_SOCIAL"'));
});

test("Reddit popularity is manual only and runs after official macro, not before core evidence",()=>{
 const worker=readFileSync(new URL("../jobs/persistent-official-oidc.ts",import.meta.url),"utf8");
 const call=worker.indexOf("await collectKeylessSocial(market.cache");
 assert.ok(call>worker.indexOf('stage("OFFICIAL_MACRO"'));
 assert.ok(worker.includes('if(!recovery&&process.env.GITHUB_EVENT_NAME==="workflow_dispatch"&&Date.now()-workerStarted<365000){try{const social=await collectKeylessSocial'));
 assert.equal((worker.match(/await collectKeylessSocial\(/g)||[]).length,1);
 assert.ok(worker.includes('scheduled?"ON_DEMAND":"DEFERRED"'));
});
