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

test("index breadth uses exact constituent series and never tracked-universe proxies",()=>{
 const check=(symbol:string,value:number,asOf=session)=>({id:"breadth-"+symbol,asOf,sources:[{label:"Licensed test series",url:"https://example.com/breadth"}],metrics:[{label:"Level",value,unit:"%"},{label:"1 session",value:-2,unit:"pp"},{label:"3 sessions",value:2,unit:"pp"},{label:"Latest 5",value:4,unit:"pp"},{label:"Prior 5",value:1,unit:"pp"}]});
 const input={...fixture,radar:{checks:[check("S5FI",55),check("S5TH",70,"2026-12-03"),check("NDFI",110),check("NDTH",49,"2026-12-07"),check("DIFI",30),check("DIFI",50),check("R2FI",0)]}};
 const m=runInNewContext(code+"marketBreadthModel(fixture)",{fixture:input});
 assert.equal(m.length,4);assert.equal(m[0].series[0].level,55);assert.equal(m[0].series[0].change,-2);assert.equal(m[0].series[0].change3,2);assert.equal(m[0].series[0].change5,4);assert.equal(m[0].series[1].level,70);assert.equal(m[0].series[1].current,false);assert.equal(m[1].series[0].level,null);assert.equal(m[1].series[1].level,null);assert.equal(m[2].series[0].level,null);assert.equal(m[3].series[0].level,0);
 const blank=runInNewContext(code+"marketBreadthModel(fixture)",{fixture});assert.ok(blank.every((r:any)=>r.series.every((x:any)=>x.level===null)));
 const ctx={fixture:input,esc:(x:unknown)=>String(x??""),tone:()=>"",card:(t:string,b:string,f:string)=>t+b+f,table:(h:string[],r:string[][])=>h.join(" ")+r.flat().join("")};
 const html=runInNewContext(code+"marketBreadthPanel(fixture)",ctx);
 assert.match(html,/Index breadth watch/);assert.match(html,/Above 50-day SMA/);assert.match(html,/Above 200-day SMA/);assert.match(html,/55.00%/);assert.match(html,/lagged/);assert.match(html,/2 \/ 8 current breadth series/);assert.match(html,/No verified source reading/);assert.match(html,/DITH/);assert.match(html,/1D .*−?\-2\.00 pp/);assert.match(html,/3D .*\+2\.00 pp/);assert.match(html,/5D .*\+4\.00 pp/);assert.match(html,/acceleration .*\+3\.00 pp/);assert.match(html,/Expansion accelerating/);assert.match(html,/latest session opposes five-session trend/);
 assert.match(app,/function v05Overview\(\)[\s\S]*?marketBreadthPanel\(snapshot\)/);
});
test("full screener sorts all 113 instruments by actual D-line with missing values last",()=>{
 const core=(symbol:string,d:number,asOf=session)=>({symbol,session,status:"INDICATIVE",price:100,scan:{asOf:session,recentSessionQuality:{status:"VERIFIED",expectedSession:session},observations:[{frame:"D",period:50,asOf:session,warmup:"READY",ema:95}]},momentum:[{frame:"D",status:"INDICATIVE",asOf,d}]});
 const full={...fixture,rows:[core("T0",80),core("T1",0),core("T2",50,"2026-12-03")],bulkMarket:{...fixture.bulkMarket,rows:Array.from({length:113},(_,i)=>row("T"+i,i-56))},sharedMarket:{rows:[{symbol:"T3",session,technicalClose:100,technical:{contractVersion:"pareto-close-bridge/1",asOf:session,stochRsiD:12}}]}};
 const sc=app.slice(app.indexOf("function screenerModel("),app.indexOf("function brokerSymbol("));
 const result=runInNewContext(code+sc+"({rows:screenerModel(fixture),asc:sortScreenerRows(screenerModel(fixture),'stoch','asc'),desc:sortScreenerRows(screenerModel(fixture),'stoch','desc')})",{fixture:full});
 assert.equal(result.rows.length,113);assert.equal(result.asc[0].symbol,"T1");assert.equal(result.asc[1].symbol,"T3");assert.equal(result.asc[2].symbol,"T0");assert.equal(result.desc[0].symbol,"T0");assert.equal(result.desc[1].symbol,"T3");assert.equal(result.desc[2].symbol,"T1");assert.equal(result.rows.find((r:any)=>r.symbol==="T2").d,null);assert.equal(result.rows.find((r:any)=>r.symbol==="T3").kind,"Provisional");assert.equal(result.asc.at(-1).d,null);assert.equal(result.desc.at(-1).d,null);
 const ctx={snapshot:full,group:"All",search:"",screenFilter:"All",screenSort:"stoch",screenDirection:"asc",esc:(x:unknown)=>String(x??""),fmt:String,pct:String,tone:()=>"",btn:(l:string,a:string,v:string)=>'<button data-'+a+'="'+v+'">'+l+'</button>',card:(t:string,b:string)=>t+b,filterBar:()=>"",momentumCell:(m:any)=>String(m.d),attentionPanel:()=>"",brokerOpportunityPanel:()=>""};
 const html=runInNewContext(code+sc+"screenerPage()",ctx);
 assert.match(html,/Screener · 113 \/ 113 instruments/);assert.match(html,/3 \/ 113 current daily Stoch RSI readings/);assert.match(html,/aria-sort="ascending"/);for(let i=0;i<113;i++)assert.ok(html.includes('data-instrument="T'+i+'"'));
});

