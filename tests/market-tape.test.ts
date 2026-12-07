import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {runInNewContext} from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const code=app.slice(app.indexOf("let marketWindow=3"),app.indexOf("function legacyMomentumCell"));
const session="2026-12-04",source="Massive grouped daily · unadjusted price",sourceUrl="https://massive.com/docs/rest/stocks/aggregates/daily-market-summary";
const row=(symbol:string,value:number|null)=>({symbol,session,source,status:value===null?"UNAVAILABLE":"COMPLETED_CLOSE",close:value===null?null:100,returns:{1:value,3:value,5:value}});
const fixture={expectedSession:session,publicResearch:true,privateMarket:{revision:31},rows:[{symbol:"SPY",label:"S&P 500"}],bulkMarket:{session,source,sourceUrl,rows:[row("SPY",2),row("AMZN",3),row("TLT",-1),row("UNAVAILABLE",null),{...row("STALE",9),session:"2026-12-03"},{...row("MIXED",99),source:"other"}]}};
const model=(s:any)=>runInNewContext(code+"marketTapeModel(fixture)",{fixture:s});
test("expanded universe is included with current matched source only",()=>{
 const m=model(fixture);assert.equal(m.total,6);assert.equal(m.current,3);assert.equal(m.rows.find((r:any)=>r.symbol==="AMZN").returns[3],3);assert.equal(m.rows.find((r:any)=>r.symbol==="STALE").returns[3],null);assert.equal(m.rows.find((r:any)=>r.symbol==="MIXED").close,null);assert.equal(m.rows.find((r:any)=>r.symbol==="TLT").group,"Bonds");
 assert.equal(model({...fixture,privateMarket:null}).rows.length,0);
 assert.equal(model({...fixture,expectedSession:"2026-12-07"}).rows.length,0);
});
test("duplicate symbols cannot create a false rank or coverage count",()=>{const m=model({...fixture,bulkMarket:{...fixture.bulkMarket,rows:[...fixture.bulkMarket.rows,row("AMZN",50)]}});assert.equal(m.rows.some((r:any)=>r.symbol==="AMZN"),false);});

test("full 113-symbol performance table is rendered and count is not the 39-row core",()=>{
 const full={...fixture,rows:Array.from({length:39},(_,i)=>({symbol:"C"+i})),bulkMarket:{...fixture.bulkMarket,rows:Array.from({length:113},(_,i)=>row("T"+i,i-56))}};
 const helpers=app.slice(app.indexOf("function marketAccessLine("),app.indexOf("function render("));
 const ctx={snapshot:full,group:"All",search:"",esc:(x:unknown)=>String(x??""),fmt:String,pct:(x:number)=>Number.isFinite(x)?x+"%":"—",tone:()=>"",btn:(l:string,a:string,v:string)=>'<button data-'+a+'="'+v+'">'+l+'</button>',card:(t:string,b:string)=>'<section>'+t+b+'</section>',filterBar:()=>"",table:(heads:string[],rows:string[][])=>'<table>'+rows.map(r=>'<tr>'+r.join("")+'</tr>').join("")+'</table>'};
 const html=runInNewContext(code+helpers+"marketAccessLine(snapshot,'markets')+marketPerformancePanel(marketTapeModel(snapshot))",ctx);
 assert.match(html,/Full grouped market tape · 113 \/ 113 closes/);
 assert.match(html,/All tracked instruments · 113 \/ 113/);
 for(let i=0;i<113;i++)assert.ok(html.includes('data-instrument="T'+i+'"'));
 assert.ok(html.includes('<svg class="market-return-bar"'));assert.ok(!html.includes('style="width:'));
});

test("home breadth uses qualified returns, exposes missing coverage and preserves horizon-specific counts",()=>{
 const model=(s:any)=>runInNewContext(code+"marketBreadthModel(fixture)",{fixture:s});
 const input={...fixture,rows:[{symbol:"SPY",label:"S&P 500",status:"INDICATIVE",session,price:100,scan:{asOf:session,recentSessionQuality:{status:"VERIFIED",expectedSession:session},observations:[{frame:"D",period:50,asOf:session,anchorDay:session,warmup:"READY",ema:95},{frame:"D",period:200,asOf:session,anchorDay:session,warmup:"SHORT_HISTORY",ema:90}]}}],bulkMarket:{...fixture.bulkMarket,rows:[row("SPY",2),{...row("RSP",3),returns:{1:3,3:-2,5:null}},row("TLT",-1),row("FLAT",0),row("UNAVAILABLE",null),{...row("STALE",9),session:"2026-12-03"},{...row("MIXED",99),source:"other"}]}};
 const m=model(input);
 assert.equal(m.total,7);assert.equal(m.windows[0].up,2);assert.equal(m.windows[0].down,1);assert.equal(m.windows[0].flat,1);assert.equal(m.windows[0].valid,4);
 assert.equal(m.windows[1].up,1);assert.equal(m.windows[1].down,2);assert.equal(m.windows[2].valid,3);
 assert.equal(m.relative[0].values[0],1);assert.equal(m.relative[0].values[1],-4);assert.equal(m.relative[0].values[2],null);
 assert.equal(m.moving[0].above,1);assert.equal(m.moving[0].valid,1);assert.equal(m.moving[1].valid,0);
 assert.equal(model({...input,privateMarket:null}).total,0);assert.equal(model({...input,expectedSession:"2026-12-07"}).total,0);
 const ctx={fixture:input,esc:(x:unknown)=>String(x??""),btn:()=>"",card:(t:string,b:string,f:string)=>t+b+f,empty:(x:string)=>x,tone:()=>"",table:(h:string[],r:string[][])=>r.flat().join("")};
 const html=runInNewContext(code+"marketBreadthPanel(fixture)",ctx);
 assert.match(html,/Market breadth watch/);assert.match(html,/50D EMA · 100.0% above/);assert.match(html,/200D EMA · — above/);assert.match(html,/4\/7 covered/);assert.match(html,/fill="#39835d"/);assert.match(html,/fill="#b85850"/);assert.match(html,/not exchange-wide/);
 assert.match(app,/function v05Overview\(\)[\s\S]*?marketBreadthPanel\(snapshot\)/);
});
