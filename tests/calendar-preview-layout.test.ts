import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {runInNewContext} from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const helpers=app.slice(app.indexOf("const btn="),app.indexOf("const ticker="));
const preview=app.slice(app.indexOf("function calendarPreview(){"),app.indexOf("function preEventResearchPanel(){"));
const overview=app.slice(app.indexOf("function v05Overview(){"),app.indexOf("function changesPage(){"));
const ctx={overviewMarketStrip:()=>"<section>Core closes</section>",overviewEvidenceGroup:(title:string,body:string)=>"<details><summary>"+title+"</summary>"+body+"</details>",esc:(v:unknown)=>String(v??""),snapshot:{technicalChanges:{items:[1]},radar:{leads:[1]},calendar:{events:[]}},selectedCalendar:()=>({provider:"Fixture",status:"READABLE",events:[{importance:"HIGH",scheduledAt:"2026-12-08T00:00:00Z"}]}),calendarState:()=>"UPCOMING",calendarRows:()=>"<table><tr><td>Upcoming release</td></tr></table>",deskBrief:()=>"",preEventResearchPanel:()=>"",paretoMarketMoodPanel:()=>"",systemLiquidityPanel:()=>"",marketBreadthPanel:()=>"",compassDecisionMatrix:()=>"<section>Compass</section>",marketMoversCard:()=>"<section>Market Movers</section>",sentiSensePanel:()=>"<section>Sentiment</section>",sectorComparison:()=>"",researchReviewPanel:()=>"",pageLink:()=>"",technicalDesk:()=>"<section>Technicals</section>",divergencePreview:()=>"<section>Divergences</section>",macroStrip:()=>"<section>Macro</section>"};
test("calendar action stays inside its card; catalysts precede collapsed supporting evidence",()=>{
 const html=runInNewContext(helpers+preview+overview+"v05Overview()",ctx);
 assert.match(html,/<section class="card"><div class="card-head"><h2>Next catalysts<\/h2><button class="button" data-page="calendar">Full calendar<\/button><\/div><table>/);
 assert.equal((html.match(/data-page="calendar"/g)||[]).length,1);
 assert.ok(html.indexOf("Next catalysts")<html.indexOf("Technical changes and relative strength"));
 assert.match(html,/<section>Compass<\/section><section>Market Movers<\/section>/);
 assert.ok(html.indexOf("Core closes")<html.indexOf("Decision desk"));
 assert.match(html,/<details><summary>Technical changes and relative strength<\/summary><div class="grid2">/);
 assert.match(html,/<details><summary>Supporting research<\/summary>/);
});
test("one available technical panel does not create a half-width grid",()=>{
 const html=runInNewContext(helpers+preview+overview+"v05Overview()",{...ctx,snapshot:{...ctx.snapshot,radar:{leads:[]}}});
 assert.ok(!html.includes('class="grid2"'));assert.ok(html.includes("Next catalysts"));
});
test("decision overview price strip renders matched returns and distinguishes access from missing data",()=>{
 const code=app.slice(app.indexOf("function overviewMarketStrip("),app.indexOf("function v05Overview("));
 const render=(s:unknown,rows:unknown[])=>runInNewContext(code+"overviewMarketStrip(input)",{input:s,marketTapeModel:()=>({session:"2026-12-10",rows}),fmt:(v:number)=>Number.isFinite(v)?String(v):"—",pct:(v:number)=>Number.isFinite(v)?v+"%":"—",tone:()=>"",btn:(t:string)=>t,card:(t:string,b:string,f:string)=>t+b+f,table:(h:string[],r:string[][])=>h.join(" ")+r.flat().join(" "),empty:String,pageLink:()=>""});
 const html=render({},[{symbol:"DIA",close:420,returns:{1:-3,3:-4,5:-5}}]);
 assert.match(html,/DIA\s+420/);assert.match(html,/-3%/);assert.match(html,/not live index quotes/);
 assert.match(render({publicResearch:true},[]),/requires authorized access/);
 assert.match(render({},[]),/No matched completed-session price tape/);
});
test("calendar basis distinguishes archived first-release observations from date vintage",()=>{
 const code=app.slice(app.indexOf("function calendarBasis("),app.indexOf("function calendarObserved("));
 const read=runInNewContext(code+"calendarBasis");
 assert.equal(read({basis:"DATED_BLS_RELEASE_ARCHIVE"},"Latest vintage"),"Official archived release");
 assert.equal(read({basis:"OFFICIAL_DECISION_OBSERVED_BY"},"Latest vintage"),"Official decision · observed by");
 assert.equal(read({basis:"DATE_VINTAGE"},"Latest vintage"),"Release-day vintage");
});

