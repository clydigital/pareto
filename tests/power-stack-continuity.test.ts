import test from "node:test";import assert from "node:assert/strict";import {powerResearchCoverage} from "../web/power-stack-review.js";
test("new source-dated review does not mutate historical grouping or hide missing symbols",()=>{const now=Date.parse("2026-12-06T12:00:00Z");const a={status:"HISTORICAL",decisionWatch:[{ticker:"NVDA",group:"CONSIDER",asOf:"2026-12-03"},{ticker:"DAYANG",group:"BUY",asOf:"2026-12-03"},{ticker:"TSLA",group:"SELL",asOf:"2026-12-03"}]};const r={kind:"EQUITY",instrument:"US:NVDA",asOf:"2026-12-05T00:00:00Z",reviewBy:"2026-12-07T00:00:00Z"};const x=powerResearchCoverage(a,[r,{...r,instrument:"US:DAYANG"},{...r,instrument:"US:TSLA",reviewBy:"2026-12-06T00:00:00Z"}],now);assert.equal(x.current,1);assert.equal(x.due,1);assert.equal(x.missing,1);assert.equal(x.rows[1].reviews.length,0);assert.equal(x.rows[2].group,"SELL");assert.equal(a.decisionWatch[0].group,"CONSIDER");});

test("expired latest review supersedes an older unexpired view; unsupported local identities remain separate",()=>{
 const now=Date.parse("2026-12-11T12:00:00Z");
 const a={status:"HISTORICAL",decisionWatch:["NVDA","DAYANG","YTLPOWR","TNB"].map(ticker=>({ticker,group:"CONSIDER",asOf:"2026-12-06"}))};
 const old={kind:"EQUITY",instrument:"US:NVDA",horizon:"2–6 weeks",asOf:"2026-12-07T00:00:00Z",reviewBy:"2026-12-14T00:00:00Z",status:"DRAFT"};
 const newest={...old,asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-11T00:00:00Z",status:"REVIEW_DUE"};
 const x=powerResearchCoverage(a,[old,newest,...["DAYANG","YTLPOWR","TNB"].map(s=>({...old,instrument:"US:"+s}))],now);
 assert.equal(x.current,0);assert.equal(x.due,1);assert.equal(x.outside,0);assert.equal(x.other.length,0);
 assert.deepEqual(x.rows[0].reviews,[newest]);assert.ok(x.rows.slice(1).every(r=>r.scope==="MY_REVIEW"&&r.reviews.length===0));
 const mixed=powerResearchCoverage(a,[old,newest,{...old,horizon:"1–5 sessions"}],now);
 assert.equal(mixed.current,1);assert.equal(mixed.rows[0].reviews.length,2);
});

test("verified Bursa aliases match exact MY codes and never resurrect US alias reviews",()=>{
 const now=Date.parse("2026-12-11T12:00:00Z");
 const a={status:"HISTORICAL",decisionWatch:["TNB","YTLPOWR","DAYANG","XAUUSD"].map(ticker=>({ticker,group:"CONSIDER",asOf:"2026-12-06"}))};
 const candidate={kind:"EQUITY",horizon:"2–6 weeks",asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-14T00:00:00Z",status:"DRAFT"};
 const x=powerResearchCoverage(a,["MY:5347","MY:6742","MY:5141","US:DAYANG","MY:9999"].map(instrument=>({...candidate,instrument})),now);
 assert.equal(x.current,3);assert.equal(x.outside,1);assert.equal(x.other.length,0);
 assert.deepEqual(x.rows.slice(0,3).map(r=>r.instrument),["MY:5347","MY:6742","MY:5141"]);
 assert.ok(x.rows.slice(0,3).every(r=>r.scope==="MY_REVIEW"&&r.reviews.length===1));
});

import {readFileSync} from "node:fs";
import vm from "node:vm";
test("Bursa readiness always exposes three research names without exposing private valuation state to public readers",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("function bursaDecisionReadiness("),end=source.indexOf("function bursaDecisionPanel(",start);
 assert.ok(start>=0&&end>start);
 const model=vm.runInNewContext(source.slice(start,end)+";bursaDecisionReadiness");
 const now=Date.parse("2026-12-11T12:00:00Z");
 const review={instrument:"MY:5347",horizon:"2–6 weeks",asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-14T00:00:00Z",status:"DRAFT"};
 const s={publicResearch:true,portfolio:{status:"READY",items:[{id:"MY:5347",currency:"MYR",price:12,valuation:{status:"CURRENT"}}]},powerStackCoverage:{rows:[],other:[review]}};
 const r=model(s,now);assert.equal(r.length,3);assert.equal(r[0].current,1);assert.equal(r[0].valuation,"Not connected");assert.equal(r[1].state,"NO ADMITTED REVIEW");
 const privateRows=model({...s,publicResearch:false},now);assert.equal(privateRows[0].valuation,"Sourced range available");
 const expired={...review,asOf:"2026-12-11T01:00:00Z",reviewBy:"2026-12-11T02:00:00Z",status:"REVIEW_DUE"};
 const x=model({...s,powerStackCoverage:{rows:[],other:[review,expired]}},now);
 assert.equal(x[0].current,0);assert.equal(x[0].state,"REVIEW DUE");
});

test("Bursa owner quote parser fails closed on mismatch and keeps batch timestamp",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("const bursaQuoteSymbols="),end=source.indexOf("async function requestBursaQuote(",start);
 assert.ok(start>=0&&end>start);
 const qualify=vm.runInNewContext(source.slice(start,end)+";qualifiedBursaQuote");
 const now=Date.parse("2026-12-11T12:00:00Z");
 const q={status:"OBSERVATION",symbol:"5347",currency:"MYR",source:"iSaham",price:12.34,observedAt:"2026-12-11T17:00:00+08:00",retrievedAt:"2026-12-11T11:59:00Z"};
 const o=qualify("5347",q,now);assert.equal(o.price,12.34);assert.equal(o.observedAt,q.observedAt);assert.match(o.timeBasis,/not a trade timestamp/);
 for(const bad of [{...q,symbol:"6742"},{...q,currency:"USD"},{...q,price:0},{...q,observedAt:"2026-12-12T17:00:00+08:00"},{...q,retrievedAt:"2026-12-12T00:00:00Z"},{...q,status:"QUOTA_LIMIT"},{...q,source:"Other"}])assert.equal(qualify("5347",bad,now),null);
 assert.equal(qualify("9999",{...q,symbol:"9999"},now),null);
});
test("Bursa quote rendering is owner-only and requests are not automatic",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("const bursaQuoteSymbols="),end=source.indexOf("function bursaDecisionReadiness(",start);
 let calls=0;
 const FixedDate=class extends Date {static now(){return Date.parse("2026-12-11T12:00:00Z");}};
 const ctx={Date:FixedDate,window:{paretoIsSignedIn:()=>true,paretoRequestQuote:()=>{calls++;}},esc:String,fmt:String,btn:()=>"BUTTON"};
 const cell=vm.runInNewContext(source.slice(start,end)+";bursaQuoteCell",ctx);
 assert.match(cell({publicResearch:true},"5347"),/sign in/);
 assert.equal(cell({publicResearch:false},"5347"),"BUTTON");assert.equal(calls,0);
 assert.match(source,/\+\+bursaQuoteEpoch;bursaQuoteState\.clear\(\)/);
});

