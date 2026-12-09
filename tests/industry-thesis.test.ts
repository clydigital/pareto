import test from "node:test";
import assert from "node:assert/strict";
import {splitAttention,industryThesisHistory} from "../web/attention-findings.js";
const now=Date.parse("2026-12-10T12:00:00Z");
const row={theme:"nuclear",state:"BASELINE",priorMarker:null,prior:"No earlier review",thesis:"Test financing and contracts",tailwind:"Reported award",headwind:"Funding not established",valuation:"Not assessed",beneficiaries:[{instrument:"US:CCJ",exposure:"Fuel exposure to verify",status:"TO_VERIFY"}],nextTest:"Check paid deliveries",limitations:"No confirmed valuation",sourceDate:"2026-12-09",reviewBy:"2026-12-12T00:00:00Z",verification:"SOURCE_CHECKED",sourceLinks:["https://example.org/original"]};
const report=(marker:string,x:any,asOf="2026-12-09T12:00:00Z",lane="INVESTIGATION")=>({...splitAttention("Report\n\nPARETO_ATTENTION_V1\n"+JSON.stringify({version:1,findings:[],industryReview:{version:1,asOf,rows:[x]}}),now),marker,lane,status:"COMPLETE"});
test("industry rows are sourced, bounded and investigation-only",()=>{
 const first=report("BRI-1",row);
 assert.equal(first.industry_validation,"VALID");
 assert.equal(industryThesisHistory([first],now).assessed,1);
 assert.equal(industryThesisHistory([report("BRI-2",row,undefined,"AI16")],now).assessed,0);
 const bad=report("BRI-3",{...row,sourceLinks:["https://news.google.com/rss/articles/xyz"]});
 assert.equal(bad.validation,"VALID");assert.equal(bad.industry_validation,"INVALID");
});
test("prior link, missing coverage and expiry remain explicit",()=>{
 const first=report("BRI-1",row);
 const second=report("BRI-2",{...row,state:"STRENGTHENED",priorMarker:"BRI-1",thesis:"New paid contract strengthens test"},"2026-12-10T00:00:00Z");
 const n=(a:any[])=>industryThesisHistory(a,now).rows.find(x=>x.id==="nuclear")!;
 assert.equal(n([second]).status,"UNLINKED_REVIEW");assert.equal(n([first,second]).status,"STRENGTHENED");
 assert.equal(industryThesisHistory([first,second],Date.parse("2026-12-13T00:00:00Z")).rows[0].status,"REVIEW_DUE");
 assert.equal(industryThesisHistory([],now).rows.length,11);
});
test("same-clock contradictory reviews withheld; invalid optional data isolated",()=>{
 const a=report("BRI-1",row),b=report("BRI-2",{...row,thesis:"Different premise"});
 assert.equal(industryThesisHistory([a,b],now).rows[0].status,"CONFLICT");
 assert.equal(report("BRI-3",{...row,state:"WEAKENED"}).industry_validation,"INVALID");
});
