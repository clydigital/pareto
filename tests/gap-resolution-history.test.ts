import {test} from "node:test";
import assert from "node:assert/strict";
import {splitAttention,gapHistory} from "../web/attention-findings.js";
import {readReportIndex} from "../web/research-report-index.js";
const now=Date.parse("2026-12-09T12:00:00Z");
const row={key:"shared.credit-oas",product:"SHARED",area:"Credit confirmation",priority:"P1",cause:"ACQUISITION",owner:"MACRO",status:"OPEN",impact:"Recovery confirmation",closureTest:"Check official release",evidence:"Missing dated release",sourceDate:null,priorMarker:null,reviewBy:"2026-12-10T00:00:00Z",verification:"NOT_VERIFIED",sourceLinks:[]};
const packet=(r:object,asOf="2026-12-08T12:00:00Z")=>({version:1,findings:[],gapReview:{version:1,asOf,rows:[r]}});
const report=(marker:string,p:object)=>{const x=splitAttention("Research\n\nPARETO_ATTENTION_V1\n"+JSON.stringify(p),now);return {marker,lane:"INVESTIGATION",status:"PARTIAL",gap_validation:x.gap_validation,gap_review:x.gap_review};};
const open=report("BRI-OPEN",packet(row));
const closed={...row,status:"RESOLVED",priorMarker:"BRI-OPEN",sourceDate:"2026-12-09",reviewBy:null,verification:"SOURCE_CHECKED",sourceLinks:["https://fred.stlouisfed.org/series/BAMLH0A0HYM2"],evidence:"Official dated release checked"};
const end=report("BRI-CLOSED",packet(closed,"2026-12-09T10:00:00Z"));
test("gap receipts require explicit linked closure; absence not resolution",()=>{
 assert.equal(gapHistory([open],now).open,1);
 assert.equal(gapHistory([end],now).reportedResolved,0);assert.equal(gapHistory([end],now).unlinked,1);
 const g=gapHistory([open,end],now);assert.equal(g.reportedResolved,1);assert.equal(g.rows[0].history.length,2);
 assert.equal(gapHistory([open,{marker:"OTHER",lane:"INVESTIGATION",status:"PARTIAL"}],now).open,1);
});
test("unverified closure, private evidence and conflicts are withheld",()=>{
 const bad=report("BAD",packet({...closed,verification:"NOT_VERIFIED"},"2026-12-09T10:00:00Z"));assert.equal(bad.gap_validation,"INVALID");
 const secret=report("PRIVATE",packet({...row,evidence:"my portfolio"}));assert.equal(secret.gap_validation,"INVALID");
 const conflict=report("BRI-CONFLICT",packet({...row,evidence:"Different claim"}));assert.equal(gapHistory([open,conflict],now).conflicts,1);
});
test("invalid gap packet does not invalidate existing findings envelope; report reader retains valid gap receipt",()=>{
 const raw=packet({...row,key:"INVALID KEY"});
 const x=splitAttention("Research\n\nPARETO_ATTENTION_V1\n"+JSON.stringify(raw),now);assert.equal(x.validation,"VALID");assert.equal(x.gap_validation,"INVALID");
 const r=readReportIndex([{marker:"BRI-OPEN",lane:"INVESTIGATION",status:"PARTIAL",report_day:"2026-12-08",title:"Review",summary:"Summary",limitations:"Limits",body:"Research\n\nPARETO_ATTENTION_V1\n"+JSON.stringify(packet(row))}],now,true)[0];assert.equal(r.gap_validation,"VALID");
});