test("SentiSense uses provider observation dates and rejects invalid packets",()=>{
 const parser=app.slice(app.indexOf('const sentiPrefix='),app.indexOf('function sentiSensePanel('));
 const read=runInNewContext(parser+"\nreadSentiSense");
 const now=Date.parse("2026-12-09T06:00:00Z");
 const packet={version:1,rows:[{kind:"MARKET",label:"US equities",asOf:"2026-12-04",stance:"BEARISH",note:"Illustrative test observation"}]};
 const report={lane:"INVESTIGATION",report_day:"2026-12-09",marker:"test",status:"COMPLETE",body:"PARETO_SENTISENSE_V1 "+JSON.stringify(packet)};
 assert.equal(read([report],"2026-12-08",now).rows[0].freshness,"OLDER OBSERVATION");
 assert.equal(read([report],"2026-12-04",now).rows[0].freshness,"MATCHED SESSION");
 assert.equal(read([{...report,body:report.body+"\n"+report.body}],"2026-12-08",now).state,"INVALID");
 assert.equal(read([],"2026-12-08",now).state,"UNAVAILABLE");
 const empty={...report,marker:"z-empty",body:"PARETO_SENTISENSE_V1 "+JSON.stringify({version:1,rows:[]})};
 const retained=read([empty,report],"2026-12-08",now);assert.equal(retained.rows.length,1);assert.equal(retained.state,"RETAINED");assert.equal(retained.emptyMarker,"z-empty");assert.equal(read([empty],"2026-12-08",now).state,"EMPTY");
});

test("Adanos supplements the existing sentiment card only for authenticated owner view",()=>{
 const code=app.slice(app.indexOf("const sentiPrefix="),app.indexOf("function sentiSenseHealth("));
 const snapshot={expectedSession:"2026-12-08",researchVault:{reports:[]},marketAccess:"CONNECTED",privateMarket:{revision:1},adanosSentiment:{rows:[{symbol:"TEST",source:"x",from:"2026-12-02",to:"2026-12-08",buzz:51,trend:"rising",mentions:100,bullishPct:32,bearishPct:20,expiresAt:Date.now()+60000}]}};
 const render=(snapshot:unknown)=>runInNewContext(code+"\nsentiSensePanel()",{snapshot,esc:String,card:(title:string,body:string)=>title+body,empty:String,btn:()=>""});
 assert.match(render(snapshot),/Adanos · cross-platform context/);
 assert.match(render(snapshot),/12\.0 pp/);
 assert.doesNotMatch(render({...snapshot,marketAccess:"SIGNED_OUT",privateMarket:null}),/Adanos|TEST/);
 assert.doesNotMatch(render({...snapshot,marketAccess:"READ_FAILED"}),/Adanos|TEST/);
 assert.doesNotMatch(render({...snapshot,adanosSentiment:{rows:[{...snapshot.adanosSentiment.rows[0],expiresAt:0}]}}),/TEST/);
});


test("Sector sentiment survives unrelated briefing churn and ticker-only packets",()=>{
 const parser=app.slice(app.indexOf("const sentiPrefix="),app.indexOf("function sentiSensePanel("));
 const now=Date.parse("2026-12-10T06:00:00Z");
 const sector={kind:"SECTOR",label:"XLK",asOf:"2026-12-09",stance:"UNKNOWN",relativeTone:"IN_LINE",windowDays:7,note:"Fixture sector evidence"};
 const ticker={kind:"TICKER",label:"NVDA",asOf:"2026-12-09",stance:"BEARISH",note:"Fixture ticker evidence"};
 const report=(marker:string,rows:unknown[],loggedAt:string)=>({lane:"INVESTIGATION",report_day:"2026-12-10",marker,status:"PARTIAL",loggedAt,body:"PARETO_SENTISENSE_V1 "+JSON.stringify({version:1,rows})});
 const older=report("sector",[sector],"2026-12-10T04:00:00Z"),newer=report("ticker",[ticker],"2026-12-10T05:00:00Z");
 const vault={reports:[newer,...Array.from({length:4},(_,i)=>({...newer,marker:"unrelated"+i,body:"No sentiment packet"}))],sentimentReports:[older,newer]};
 const {all,selected,general}=runInNewContext(parser+"\nconst all=sentiSenseReports(vault);({all,selected:readSentiSense(all,'2026-12-09',now,'SECTOR'),general:readSentiSense(all,'2026-12-09',now)})",{vault,now});
 assert.equal(all.length,6);assert.equal(selected.marker,"sector");assert.equal(selected.rows[0].freshness,"MATCHED SESSION");assert.equal(general.marker,"ticker");
});