test("signed-out breadth shows connection action rather than zero source coverage",()=>{
 const ctx={fixture:{...fixture,privateMarket:null,marketAccess:"SIGNED_OUT"},esc:(x:unknown)=>String(x??""),btn:(l:string,a:string,v:string)=>'<button data-'+a+'="'+v+'">'+l+'</button>',card:(t:string,b:string,f:string)=>t+b+f};
 const html=runInNewContext(code+"marketBreadthPanel(fixture)",ctx);
 assert.match(html,/Protected breadth snapshot/);assert.match(html,/data-exchangeaccess="yes"/);assert.doesNotMatch(html,/0 \/ 8 current breadth series/);
 const failed=runInNewContext(code+"marketBreadthPanel(fixture)",{...ctx,fixture:{...ctx.fixture,marketAccess:"READ_FAILED"}});
 assert.match(failed,/data-exchangeretry="yes"/);assert.doesNotMatch(failed,/No verified source reading/);
});

test("daily screener uses all current native and guarded bridge histories, not only the 45 shared symbols",()=>{
 const band={period:50,ema:95,lower:93,upper:97,warmup:"READY",band:"above_upper"};
 const input={...fixture,universeDaily:{session,rows:[{symbol:"AMZN",session,technicalClose:100,basis:"PROVISIONAL_CLOSE_BRIDGE",stochRsiD:12,bands:[band]},{symbol:"TLT",session,technicalClose:100,basis:"NATIVE_HISTORY",stochRsiD:81,bands:[band]},{symbol:"SPY",session:"2026-12-03",technicalClose:100,basis:"NATIVE_HISTORY",stochRsiD:99,bands:[band]}]}};
 const sc=app.slice(app.indexOf("function screenerModel("),app.indexOf("function brokerSymbol("));
 const rows=runInNewContext(code+sc+"screenerModel(fixture)",{fixture:input});
 assert.equal(rows.find((r:any)=>r.symbol==="AMZN").d,12);assert.equal(rows.find((r:any)=>r.symbol==="AMZN").kind,"Provisional");assert.equal(rows.find((r:any)=>r.symbol==="AMZN").reclaim,false);
 assert.equal(rows.find((r:any)=>r.symbol==="TLT").kind,"Native");assert.equal(rows.find((r:any)=>r.symbol==="SPY").d,null);
 const receipt=runInNewContext(code+"dailyCloseDesk(fixture)",{fixture:{...input,technicalChanges:{items:[{id:"x",asOf:session,frame:"1D"},{id:"y",asOf:"2026-12-03",frame:"1D"}]},radar:{checks:[{windows:[{window:"1D",left:2,right:1,gap:1,asOf:session}]}]}}});
 assert.equal(receipt.native,1);assert.equal(receipt.provisional,1);assert.equal(receipt.nativeChanges,1);assert.equal(receipt.relationships[0],1);assert.equal(receipt.current,3);
});

