import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const start=app.indexOf("let xlWindow="),end=app.indexOf("\nfunction screenerPage(){",start);
assert.ok(start>=0&&end>start);
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,"");
const fmt=(v:unknown)=>typeof v==="number"?v.toFixed(2):"—";
const session="2026-12-04",source="Massive unadjusted completed closes";
const row=(symbol:string,ret:number,s=session,src=source)=>({symbol,session:s,source:src,status:"COMPLETED_CLOSE",close:100,returns:{1:ret/5,3:ret/2,5:ret}});
const fixture={expectedSession:session,rows:[],bulkMarket:{session,source,rows:[row("SPY",2),row("RSP",1),row("QQQ",3),row("XLK",5),row("XLP",-2),row("XLU",0),row("XLY",9,"2026-12-03"),row("XLV",7,session,"Other"),row("XLF",3),row("XLF",4)]}};
const evaluate=(data:unknown,expr:string)=>runInNewContext(app.slice(app.indexOf("const sentiPrefix="),app.indexOf("function sentiSensePanel("))+"\n"+app.slice(start,end)+"\n"+expr,{snapshot:data,esc,fmt,tone:(v:number)=>v>0?"up":v<0?"down":"muted",btn:(label:string)=>label,table:(_heads:unknown,rows:unknown)=>JSON.stringify(rows),card:(_t:unknown,b:unknown)=>b});
test("XL absolute and benchmark comparisons use one source, session and distinct instruments",()=>{
 const m=evaluate(fixture,'xlComparisonModel(snapshot,5,"SPY")');
 assert.equal(m.rows[0].s,"XLK");assert.equal(m.rows[0].values[5],3);
 assert.equal(m.rows.find((r:any)=>r.s==="XLP").values[5],-4);
 assert.equal(m.rows.find((r:any)=>r.s==="XLU").values[5],-2);
 for(const s of ["XLY","XLV","XLF","XLE"])assert.equal(m.rows.find((r:any)=>r.s===s).values[5],null);
 assert.equal(m.values.length,3);assert.equal(m.cells,9);
 assert.equal(evaluate(fixture,'xlComparisonModel(snapshot,5,"QQQ").rows[0].values[5]'),2);
 assert.equal(evaluate(fixture,'xlComparisonModel(snapshot,5,"Absolute").rows.find(r=>r.s==="XLU").values[5]'),0);
});
test("missing benchmark does not turn into zero; ranked bars and heatmap show missing separately",()=>{
 const noQQQ={...fixture,bulkMarket:{...fixture.bulkMarket,rows:fixture.bulkMarket.rows.filter(r=>r.symbol!=="QQQ")}};
 assert.equal(evaluate(noQQQ,'xlComparisonModel(snapshot,5,"QQQ").values.length'),0);
 const html=evaluate(fixture,'sectorComparison()');
 assert.match(html,/xl-positive/);assert.match(html,/xl-negative/);assert.match(html,/xl-flat/);assert.match(html,/xl-missing/);assert.match(html,/No data/);assert.match(html,/Return matrix/);
 const empty=evaluate({expectedSession:session,rows:[]},'sectorComparison()');
 assert.match(empty,/No matched sector observations/);assert.doesNotMatch(empty,/class="xl-positive"/);
});
test("private fallback refuses mismatched source URLs and never uses quote change",()=>{
 const daily=(symbol:string,sourceUrl:string|null,ret:number)=>({symbol,sourceUrl,session,status:"INDICATIVE",price:100,returns:{5:ret},quote:{changePct:999}});
 const data={expectedSession:session,rows:[daily("SPY","https://example.com/price",1),daily("XLK","https://example.com/price",2),daily("XLP","https://example.com/other",4)]};
 assert.equal(evaluate(data,'xlComparisonModel(snapshot,5,"SPY").rows[0].values[5]'),1);
 assert.equal(evaluate(data,'xlComparisonModel(snapshot,1,"Absolute").values.length'),0);
 assert.equal(evaluate(data,'xlComparisonModel(snapshot,5,"Absolute").values.length'),1);
});

