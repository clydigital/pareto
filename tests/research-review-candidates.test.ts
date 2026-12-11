import test from "node:test";
import assert from "node:assert/strict";
import {readReportIndex,reviewQueue} from "../web/research-report-index.js";
const now=Date.parse("2026-12-05T00:00:00Z");
const candidate={kind:"MARKET",instrument:"NDX",horizon:"1–5 sessions",stance:"CAUTION",confidence:"LOW",observation:"Example completed session",thesis:"Example thesis",countercase:"Example rival",trigger:"Example observable trigger",limitations:"No credit series",asOf:"2026-12-04T22:00:00Z",reviewBy:"2026-12-07T22:00:00Z"};
const r={lane:"INVESTIGATION",status:"PARTIAL",marker:"fixture",report_day:"2026-12-04",title:"Example",summary:"Example summary",limitations:"Partial evidence",report_url:"https://docs.google.com/document/d/fixture_123456/edit"};
const s={generatedAt:"2026-12-04T23:00:00Z",expectedSession:"2026-12-04",rows:[]};
test("research candidate requires evidence limitations and review deadline, never creates a trade or score",()=>{const q=reviewQueue(readReportIndex([{...r,review_candidates:[{...candidate,bullishWeight:99,action:"BUY"}]}],now),s,now);assert.equal(q.length,1);assert.equal(q[0].technical.state,"UNAVAILABLE");assert.equal(q[0].status,"DRAFT");assert.equal("action" in q[0],false);assert.equal("bullishWeight" in q[0],false);});
test("invalid review is isolated from verified report pointer; duplicates and future dates rejected",()=>{for(const a of [[{...candidate,countercase:""}],[candidate,candidate],[{...candidate,asOf:"2026-12-06T00:00:00Z"}]]){const p=readReportIndex([{...r,review_candidates:a}],now)[0];assert.equal(p.review_validation,"INVALID");assert.equal(p.report_url,r.report_url);assert.deepEqual(p.review_candidates,[]);}});
test("ready EMA context is descriptive only; stale snapshot or expired review cannot be treated as current",()=>{const p=readReportIndex([{...r,review_candidates:[candidate]}],now);const good={...s,rows:[{symbol:"QQQ",status:"INDICATIVE",session:s.expectedSession,scan:{observations:[{frame:"D",period:50,warmup:"READY"},{frame:"D",period:200,warmup:"READY"}]}}]};assert.equal(reviewQueue(p,good,now)[0].technical.state,"INDICATIVE");assert.equal(reviewQueue(p,good,Date.parse("2026-12-08T00:00:00Z"))[0].technical.state,"UNAVAILABLE");assert.equal(reviewQueue(p,good,Date.parse("2026-12-08T00:00:00Z"))[0].status,"REVIEW_DUE");});

test("Bursa issuer reviews are fundamental-only and cannot use US technical rows",()=>{
 for(const instrument of ["MY:5347","MY:6742","MY:5141"]){
  const p=readReportIndex([{...r,review_candidates:[{...candidate,kind:"EQUITY",instrument}]}],now);
  const q=reviewQueue(p,{...s,rows:[{symbol:instrument.slice(3),status:"INDICATIVE",session:s.expectedSession,scan:{observations:[{frame:"D",period:50,warmup:"READY"},{frame:"D",period:200,warmup:"READY"}]}}]},now);
  assert.equal(q.length,1);assert.equal(q[0].technical.state,"UNAVAILABLE");assert.match(q[0].technical.label,/Bursa/);
 }
 for(const instrument of ["MY:9999","MY:DAYANG","US:DAYANG","US:TENAGA"]){
  const p=readReportIndex([{...r,review_candidates:[{...candidate,kind:"EQUITY",instrument}]}],now)[0];
  assert.equal(p.review_validation,"INVALID");
 }
});
