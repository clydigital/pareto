import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {splitAttention,readIdeasToday} from "../web/attention-findings.js";
import {readReportIndex} from "../web/research-report-index.js";
import {safeDeskHash} from "../web/hosted-pkce.js";
const now=Date.parse("2026-12-07T16:00:00Z"),session="2026-12-04",asOf="2026-12-07T15:00:00Z",validUntil="2026-12-08T14:00:00Z";
const evidence=[{root:"tape:2026-12-04",family:"MARKET_TAPE",basis:"SOURCE_CHECKED",marker:"MP-test",url:"https://example.com/tape",claim:"Matched completed market structure",observedAt:"2026-12-04T21:00:00Z",session},{root:"issuer:release",family:"ISSUER",basis:"SOURCE_CHECKED",marker:"AI16-test",url:"https://example.com/release",claim:"Independent issuer disclosure",observedAt:asOf}];
const idea={id:"test-idea",instrument:"US:AAA",cluster:"industry",title:"Fixture hypothesis",tier:"PRIMARY",category:"STOCK",direction:"BULLISH",confidence:"MEDIUM",lenses:["TIMING_EXHAUSTION"],whyNow:"A dated premise changed",confirmation:"Reclaim the daily band",invalidation:"Close below support",countercase:"Demand deteriorates",limitation:"No intraday signal",reviewBy:validUntil,evidence};
const edition={version:1,session,marketState:"CURRENT",marketRevision:33,asOf,validUntil,status:"COMPLETE",inputs:["MACRO","CREATOR","AI16","EVENTS"].map(lane=>({lane,state:"VERIFIED",marker:lane+"-test"})),ideas:[idea]};
const body=(ideasToday:any)=>"Research report\n\nPARETO_ATTENTION_V1\n"+JSON.stringify({version:1,findings:[],ideasToday});
const read=(e:any,marker="BRI-test",lane="INVESTIGATION")=>readReportIndex([{lane,marker,report_day:"2026-12-07",status:"COMPLETE",title:"Test",summary:"Test",limitations:"Test",body:body(e),report_logged_at:asOf}],now,true)[0];
test("only Investigation publishes valid frozen edition; latest session and expiry gate active ideas",()=>{
 const r=read(edition);assert.equal(r.ideas_validation,"VALID");assert.equal(r.body,"Research report");
 const v=readIdeasToday([r],session,now);assert.equal(v.state,"COMPLETE");assert.equal(v.active.length,1);assert.equal(v.active[0].direction,"BULLISH");
 assert.equal(readIdeasToday([r],"2026-12-07",now).state,"REVIEW_DUE");
 assert.equal(readIdeasToday([r],session,Date.parse(validUntil)).active.length,0);
 assert.equal(readIdeasToday([r],session,now,"RETAINED").state,"REVIEW_DUE");
 assert.equal(readIdeasToday([read(edition,"AI16-test","AI16")],session,now).state,"NOT_PUBLISHED");
});
test("priority requires independent evidence and matching market; duplicate clusters and malformed private links rejected",()=>{
 for(const x of [{...edition,ideas:[{...idea,evidence:[evidence[0]]}]},{...edition,ideas:[{...idea,evidence:[evidence[0],{...evidence[1],root:evidence[0].root}]}]},{...edition,ideas:[{...idea,evidence:[{...evidence[0],session:"2026-12-03"},evidence[1]]}]},{...edition,ideas:[idea,{...idea,id:"another",instrument:"US:BBB"}]},{...edition,ideas:[{...idea,evidence:[evidence[0],{...evidence[1],url:"https://docs.google.com/document/d/private"}]}]}]){
 const r=splitAttention(body(x),now);assert.equal(r.validation,"VALID");assert.equal(r.ideas_validation,"INVALID");
 }
});
test("partial coverage cannot certify no opportunities; zero ideas allowed for verified or partial editions",()=>{
 const inputs=edition.inputs.map(i=>i.lane==="CREATOR"?{...i,state:"UNAVAILABLE",marker:null}:i);
 assert.equal(read({...edition,inputs,status:"NO_QUALIFIED_IDEAS",ideas:[]}).ideas_validation,"INVALID");
 assert.equal(readIdeasToday([read({...edition,inputs,status:"PARTIAL",ideas:[]})],session,now).state,"PARTIAL");
 assert.equal(readIdeasToday([read({...edition,status:"NO_QUALIFIED_IDEAS",ideas:[]})],session,now).state,"NO_QUALIFIED_IDEAS");
});
test("conflicting frozen editions withheld and old pages unchanged",()=>{
 const a=read(edition),b=read({...edition,ideas:[{...idea,direction:"BEARISH"}]},"BRI-other");
 assert.equal(readIdeasToday([a,b],session,now).state,"CONFLICT");
 assert.equal(safeDeskHash("#ideas-today"),"#hotpicks");
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 assert.match(app,/hotpicks:hotpicksPage/);
 assert.doesNotMatch(app.slice(app.indexOf("function v05Overview("),app.indexOf("function changesPage(")),/ideasTodayPage|dailyOpportunityPanel/);
 assert.doesNotMatch(app.slice(app.indexOf("function psPage("),app.indexOf("function psPageContent(")),/ideasTodayPage|dailyOpportunityPanel/);
});

test("priority attention may be WAIT without fresh tape, but technical setups still require matched evidence",()=>{
 const original={...evidence[1],root:"macro:release",family:"OFFICIAL_MACRO",marker:"MP-test",claim:"Independent macro release"};
 const x={...edition,status:"PARTIAL",marketState:"RETAINED",ideas:[{...idea,direction:"WAIT",evidence:[evidence[1],original]}]};
 assert.equal(read(x).ideas_validation,"VALID");
 assert.equal(read({...x,ideas:[{...x.ideas[0],category:"TECHNICAL"}]}).ideas_validation,"INVALID");
});
test("Hotpicks external widgets are opaque-origin isolated and provider data not scraped",()=>{
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8"),widget=readFileSync(new URL("../web/hotpicks-widget.html",import.meta.url),"utf8");
 assert.match(app,/sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"/);
 assert.doesNotMatch(app,/sandbox="[^"]*allow-same-origin/);
 assert.match(widget,/window\.top===window\.self\|\|window\.origin!=="null"/);
 assert.doesNotMatch(app.slice(app.indexOf("function hotpicksLive("),app.indexOf("function v05Overview(")),/FX, indices, gold & CFD movers|Technical ratings · TradingView/);
 assert.match(app,/hotpicks:hotpicksPage/);
});
