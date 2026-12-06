import test from "node:test";
import assert from "node:assert/strict";
import {readReportIndex,createReadCache,reviewQueue} from "../web/research-report-index.js";
const row={lane:"MACRO",status:"RECOVERED",marker:"fixture",report_day:"2026-12-04",title:"Example",summary:"Example summary",limitations:"Partial evidence",report_url:"https://docs.google.com/document/d/fixture_123456/edit"};
test("valid pointer, no arbitrary attributes or owner identifiers",()=>{assert.deepEqual(readReportIndex([{...row,owner_id:"secret",html_content:"<script>"}]),[row]);assert.deepEqual(readReportIndex([]),[]);});
test("reject unsafe URLs, malformed records, duplicate IDs and oversized collections",()=>{for(const url of ["javascript:alert(1)","https://docs.google.com.evil.test/document/d/fixture_123456/edit","https://docs.google.com/document/d/fixture_123456/edit?x=1"])assert.throws(()=>readReportIndex([{...row,report_url:url}]));assert.throws(()=>readReportIndex([row,row]));assert.throws(()=>readReportIndex([{...row,status:"CURRENT"}]));assert.throws(()=>readReportIndex(Array(26).fill(row)));});

test("no-login report reader exposes content, not owner or private URLs",()=>{const got=readReportIndex([{...row,body:"Verified finding",owner_id:"secret"}],Date.now(),true);assert.equal(got[0].report_url,null);assert.equal(got[0].body,"Verified finding");assert.equal(Object.hasOwn(got[0],"owner_id"),false);});

test("reader retains previously accepted data only on read failure, isolated by source",async()=>{let t=0;const read=createReadCache(()=>String(++t));const fail=async()=>{throw Error("Network unavailable");};const first=await read("macro",async()=>[row]);assert.equal(first.state,"READABLE");const retained=await read("macro",fail);assert.equal(retained.state,"RETAINED");assert.deepEqual(retained.data,[row]);assert.equal(retained.lastSuccess,first.lastSuccess);assert.equal((await read("creator",fail)).state,"UNAVAILABLE");assert.equal((await read("macro",async()=>({unexpected:true}))).state,"RETAINED");assert.deepEqual((await read("macro",async()=>[])).data,[]);assert.deepEqual((await read("macro",fail)).data,[]);});

test("same review in two reports is not a conflict; genuine same-clock disagreement is withheld",()=>{
 const now=Date.parse("2026-12-06T10:00:00Z"),candidate={kind:"MARKET",instrument:"SPX",horizon:"1–5 sessions",stance:"MIXED",confidence:"LOW",observation:"Dated observation",thesis:"Conditional recovery",countercase:"Credit weakens",trigger:"Next close",limitations:"Fixture",asOf:"2026-12-05T10:00:00Z",reviewBy:"2026-12-07T10:00:00Z"};
 const mk=(marker:string,day:string,changes={})=>readReportIndex([{...row,marker,report_day:day,status:"PARTIAL",review_candidates:[{...candidate,...changes}]}],now,true)[0];
 const a=mk("first","2026-12-05"),b=mk("second","2026-12-06"),s={generatedAt:new Date(now).toISOString(),rows:[]};
 assert.equal(reviewQueue([a,b],s,now).length,1);assert.equal(reviewQueue([b,a],s,now)[0].marker,"second");
 assert.equal(reviewQueue([a,mk("other","2026-12-06",{stance:"CAUTION"})],s,now).length,0);
 assert.equal(reviewQueue([a,{...b,status:"UNAVAILABLE",review_candidates:[{...candidate,stance:"CAUTION"}]}],s,now).length,1);
});