test("the entire 33-cell matrix stays identical across chart windows for every benchmark",()=>{
 const symbols=["XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY"];
 const all={...fixture,bulkMarket:{session,source,rows:[row("SPY",2),row("RSP",1),row("QQQ",3),...symbols.map((s,i)=>({...row(s,0),returns:{1:i-5,3:5-i,5:(i%3)*4-i}}))]}};
 for(const b of ["Absolute","SPY","RSP","QQQ"]){
  const matrices=[1,3,5].map(n=>evaluate(all,`xlWindow=${n};xlBenchmark=${JSON.stringify(b)};sectorComparison().split('<div class="xl-heatmap">')[1].split('<details class="xl-details">')[0]`));
  assert.ok(matrices[0]);assert.equal(matrices[0],matrices[1]);assert.equal(matrices[0],matrices[2]);
  const model=evaluate(all,`xlComparisonModel(snapshot,1,${JSON.stringify(b)})`);
  assert.equal(model.cells,33);assert.equal(JSON.stringify(model.matrixRows.map((r:any)=>r.s)),JSON.stringify(symbols));
  assert.notEqual(evaluate(all,`xlComparisonModel(snapshot,1,${JSON.stringify(b)}).rows[0].s`),evaluate(all,`xlComparisonModel(snapshot,3,${JSON.stringify(b)}).rows[0].s`));
 }
});
test("missing selected-window data cannot hide the other two matrix columns",()=>{
 const data={expectedSession:session,publicResearch:true,collectionSummary:{prices:1},rows:[{symbol:"SPY",sourceUrl:"https://example.com/price",session,status:"INDICATIVE",price:100,returns:{5:1}},{symbol:"XLK",sourceUrl:"https://example.com/price",session,status:"INDICATIVE",price:100,returns:{5:2}}]};
 const a=evaluate(data,'xlWindow=1;sectorComparison().split(\'<div class="xl-heatmap">\')[1].split(\'<details class="xl-details">\')[0]');
 const b=evaluate(data,'xlWindow=5;sectorComparison().split(\'<div class="xl-heatmap">\')[1].split(\'<details class="xl-details">\')[0]');
 assert.ok(a);assert.equal(a,b);assert.match(a,/2\.00%/);
});


test("sentiment presentation distinguishes no edge, disagreement, agreement and missing data",()=>{
 const view=(price:number|null,rel:string,state:string)=>evaluate(fixture,`xlSentimentView(${JSON.stringify({price,rel,state})})`);
 assert.equal(view(2,"IN_LINE","NO DIRECTIONAL TEST").reading.label,"No sentiment edge");
 assert.equal(view(0,"HOTTER","NO DIRECTIONAL TEST").reading.label,"Price flat vs SPY");
 assert.equal(view(2,"HOTTER","ALIGNED").reading.label,"Both stronger");
 assert.equal(view(-2,"COOLER","ALIGNED").reading.label,"Both weaker");
 assert.equal(view(-2,"HOTTER","DIVERGENCE WATCH").reading.label,"Sentiment stronger");
 assert.equal(view(2,"COOLER","DIVERGENCE WATCH").reading.label,"Price stronger");
 assert.equal(view(2,"UNKNOWN","UNAVAILABLE").reading.label,"Sentiment missing");
 assert.equal(view(null,"HOTTER","PRICE UNAVAILABLE").reading.label,"Price missing");
 assert.equal(view(2,"HOTTER","OLDER / UNMATCHED").reading.label,"Dates differ");
});


test("collection mood responds to matched tape, participation, leadership and credit without a sentiment packet",()=>{
 const returns={SPY:2,RSP:3,IWM:4,QQQ:2,SMH:5,XLY:3,XLP:1,HYG:1,LQD:0};
 const make=(v:Record<string,number>)=>({...fixture,bulkMarket:{session,source,rows:Object.entries(v).map(([s,r])=>row(s,r))}});
 const good=make(returns),bad=make(Object.fromEntries(Object.entries(returns).map(([s,v])=>[s,-v])));
 assert.equal(evaluate(good,"paretoMarketMood(snapshot).label"),"Risk-on leaning");
 assert.equal(evaluate(bad,"paretoMarketMood(snapshot).label"),"Risk-off leaning");
 assert.equal(evaluate(good,"paretoMarketMood(snapshot).coverage"),4);
 const missing={...good,bulkMarket:{...good.bulkMarket,rows:good.bulkMarket.rows.filter(r=>r.symbol!=="HYG")}};
 assert.equal(evaluate(missing,"paretoMarketMood(snapshot).label"),"Insufficient coverage");
 const stale={...good,bulkMarket:{...good.bulkMarket,rows:good.bulkMarket.rows.map(r=>r.symbol==="LQD"?{...r,session:"2026-12-03"}:r)}};
 assert.equal(evaluate(stale,"paretoMarketMood(snapshot).groups[3].state"),"Unavailable");
 const mismatched={...good,bulkMarket:{...good.bulkMarket,rows:good.bulkMarket.rows.map(r=>r.symbol==="RSP"?{...r,source:"other"}:r)}};
 assert.equal(evaluate(mismatched,"paretoMarketMood(snapshot).label"),"Insufficient coverage");
 assert.equal(evaluate({...good,publicResearch:true},"paretoMarketMood(snapshot).label"),"Unavailable");
 const mixed=make({...returns,IWM:0,SMH:0});
 assert.equal(evaluate(mixed,"paretoMarketMood(snapshot).label"),"Mixed / transitional");
});