test("Market Movers ranks only aligned completed ETF closes, with a five-session week",()=>{
 const source=app.slice(app.indexOf("let marketWindow=3"),app.indexOf("function marketBreadthModel("))+
  app.slice(app.indexOf("const moverGroups="),app.indexOf("function marketMoversCard("));
 const model=runInNewContext(source+"\nmarketMoversModel");
 const sessions=["2026-12-24","2026-12-23","2026-12-22","2026-12-21","2026-12-18","2026-12-17"];
 const row=(symbol:string,close:number)=>({symbol,session:sessions[0],source:"grouped",status:"COMPLETED_CLOSE",close,bridgeCloses:sessions.map((date,i)=>({date,close:i?100:close}))});
 const bulkMarket={sessions,session:sessions[0],source:"grouped",sourceUrl:"https://massive.com/docs/rest/stocks/aggregates/daily-market-summary",rows:[row("GLD",102),row("SPY",110),row("XLE",120),row("SOXX",95),row("SMH",101),row("XBI",100),row("USO",101)]};
 const s={expectedSession:sessions[0],rows:[],bulkMarket,publicResearch:true,privateMarket:{revision:1}};
 assert.equal(model(s,"Markets",5).from,sessions[5]);
 assert.equal(model(s,"Markets",5).rows.map((x:any)=>x.s).join(","),"SPY,GLD,USO");
 assert.equal(model(s,"Themes",3).rows.map((x:any)=>x.s).join(","),"XBI,SOXX");
 assert.equal(model(s,"Themes",3).rows[0].values[3],0);
 assert.equal(model({...s,privateMarket:null},"Markets",1).rows.length,0);
 assert.equal(model({...s,expectedSession:"2026-12-28"},"Markets",1).rows.length,0);
 bulkMarket.rows[0].bridgeCloses.splice(2,1);
 assert.equal(model(s,"Markets",1).rows.length,3);
 assert.equal(model(s,"Markets",3).rows.length,2);
});

test("core close bars use independent absolute medians and cap outliers without hiding the return",()=>{
 const code=app.slice(app.indexOf("function overviewMarketStrip("),app.indexOf("function overviewEvidenceGroup("));
 const render=(extreme:number)=>runInNewContext(code+"overviewMarketStrip({})",{
  marketTapeModel:()=>({session:"2026-12-24",rows:["SPY","QQQ","DIA","IWM","RSP","SMH","GLD","HYG"].map((symbol,i)=>({
   symbol,close:100,returns:{1:[.25,.25,.5,.5,-.5,extreme,0,null][i],3:1,5:i===0?null:0}
  }))}),
  fmt:String,pct:(v:number)=>Number.isFinite(v)?v.toFixed(2)+"%":"—",tone:(v:number)=>v>0?"up":"down",
  btn:(t:string)=>t,card:(_t:string,b:string[][])=>b,table:(_h:string[],r:string[][])=>r,pageLink:()=>""
 });
 const rows=render(-2.5);
 assert.match(rows[0][2],/core-return up.*width="33.33%".*0.25%/);
 assert.match(rows[4][2],/core-return down.*width="66.67%".*-0.50%/);
 assert.match(rows[5][2],/width="100.00%".*-2.50%/);
 assert.match(rows[0][3],/width="66.67%"/);
 assert.doesNotMatch(rows[6][2],/<rect/);assert.match(rows[6][2],/0.00%/);
 assert.doesNotMatch(rows[7][2],/<rect/);assert.match(rows[7][2],/—/);
 assert.equal(JSON.stringify(render(-25).slice(0,5)),JSON.stringify(rows.slice(0,5)));
});