test("full EMA scanner labels D/W/M readiness, prior anchors and bridge evidence without promoting stale rows",()=>{
 const b={period:50,ema:95,lower:90,upper:100,band:"inside",warmup:"READY"};
 const input={...fixture,universeDaily:{session,coverage:{total:113},rows:[{symbol:"AMZN",session,basis:"PROVISIONAL_CLOSE_BRIDGE",technicalClose:100,bands:[{...b,anchorDay:session}],higherBands:[{...b,frame:"W",anchorDay:"2026-11-27"},{...b,frame:"M",anchorDay:session}]},{symbol:"TLT",session,basis:"NATIVE_HISTORY",technicalClose:100,bands:[b],higherBands:[{...b,frame:"W",anchorDay:"2026-11-27",warmup:"SHORT_WARMUP"}]},{symbol:"SPY",session:"2026-12-03",basis:"NATIVE_HISTORY",technicalClose:100,bands:[b],higherBands:[]}]}};
 const helper=app.slice(app.indexOf("function universeEmaModel("),app.indexOf("function universeDailyPanel("));
 const m=runInNewContext(code+helper+"universeEmaModel(fixture,50)",{fixture:input});
 assert.equal(m.rows.length,2);assert.equal(m.coverage.D.native,1);assert.equal(m.coverage.D.provisional,1);assert.equal(m.coverage.W.native,0);assert.equal(m.coverage.W.provisional,1);assert.equal(m.coverage.M.provisional,0);assert.equal(m.rows[0].frames.M,null);
 assert.equal(runInNewContext(code+helper+"universeEmaModel(fixture,50)",{fixture:{...input,privateMarket:null}}),null);
});

test("daily Stoch RSI shows exact new-session K/D change and refuses stale detail",()=>{
 const input={...fixture,universeDaily:{session,rows:[{symbol:"AMZN",session,technicalClose:100,basis:"PROVISIONAL_CLOSE_BRIDGE",stochRsiD:12,bands:[],dailyStochRsi:{frame:"D",status:"INDICATIVE",asOf:session,d:12,k:15,deltaD:3,zone:"OVERSOLD",cross:"BULLISH"}},{symbol:"TLT",session,technicalClose:100,basis:"NATIVE_HISTORY",stochRsiD:80,bands:[],dailyStochRsi:{frame:"D",status:"INDICATIVE",asOf:"2026-12-03",d:80,deltaD:99,cross:"BEARISH"}}]}};
 const sc=app.slice(app.indexOf("function screenerModel("),app.indexOf("function brokerSymbol("));
 const rows=runInNewContext(code+sc+"screenerModel(fixture)",{fixture:input});
 assert.equal(rows.find((r:any)=>r.symbol==="AMZN").momentum.deltaD,3);assert.equal(rows.find((r:any)=>r.symbol==="AMZN").momentum.cross,"BULLISH");assert.equal(rows.find((r:any)=>r.symbol==="TLT").momentum.deltaD,undefined);
 const daily=runInNewContext(code+"dailyCloseDesk(fixture)",{fixture:input}).dailyMomentum;assert.equal(daily.native,1);assert.equal(daily.provisional,1);assert.equal(daily.oversold,1);assert.equal(daily.overbought,1);
});

