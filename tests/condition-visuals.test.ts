import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const src=app.slice(app.indexOf("function signedVisualScale("),app.indexOf("function rail(r){"));
const context=vm.createContext({fmt:(n:number)=>n.toFixed(2),esc:(v:unknown)=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;"),card:(t:string,b:string)=>t+b,btn:(label:string)=>label,macroValue:(m:{value:number|null})=>m.value===null?"—":String(m.value)});
vm.runInContext(src,context);
test("zero-centred comparisons share scale and distinguish missing from zero",()=>{
 const s=vm.runInContext('signedVerticalBars([{label:"A",value:4},{label:"B",value:-2},{label:"C",value:null},{label:"D",value:0}],"%",4)',context);
 assert.match(s,/height="36" rx="2" class="sv-positive"/);
 assert.match(s,/y="60" width="18" height="18" rx="2" class="sv-negative"/);
 assert.match(s,/class="sv-missing">—/);
 assert.match(s,/height="2" rx="2" class="sv-zero"/);
 assert.match(s,/Shared axis ±4.00%/);
 assert.match(vm.runInContext('signedVerticalBars([{label:"1D",value:null}]," bp",1)',context),/No verified changes/);
});
test("macro lagged changes and incompatible units are not charted",()=>{
 const s=vm.runInContext('macroVisualGroups([{id:"US02Y",label:"US 2Y",value:4,status:"LATEST_AVAILABLE",changeUnit:"bps",change1:2,change3:-5,change5:null,date:"2026-12-04",source:"Treasury"},{id:"US10Y",label:"US 10Y",value:5,status:"STALE_OR_LAGGED",changeUnit:"bps",change1:99,date:"2026-12-01",source:"Treasury"},{id:"US30Y",label:"US 30Y",value:6,status:"LATEST_AVAILABLE",changeUnit:"USD bn",change1:77,date:"2026-12-04",source:"Treasury"}])',context);
 assert.match(s,/Shared axis ±5.00 bp/);assert.doesNotMatch(s,/99.00|77.00/);assert.match(s,/STALE OR LAGGED/);
});
test("divergence comparison preserves original gap, date, basis and missing status",()=>{
 const s=vm.runInContext('divergenceVisualCards([{c:{title:"Chips",leftLabel:"SMH",rightLabel:"QQQ",family:"AI",nextTest:"Check leadership",windowBasis:"BULK_COMPLETED_CLOSE"},w:{left:3,right:1,gap:2,asOf:"2026-12-04",window:"5D"}},{c:{title:"Invalid"},w:{left:null,right:0,gap:null}}])',context);
 assert.match(s,/\+2.00 pp/);assert.match(s,/SMH/);assert.match(s,/QQQ/);assert.match(s,/Grouped closes/);assert.match(s,/2026-12-04/);assert.doesNotMatch(s,/Invalid/);
});
test("existing full comparison table remains accessible and render script parses",()=>{
 assert.doesNotThrow(()=>new vm.Script(app));assert.match(app,/Full current comparison table/);assert.match(app,/macroVisualGroups\(m\)/);
});

test("Market Conditions separates the five views and retains explicit missingness",()=>{
 const begin=app.indexOf("const macroTabs="),end=app.indexOf("\nlet calendarView=",begin);
 assert.ok(begin>=0&&end>begin);
 const ctx=vm.createContext({
  snapshot:{macro:{metrics:[{id:"A",label:"A",value:4,status:"LATEST_AVAILABLE",changeUnit:"bps",change1:1,date:"2026-12-04"},{id:"B",label:"B",value:5,status:"STALE_OR_LAGGED",changeUnit:"bps",change1:99},{id:"C",label:"C",value:null,status:"UNAVAILABLE"}],note:"Source dates"},biases:[]},
  esc:String,fmt:(v:number)=>v.toFixed(2),tone:()=>"",btn:(v:string,k:string)=>k+":"+v,card:(t:string,b:string)=>t+" "+b,table:(_h:unknown,r:unknown)=>JSON.stringify(r),empty:String,
  macroValue:(m:{value:number|null})=>String(m.value),macroVisualGroups:()=>"RATE_VISUALS",ratesTransmissionPanel:()=>"RATES_TRANSMISSION",realYieldCurveEducation:()=>"REAL_CURVE_EDUCATION",realRateRegimePanel:()=>"REAL_RATE_REGIME",creditWatchPanel:()=>"CREDIT_WATCH",financialStressPanel:()=>"FINANCIAL_STRESS",systemLiquidityPanel:()=>"SYSTEM_LIQUIDITY",macroReleaseGroups:()=>"RELEASE_GROUPS",macroReceiptPanel:()=>"RECEIPTS",regimePanel:()=>"RECOVERY",deskBrief:()=>"BRIEF",officialPanel:()=>"OFFICIAL",researchSignalPanel:()=>"PREDICTIONS",preEventResearchPanel:()=>"PRE_EVENT",thesisHistoryChanges:()=>"VERSION_CHANGES",historicalThesisPanel:()=>"UPSTREAM_HISTORY",overviewEvidenceGroup:(t:string,b:string)=>t+" "+b,paretoMarketMood:()=>({coverage:0,label:"Unavailable"}),currentBulkMoodTransition:()=>null,paretoMarketMoodPanel:()=>"MARKET_MOOD",marketBreadthPanel:()=>"BREADTH",sectorComparison:()=>"SECTORS",pageLink:(t:string)=>t,earningsQualityPanel:()=>"EARNINGS",capitalHurdlePanel:()=>"CAPITAL",sentiSensePanel:()=>"SENTIMENT"
 });
 const page=app.slice(app.indexOf("function regimeDimensions(s,",begin),end);
 const helpers=app.slice(begin,app.indexOf("/* Credit watch",begin)>=0?app.indexOf("/* Credit watch",begin):app.indexOf("function creditWatchModel(",begin));
 vm.runInContext(helpers+page,ctx);
 const conditions=vm.runInContext("macroPage()",ctx);
 assert.match(conditions,/1 latest for source cadence/);assert.match(conditions,/1 stale or lagged/);assert.match(conditions,/1 unavailable/);assert.match(conditions,/Full current comparison table/);assert.match(conditions,/RATE_VISUALS/);assert.match(conditions,/CREDIT_WATCH/);assert.match(conditions,/Regime compass/);assert.match(conditions,/Monetary conditions/);assert.match(conditions,/Risk appetite/);assert.match(conditions,/Asset bias · 1–5 days/);assert.match(conditions,/US Dollar/);assert.match(conditions,/Crude oil/);assert.match(conditions,/FX yield differentials/);assert.match(conditions,/DE 2Y − US 2Y/);assert.match(conditions,/US 10Y − JP 10Y/);assert.match(conditions,/Awaiting evidence/);assert.match(conditions,/Official release evidence/);assert.match(conditions,/Valuation and earnings evidence/);const stress=vm.runInContext('macroView="Financial stress";macroPage()',ctx);assert.match(stress,/FINANCIAL_STRESS/);assert.match(stress,/CREDIT_WATCH/);assert.doesNotMatch(conditions,/PREDICTIONS|99.00/);
 const impact=vm.runInContext('macroView="Asset impact";macroPage()',ctx);assert.match(impact,/Asset implications/);assert.doesNotMatch(impact,/RATE_VISUALS/);
 const expectations=vm.runInContext('macroView="Expectations";macroPage()',ctx);assert.match(expectations,/PREDICTIONS/);assert.match(expectations,/PRE_EVENT/);assert.doesNotMatch(expectations,/RATE_VISUALS/);
 const timeline=vm.runInContext('macroView="Regime timeline";macroPage()',ctx);assert.match(timeline,/UPSTREAM_HISTORY/);assert.match(timeline,/VERSION_CHANGES/);assert.doesNotMatch(timeline,/PREDICTIONS/);
 assert.match(app,/d\.macroview&&macroTabs\.includes\(d\.macroview\)/);
 assert.equal(vm.runInContext('macroChange({status:"LATEST_AVAILABLE",changeUnit:"USD bn"},2)',ctx).includes("2.00 USD bn"),true);
});

test("rates transmission keeps real yield independent, validates decomposition and classifies curve",()=>{
 const r=vm.runInContext(`(()=>{
 const mk=(id,value,change5,date="2026-12-04")=>({id,value,change5,date,status:"LATEST_AVAILABLE",changeUnit:"bps"});
 const sample=[mk("US10Y",4.65,15),mk("US10Y_REAL",2.05,-15),mk("US10Y_BREAKEVEN",2.6,30),mk("US02Y",4,-15)];
 const noBE=sample.filter(x=>x.id!=="US10Y_BREAKEVEN");
 return {full:ratesTransmissionModel(sample),partial:ratesTransmissionModel(noBE),proxy:ratesTransmissionModel([...noBE,mk("US10Y_BREAKEVEN_PROXY",2.6,30)]),stale:ratesTransmissionModel(sample.map(x=>x.id==="US10Y_REAL"?{...x,status:"STALE_OR_LAGGED"}:x)),conflict:ratesTransmissionModel(sample.map(x=>x.id==="US10Y_BREAKEVEN"?{...x,change5:5}:x)),bull:ratesTransmissionModel([mk("US10Y",4.5,-5),mk("US02Y",4,-15)]),mismatch:ratesTransmissionModel(sample.map(x=>x.id==="US02Y"?{...x,date:"2026-12-03"}:x))};
 })()`,context);
 assert.equal(r.full.ready,true);assert.equal(r.full.rateSignal,"Real-rate tailwind");assert.equal(r.full.bd,30);assert.equal(r.full.curve,"Mixed steepening");
 assert.equal(r.partial.ready,false);assert.equal(r.partial.rateSignal,"Real-rate tailwind");assert.equal(r.partial.bd,null);
 assert.equal(r.proxy.compensationBasis,"Nominal-minus-real proxy");assert.equal(r.proxy.ready,true);
 assert.equal(r.stale.rateSignal,"Unconfirmed");assert.equal(r.stale.rd,null);assert.equal(r.conflict.ready,false);assert.equal(r.conflict.bd,null);
 assert.equal(r.bull.curve,"Bull steepening");assert.equal(r.mismatch.curve,"Unconfirmed");
});

test("real-rate regime refuses to turn broad easing into durable bottom without confirmation",()=>{const r=vm.runInContext(`(()=>{const date="2026-12-04",mk=(id,change5)=>({id,date,status:"LATEST_AVAILABLE",changeUnit:"bps",change5}),metrics=["US05Y_REAL","US07Y_REAL","US10Y_REAL","US20Y_REAL","US30Y_REAL"].map(id=>mk(id,-10)),rows=[["RSP",1],["SPY",0],["SMH",-2],["QQQ",0],["XLY",-1],["XLP",0],["HYG",0],["LQD",1]].map(([symbol,v])=>({symbol,returns:{5:v}}));const s={expectedSession:date,macro:{metrics},bulkMarket:{session:date,rows}};return {full:realRateRegimeContext(s),stale:realRateRegimeContext({...s,macro:{metrics:metrics.slice(1)}}),oldTape:realRateRegimeContext({...s,bulkMarket:{session:"2026-12-03",rows}})};})()`,context);assert.equal(r.full.direction,"BROAD_REAL_RATE_EASING");assert.equal(r.full.leadership,"INCOMPLETE");assert.equal(r.full.directCredit,"UNCONFIRMED");assert.match(r.full.interpretation,/prevent a durable bottom call/);assert.equal(r.stale.direction,"UNCONFIRMED");assert.equal(r.oldTape.leadership,"UNCONFIRMED");});

test("six dimensions distinguish matched trends, level-only PMI, unavailable valuation and no forced market call",()=>{
 const start=app.indexOf("function regimeDimensions(s,"),end=app.indexOf("function regimeDimensionsPanel(",start);
 const now=Date.parse("2026-12-11T12:00:00Z"),session="2026-12-10";
 const mk=(id:string,value:number,unit:string,date:string,status:string,change5:number|null=null)=>({id,value,unit,date,status,change5,changeUnit:"bps"});
 const m=[mk("US_ISM_MFG",52,"index","2026-11-01","LATEST_RELEASE"),mk("US_ISM_SERVICES",54,"index","2026-11-01","LATEST_RELEASE"),mk("US_HY_OAS",3,"percent",session,"LATEST_AVAILABLE",10),mk("US_CCC_OAS",8,"percent",session,"LATEST_AVAILABLE",20),mk("US10Y_REAL",2,"percent",session,"LATEST_AVAILABLE",-10)];
 const release=(ref:string,releaseDate:string,h:number,c:number)=>({basis:"DATED_BLS_RELEASE_ARCHIVE",ref,releaseDate,observedAt:releaseDate+"T15:00:00Z",headlineMoM:h,coreMoM:c});
 const macro={metrics:m,liquidity:{basis:"WEDNESDAY_MIXED_BASIS_USD_BN",latest:{date:"2026-12-09"},changes:{w4:{from:"2026-11-11",net:100}}},cpiReleases:[release("2026-10-01","2026-11-12",.4,.3),release("2026-11-01","2026-12-10",.1,.2)]};
 const run=(fixture:unknown,mood={coverage:4,session,label:"Risk-off leaning"},transition:unknown={date:session,state:"ON",transition:"OFF_TO_ON"})=>vm.runInNewContext(app.slice(start,end)+"regimeDimensions(fixture,now)",{fixture,now,paretoMarketMood:()=>mood,currentBulkMoodTransition:()=>transition});
 const states=(rows:any[])=>Object.fromEntries(rows.map(r=>[r.id,r.state]));
 const fixture={expectedSession:session,macro,fundamentals:{coverage:{withMetrics:12}}};
 assert.deepEqual(states(run(fixture)),{liquidity:"IMPROVING",growth:"EXPANSION · LEVEL ONLY",inflation:"IMPROVING",financial:"MIXED / FLAT",structure:"CURRENT CONDITIONS ONLY",valuation:"INSUFFICIENT EVIDENCE"});
 const partial=run({...fixture,macro:{...macro,metrics:m.filter(x=>x.id!=="US_CCC_OAS"),cpiReleases:macro.cpiReleases.slice(1)}});
 assert.equal(states(partial).financial,"INSUFFICIENT EVIDENCE");assert.equal(states(partial).inflation,"INSUFFICIENT EVIDENCE");
 const regional=run({...fixture,macro:{...macro,metrics:[...m.filter(x=>!x.id.startsWith("US_ISM")),mk("US_PHILLY_FUTURE_ORDERS",12,"index","2026-11-01","LATEST_RELEASE"),mk("US_DALLAS_SERVICES_FUTURE_REVENUE",-5,"index","2026-11-01","LATEST_RELEASE")]}}).find((r:any)=>r.id==="growth");
 assert.equal(regional.state,"INSUFFICIENT EVIDENCE");assert.match(regional.evidence,/Philly future orders \+12.0/);assert.match(regional.evidence,/Dallas future services revenue -5.0/);assert.match(regional.evidence,/not national PMI/);
 const stale=run({...fixture,macro:{...macro,liquidity:{...macro.liquidity,latest:{date:"2026-11-25"}}}});
 assert.equal(states(stale).liquidity,"INSUFFICIENT EVIDENCE");
 const verified=run(fixture,{coverage:4,session,label:"Risk-on leaning"},{date:session,state:"ON",transition:"OFF_TO_ON"});
 assert.equal(states(verified).structure,"IMPROVING");
 const anon=run({...fixture,publicResearch:true},{coverage:0,session,label:"Unavailable"},null);
 assert.equal(states(anon).liquidity,"INSUFFICIENT EVIDENCE");assert.equal(states(anon).structure,"INSUFFICIENT EVIDENCE");
});

test("regime and compass foreground four-category summary and rate watch shares FX orientation",()=>{
 const watch=app.slice(app.indexOf("function watchDesk(){"),app.indexOf("const macroTabs="));
 assert.ok(watch.indexOf("regimeDimensionsPanel(snapshot)")<watch.indexOf("focusedYieldPanel(snapshot)"));
 assert.ok(watch.indexOf("focusedYieldPanel(snapshot)")<watch.indexOf('overviewEvidenceGroup("Economic releases'));
 const rate=app.slice(app.indexOf("function rateWatch(){"),app.indexOf("function usEconomicWatch(){"));
 assert.match(rate,/return focusedYieldPanel\(snapshot\)/);
 assert.doesNotMatch(rate,/US minus local sovereign/);
 const compass=app.slice(app.indexOf("function v05Compass(){"),app.indexOf("const macroMetric="));
 assert.match(compass,/return regimeDimensionsPanel\(snapshot\)/);
 assert.match(compass,/Legacy six-market decision matrix/);
});