test("mood panel separates weak conditions from dated transition evidence",()=>{
 const returns={SPY:-2,RSP:-3,IWM:-4,QQQ:-2,SMH:-5,XLY:-3,XLP:-1,HYG:-1,LQD:0};
 const base={...fixture,marketAccess:"CONNECTED",privateMarket:{revision:1},bulkMarket:{session,source,rows:Object.entries(returns).map(([s,r])=>row(s,r))}};
 const render=(data:unknown)=>evaluate(data,"paretoMarketMoodPanel(snapshot,true)");
 assert.match(render(base),/Weak risk appetite/);assert.match(render(base),/Not verified for this session/);
 const receipt=(date:string,state:string,transition:string)=>({...base,quantRetrospective:{session,rows:[{id:"QUANT-RETRO-MARKET-MOOD-TRANSITIONS-v1",status:"MEASURED_UNQUALIFIED",measurement:{current:{date,state,transition}}}]}});
 assert.match(render(receipt(session,"OFF","MIXED_TO_OFF")),/Weakness broadening/);
 assert.doesNotMatch(render(receipt("2026-12-03","OFF","MIXED_TO_OFF")),/Weakness broadening/);
 assert.doesNotMatch(render(receipt(session,"ON","MIXED_TO_ON")),/Risk appetite strengthening/);
 assert.match(render({...receipt(session,"OFF","MIXED_TO_OFF"),marketAccess:"SIGNED_OUT"}),/Not verified for this session/);
});

test("current mood transition uses seven matched bulk closes independently from stale native history",()=>{
 const ds=["2026-12-04","2026-12-03","2026-12-02","2026-12-01","2026-11-30","2026-11-28","2026-11-27"];
 // Fixture calendar uses the collector's exact ordered session identity.
 ds.splice(5,2,"2026-11-27","2026-11-25");
 const returns={SPY:-2,RSP:-3,IWM:-4,QQQ:-2,SMH:-5,XLY:-3,XLP:-1,HYG:-1,LQD:0};
 const rows=Object.entries(returns).map(([s,r])=>({...row(s,r),close:100,bridgeCloses:ds.map((date,i)=>({date,close:i<2?100:100/(1+r/100)})).reverse()}));
 const data={...fixture,marketAccess:"CONNECTED",privateMarket:{revision:1},bulkMarket:{session,source,rows,bridgeSessions:ds}};
 assert.equal(evaluate(data,"currentBulkMoodTransition(snapshot).state"),"OFF");
 assert.equal(evaluate(data,"currentBulkMoodTransition(snapshot).previous"),"OFF");
 assert.equal(evaluate(data,"currentBulkMoodTransition(snapshot).transition"),null);
 assert.match(evaluate(data,"paretoMarketMoodPanel(snapshot,true)"),/No regime change on the latest completed session/);
 const gap={...data,bulkMarket:{...data.bulkMarket,rows:rows.map(r=>r.symbol==="HYG"?{...r,bridgeCloses:r.bridgeCloses.filter(x=>x.date!==ds[6])}:r)}};
 assert.equal(evaluate(gap,"currentBulkMoodTransition(snapshot)"),null);
 assert.match(evaluate(gap,"paretoMarketMoodPanel(snapshot,true)"),/Not verified for this session/);
 const wrong={...data,bulkMarket:{...data.bulkMarket,rows:rows.map(r=>r.symbol==="LQD"?{...r,source:"other"}:r)}};
 assert.equal(evaluate(wrong,"currentBulkMoodTransition(snapshot)"),null);
 assert.equal(evaluate({...data,publicResearch:true,privateMarket:null},"currentBulkMoodTransition(snapshot)"),null);
});