test("Bursa valuation comparison uses only qualified recent exact MYR quote and private current valuation",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("function bursaValuationComparison("),end=source.indexOf("function bursaValuationCell(",start);
 assert.ok(start>=0&&end>start);
 const compare=vm.runInNewContext(source.slice(start,end)+";bursaValuationComparison");
 const now=Date.parse("2026-12-11T16:00:00Z"),id="MY:5347";
 const v={instrumentId:id,currency:"MYR",status:"CURRENT",low:8,base:10,high:12,asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-14T00:00:00Z"};
 const item={id,market:"MY",currency:"MYR",valuation:v,price:null};
 const s={publicResearch:false,portfolio:{status:"READY",items:[item]}};
 const o={symbol:"5347",source:"iSaham",price:10,observedAt:"2026-12-11T17:00:00+08:00",retrievedAt:"2026-12-11T09:01:00Z"};
 const q={status:"OBSERVATION",pending:false,observation:o};
 const x=compare(s,id,q,now);assert.equal(x.state,"COMPARABLE");assert.ok(Math.abs(x.gaps[0]+20)<1e-9);assert.equal(x.gaps[1],0);assert.ok(Math.abs(x.gaps[2]-20)<1e-9);
 assert.equal(item.price,null);
 assert.equal(compare({...s,publicResearch:true},id,q,now).state,"NOT_CONNECTED");
 assert.equal(compare(s,id,{...q,status:"QUOTA_LIMIT"},now).state,"QUOTE_REQUIRED");
 assert.equal(compare(s,id,{...q,pending:true},now).state,"QUOTE_REQUIRED");
 assert.equal(compare(s,id,{...q,observation:{...o,symbol:"6742"}},now).state,"QUOTE_REQUIRED");
 assert.equal(compare(s,id,{...q,observation:{...o,observedAt:"2026-12-10T17:00:00+08:00"}},now).state,"QUOTE_AGED");
 const withValuation=(valuation:unknown)=>({...s,portfolio:{...s.portfolio,items:[{...item,valuation}]}});
 assert.equal(compare(withValuation(null),id,q,now).state,"NO_VALUATION");
 assert.equal(compare(withValuation({...v,reviewBy:"2026-12-11T12:00:00Z"}),id,q,now).state,"REVIEW_DUE");
 assert.equal(compare(withValuation({...v,currency:"USD"}),id,q,now).state,"INVALID_VALUATION");
 assert.equal(compare(withValuation({...v,low:15}),id,q,now).state,"INVALID_VALUATION");
});

test("Bursa quote retirement is evaluated in MYT and blocks valuation comparisons",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("const bursaQuoteSymbols="),end=source.indexOf("async function requestBursaQuote(",start);
 const retired=vm.runInNewContext(source.slice(start,end)+";bursaQuoteRetired");
 assert.equal(retired(Date.parse("2027-01-05T15:59:59Z")),false);
 assert.equal(retired(Date.parse("2027-01-05T16:00:00Z")),true);
});
