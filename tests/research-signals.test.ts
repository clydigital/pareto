import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const code=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const start=code.indexOf("// Prediction/compute intelligence:"),end=code.indexOf("\nfunction macroPage(){",start);
assert.ok(start>=0&&end>start);
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const ctx=runInNewContext(code.slice(start,end)+"\n({readResearchSignals,signalBody,researchSignalPanel})",{
 URL,Date,Map,Set,JSON,Number,Math,esc,fmt:(v:number)=>v.toFixed(2),
 btn:()=>"<button>Read source report</button>",empty:(v:string)=>esc(v),card:(t:string,b:string,f:string)=>t+b+f,
 snapshot:{researchVault:{reports:[]}}
});
const now=Date.parse("2026-12-07T12:00:00Z");
const pred={kind:"PREDICTION",id:"test-fed-25",label:"Synthetic Fed question",asOf:"2026-12-07T10:00:00Z",sourceUrl:"https://polymarket.com/event/synthetic-fed",note:"Synthetic context",value:0,change24h:null,change7d:0,volumeUsd:1000,liquidityUsd:100,spreadPp:2,quoteType:"MID",deadline:"2026-12-10T00:00:00Z",resolution:"Synthetic rules"};
const gpu={kind:"GPU",id:"H200",label:"Synthetic H200 index",asOf:"2026-12-07T10:00:00Z",observedOn:"2026-12-06",sourceUrl:"https://data.ornn.com/markets",note:"Synthetic benchmark",value:5,change24h:null,change7d:-20,change30d:null,unit:"USD/GPU-hour"};
const position={kind:"POSITIONING",id:"synthetic-flow",label:"Synthetic trade",asOf:"2026-12-07T11:00:00Z",sourceUrl:"https://polymarket.com/event/synthetic-fed",note:"Aggregate only",value:1000,side:"YES",market:"Synthetic market",metric:"EXECUTED_NOTIONAL_USD"};
const report=(rows:unknown[],lane="MACRO",marker="MP-fixture",status="PARTIAL")=>({lane,marker,status,body:"Research prose.\n\nPARETO_SIGNALS_V1 "+JSON.stringify({version:1,rows})});
const parse=(rs:unknown[])=>ctx.readResearchSignals(rs,now);
test("separate units, preserve zero, unknown and source identity",()=>{
 const a=parse([report([pred,position]),report([gpu],"AI16","AI-fixture")]);
 assert.equal(a.rows.length,3);assert.equal(a.rejected,0);
 assert.equal(a.rows.find(x=>x.kind==="PREDICTION").value,0);
 assert.equal(a.rows.find(x=>x.kind==="PREDICTION").change24h,null);
 assert.equal(a.rows.find(x=>x.kind==="GPU").unit,"USD/GPU-hour");
 assert.equal(a.rows.find(x=>x.kind==="GPU").change7d,-20);
 assert.equal(a.rows.find(x=>x.kind==="POSITIONING").metric,"EXECUTED_NOTIONAL_USD");
 assert.equal(ctx.signalBody(report([pred]).body).trim(),"Research prose.");
});
test("malformed, unauthorized lane, unsafe URLs, future or impossible values rejected",()=>{
 const a=parse([report([{...pred,id:"bad-price",value:101},{...pred,id:"bad-url",sourceUrl:"https://polymarket.com.evil.test/event/a"},{...pred,id:"bad-date",asOf:"2026-12-08T00:00:00Z"},{...pred,id:"bad-calendar",asOf:"2026-11-31T10:00:00Z"},{...pred,id:"bad-change",change7d:"5"},gpu])]);
 assert.equal(a.rows.length,0);assert.equal(a.rejected,6);
 assert.equal(parse([report([pred],"MACRO","MP-bad","UNAVAILABLE")]).rows.length,0);
 assert.equal(parse([report([pred,pred])]).rows.length,0);
 assert.equal(parse([{...report([]),body:"PARETO_SIGNALS_V1 broken"}]).rejected,1);
 assert.equal(parse([report(Array(17).fill(pred))]).rejected,1);
});
test("newest accepted quote wins; tied conflicts withheld; stale and expired labeled",()=>{
 const a=parse([report([{...pred,value:75,asOf:"2026-12-06T10:00:00Z"}],"MACRO","MP-old"),report([pred])]);
 assert.equal(a.rows.length,1);assert.equal(a.rows[0].value,0);
 assert.equal(parse([report([pred]),report([{...pred,value:50}],"MACRO","MP-tie")]).conflicts,1);
 assert.equal(parse([report([{...pred,asOf:"2026-12-04T10:00:00Z"}])]).rows[0].state,"STALE");
 assert.equal(parse([report([{...pred,deadline:"2026-12-07T11:00:00Z"}])]).rows[0].state,"EXPIRED");
 assert.equal(parse([report([{...gpu,observedOn:"2026-12-01"}],"AI16")]).rows[0].state,"STALE");
});
test("empty state is explicit and all panel routes use reader",()=>{
 assert.match(ctx.researchSignalPanel("PREDICTION"),/No qualified source-dated observations/);
 assert.match(ctx.researchSignalPanel("GPU"),/USD per GPU-hour/);
 assert.match(ctx.researchSignalPanel("POSITIONING"),/Not holdings/);
 assert.match(code,/if\(macroView==="Expectations"\)return tabs\+researchSignalPanel\("PREDICTION"\)/);
 assert.match(code,/function intelligencePage.*researchSignalPanel\("POSITIONING"\)/);
 assert.match(code,/function fundamentalsPage.*researchSignalPanel\("GPU"\)/);
});
