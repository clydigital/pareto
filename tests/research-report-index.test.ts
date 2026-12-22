import test from "node:test";
import assert from "node:assert/strict";
import {readReportIndex,createReadCache,reviewQueue,reviewQueueState,compareReportLog} from "../web/research-report-index.js";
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

test("same-day ordering follows original logged clock, not manual marker; unknown is not newest",()=>{
 const now=Date.parse("2026-12-07T09:00:00Z");
 const p=(marker:string,at?:string)=>readReportIndex([{...row,marker,report_day:"2026-12-07",report_logged_at:at}],now,true)[0];
 const rows=[p("MP-20261207-MANUAL-0622","2026-12-06T22:25:06.000Z"),p("MP-20261207-1600","2026-12-07T08:26:10.000Z"),p("MP-20261207-MANUAL-UNKNOWN"),p("MP-20261207-MANUAL-GAPS","2026-12-07T07:40:00.000Z")];
 assert.deepEqual(rows.sort(compareReportLog).map(r=>r.marker),["MP-20261207-1600","MP-20261207-MANUAL-GAPS","MP-20261207-MANUAL-0622","MP-20261207-MANUAL-UNKNOWN"]);
 assert.equal(p("future","2026-12-08T00:00:00Z").loggedAt,undefined);
 assert.throws(()=>readReportIndex([{...row,report_day:"2026-12-08"}],now,true));
 assert.throws(()=>readReportIndex([{...row,report_day:"2026-11-31"}],now,true));
});
test("conclusion conflict is visible without admitting either contradictory judgment",()=>{
 const now=Date.parse("2026-12-07T09:00:00Z"),c={kind:"MARKET",instrument:"SPX",horizon:"1–5 sessions",stance:"MIXED",confidence:"LOW",observation:"Fixture",thesis:"Fixture",countercase:"Fixture",trigger:"Fixture",limitations:"Fixture",asOf:"2026-12-07T07:00:00Z",reviewBy:"2026-12-09T07:00:00Z"};
 const read=(marker:string,candidate:any)=>readReportIndex([{...row,marker,review_candidates:[candidate]}],now,true)[0];
 const result=reviewQueueState([read("first",c),read("second",{...c,stance:"CAUTION"}),read("bad",{...c,stance:"UNKNOWN"})],{},now);
 assert.equal(result.reviews.length,0);assert.equal(result.conflicts.length,1);assert.deepEqual(result.conflicts[0].markers,["first","second"]);assert.deepEqual(result.invalidReports,["bad"]);
});

import {expectedResearchDeliveries,researchDeliveryKeys,researchDeliveryAudit} from "../web/research-report-index.js";
test("exact delivery audit ignores manual supplements, separates recovery and missing delivery",()=>{
 const now=Date.parse("2026-12-12T01:30:00+08:00"),slots=expectedResearchDeliveries(now);
 assert.equal(slots.length,12);
 assert.ok(slots.some(x=>x.marker==="BRI-20261211-2125"));
 const slot=slots.find(x=>x.marker==="MP-20261211-2055")!;
 const row={key:"report:"+slot.marker,payload:{marker:slot.marker,lane:slot.lane,report_day:slot.day,status:"PARTIAL"},report_logged_at:new Date(slot.at+5*60000).toISOString()};
 const a=researchDeliveryAudit(slots,[row],"READABLE",now);
 assert.equal(a.delivered,1);assert.equal(a.missing,11);
 assert.equal(researchDeliveryAudit(slots,[row],"RETAINED",now).missing,0);
 const recovery={...row,key:row.key+"-R1",payload:{...row.payload,marker:slot.marker+"-R1",status:"RECOVERED"}};
 assert.equal(researchDeliveryAudit(slots,[recovery],"READABLE",now).rows.find(x=>x.marker===slot.marker)!.state,"RECOVERED_REPORT");
 assert.equal(researchDeliveryAudit(slots,[row,recovery],"READABLE",now).rows.find(x=>x.marker===slot.marker)!.state,"RECEIPT_CONFLICT");
 assert.equal(researchDeliveryAudit(slots,[{...row,key:"report:MP-20261211-MANUAL-2055"}],"READABLE",now).state,"UNVERIFIED");
 assert.equal(researchDeliveryKeys(slots).length,24);
});
test("delivery cadence respects grace and saved weekend event slots",()=>{
 const now=Date.parse("2026-12-13T22:00:00+08:00");
 const slots=expectedResearchDeliveries(now);
 assert.ok(slots.some(x=>x.marker==="ME-20261213-1935"));
 assert.ok(!slots.some(x=>x.marker==="ME-20261213-0735"||x.marker==="ME-20261212-1935"));
 assert.ok(!slots.some(x=>x.marker==="BRI-20261213-2125"));
 assert.equal(expectedResearchDeliveries(Date.parse("2026-12-09T23:59:00+08:00")).length,0);
});

test("balanced cadence preserves historical slots and expects only planned weekday/weekend reports after cutover",()=>{
 const sat=expectedResearchDeliveries(Date.parse("2026-12-12T23:59:00+08:00")).filter(x=>x.day==="2026-12-12");
 assert.deepEqual(sat.filter(x=>x.lane==="MACRO").map(x=>x.time),["11:35"]);
 assert.equal(sat.filter(x=>x.lane==="INVESTIGATION").length,0);
 const sun=expectedResearchDeliveries(Date.parse("2026-12-13T23:59:00+08:00")).filter(x=>x.day==="2026-12-13");
 assert.equal(sun.filter(x=>x.lane==="MACRO").length,0);
 assert.deepEqual(sun.filter(x=>x.lane==="INVESTIGATION").map(x=>x.time),["21:25"]);
 const mon=expectedResearchDeliveries(Date.parse("2026-12-14T23:59:00+08:00")).filter(x=>x.day==="2026-12-14");
 assert.equal(mon.length,10);
 assert.deepEqual(mon.filter(x=>x.lane==="MACRO").map(x=>x.time),["20:55","11:35"]);
 assert.deepEqual(mon.filter(x=>x.lane==="INVESTIGATION").map(x=>x.time),["21:25","12:05"]);
 const prior=expectedResearchDeliveries(Date.parse("2026-12-12T01:30:00+08:00"));
 assert.ok(prior.some(x=>x.marker==="MP-20261211-1455"));
 assert.ok(prior.some(x=>x.marker==="BRI-20261211-1525"));
});

test("AI16 pause preserves past delivery slots but removes future obligations",()=>{
 const before=expectedResearchDeliveries(Date.parse("2026-12-22T20:00:00+08:00"));
 const after=expectedResearchDeliveries(Date.parse("2026-12-23T20:00:00+08:00"));
 assert.ok(before.some(x=>x.marker==="AI16-20261222-0800"));
 assert.ok(!after.some(x=>x.lane==="AI16"));
 assert.ok(after.some(x=>x.marker==="CMI-20261223-0825"));
});