test("scanner coverage separates usable D/W values from native qualification and excludes monthly",()=>{
 const b={period:50,ema:95,lower:90,upper:100,band:"inside",warmup:"READY"};
 const input={...fixture,universeDaily:{session,coverage:{total:4},rows:[
 {symbol:"SPY",session,basis:"NATIVE_HISTORY",technicalClose:100,bands:[b],higherBands:[{...b,frame:"W",anchorDay:"2026-11-27",warmup:"SHORT_WARMUP"}]},
 {symbol:"QQQ",session,basis:"PROVISIONAL_CLOSE_BRIDGE",technicalClose:100,bands:[b],higherBands:[],extendedHigherBands:[{...b,frame:"W",anchorDay:"2026-11-27",state:"COMPLETED_PERIOD_CONTEXT",source:"EXTENDED_PROVIDER_PERIOD_CLOSE"}]},
 {symbol:"SMH",session,basis:"NATIVE_HISTORY",technicalClose:100,bands:[{...b,warmup:"SHORT_WARMUP"}],higherBands:[{...b,frame:"W",anchorDay:session}]},
 {symbol:"GLD",session,basis:"NATIVE_HISTORY",technicalClose:100,bands:[{...b,period:20}],higherBands:[{...b,frame:"M",anchorDay:"2026-11-30"}]}
 ]}};
 const helper=app.slice(app.indexOf("function universeEmaModel("),app.indexOf("function universeDailyPanel("));
 const c=runInNewContext(code+helper+"scannerDisplayCoverage(universeEmaModel(fixture,50),50)",{fixture:input});
 assert.equal(c.D.available,3);assert.equal(c.D.native,1);assert.equal(c.D.provisional,1);assert.equal(c.D.limited,1);
 assert.equal(c.W.available,2);assert.equal(c.W.native,0);assert.equal(c.W.limited,1);assert.equal(c.W.context,1);assert.equal(c.M,undefined);
 const withScanner={...input,universeDaily:{...input.universeDaily,rows:input.universeDaily.rows.map((r:any)=>r.symbol==="SPY"?{...r,bands:r.bands.map((b:any)=>({...b,sampleCount:150,scanner:{state:"STABLE",nearBoundary:false}})),higherBands:r.higherBands.map((b:any)=>({...b,sampleCount:150,scanner:{state:"STABLE",nearBoundary:true}}))}:r.symbol==="QQQ"?{...r,extendedHigherBands:r.extendedHigherBands.map((b:any)=>({...b,sampleCount:600,scanner:{state:"STABLE",nearBoundary:false}}))}:r)}};
 const sc=runInNewContext(code+helper+"scannerDisplayCoverage(universeEmaModel(fixture,50),50)",{fixture:withScanner});
 assert.equal(sc.D.scannerReady,1);assert.equal(sc.W.scannerReady,1);assert.equal(sc.W.near,1);assert.equal(sc.W.native,0);

 const d=runInNewContext(code+helper+"scannerDisplayCoverage(universeEmaModel(fixture,20),20)",{fixture:input});
 assert.equal(d.D.available,1);assert.equal(d.W.available,0);
 const panel=app.slice(app.indexOf("function universeDailyPanel("),app.indexOf("function universeDailyAttention("));
 assert.match(panel,/20D\/50D bands/);assert.doesNotMatch(panel,/1W completed|1W developing|Weekly Stoch RSI|Monthly anchor|Developing M|D\/W\/M/);
});

test("20D EMA screener preserves above, below, equality, provisional and unavailable states",()=>{
 const b=(ema:number)=>({period:20,ema,lower:ema-2,upper:ema+2,warmup:"READY",band:"inside"});
 const input={...fixture,universeDaily:{session,rows:[
 {symbol:"AMZN",session,technicalClose:100,basis:"PROVISIONAL_CLOSE_BRIDGE",bands:[b(95)]},
 {symbol:"TLT",session,technicalClose:100,basis:"NATIVE_HISTORY",bands:[b(105)]},
 {symbol:"SPY",session,technicalClose:100,basis:"NATIVE_HISTORY",bands:[b(100)]}
 ]}};
 const sc=app.slice(app.indexOf("function screenerModel("),app.indexOf("function brokerSymbol("));
 const out=runInNewContext(code+sc+"({rows:screenerModel(fixture),sorted:sortScreenerRows(screenerModel(fixture),'ema20','desc')})",{fixture:input});
 const find=(symbol:string)=>out.rows.find((r:any)=>r.symbol===symbol);
 assert.equal(find("AMZN").side20,"above");assert.equal(find("AMZN").ema20Kind,"Provisional");assert.ok(find("AMZN").ema20Gap>0);
 assert.equal(find("TLT").side20,"below");assert.equal(find("TLT").ema20Kind,"Native");assert.ok(find("TLT").ema20Gap<0);
 assert.equal(find("SPY").side20,"at");assert.equal(find("SPY").ema20Gap,0);
 assert.equal(find("UNAVAILABLE").side20,null);assert.equal(find("UNAVAILABLE").ema20Gap,null);
 assert.equal(out.sorted[0].symbol,"AMZN");
 assert.match(sc,/case "Above 20D":return r.side20==="above"/);assert.match(sc,/case "Below 20D":return r.side20==="below"/);
});
