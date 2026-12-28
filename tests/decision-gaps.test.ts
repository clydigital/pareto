import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const ctx=vm.createContext({});
vm.runInContext(app.slice(app.indexOf("function decisionGapRows("),app.indexOf("/* End freshness triage v1 */")),ctx);
const gaps=(s:unknown)=>JSON.parse(JSON.stringify(ctx.decisionGapRows(s,Date.parse("2026-12-09T03:00:00+08:00"))));
test("access is not missing exchange history and current session is not stale",()=>{
 const r=gaps({publicResearch:true,expectedSession:"2026-12-07",collectionSummary:{session:"2026-12-07",prices:39,priceTotal:39}});
 assert.ok(r.some((x:any)=>x.area==="Exchange technicals"&&x.cause==="ACCESS"));
 assert.ok(!r.some((x:any)=>x.area==="Market collection"&&x.cause==="FRESHNESS"));
});
test("expiry, missing qualification and retained publication are distinct",()=>{
 const r=gaps({expectedSession:"2026-12-07",collectionSummary:{session:"2026-12-04"},biases:[{label:"SPX",horizons:[{label:"Daily",status:"CURRENT",assessment:{reviewBy:"2026-12-08T00:00:00Z"}}]}],researchVault:{reports:[]},delivery:{"report:MACRO":{state:"RETAINED"}},hotpicksV2:{watches:{state:"COMPLETE",validUntil:"2026-12-10",rows:[{displayState:"RESEARCH_WATCH",reviewBy:"2026-12-10"}]}},quantReadiness:{session:"2026-12-07",checkedAt:"2026-12-08T00:00:00Z",rows:[],signalPresence:"UNKNOWN"}});
 for(const [area,cause] of [["Market collection","FRESHNESS"],["Market Compass","QUALIFICATION"],["MacroPulse","PUBLICATION"],["Hotpicks","QUALIFICATION"],["Quant signal qualification","QUALIFICATION"]])assert.ok(r.some((x:any)=>x.area===area&&x.cause===cause),area);
});
test("freshness panel is wired into overview and health",()=>{assert.match(app,/decisionGapPanel\(snapshot,true\)/);assert.match(app,/decisionGapPanel\(snapshot\)/);});

test("overnight report age, sign-in and no setups do not create urgent repair work",()=>{
 const r=gaps({publicResearch:true,expectedSession:"2026-12-07",researchVault:{reports:[{lane:"MACRO",status:"PARTIAL",report_day:"2026-12-08",loggedAt:"2026-12-08T12:15:45Z"},{lane:"INVESTIGATION",status:"COMPLETE",report_day:"2026-12-08"}]},hotpicksV2:{watches:{state:"PARTIAL",validUntil:"2026-12-10",rows:[{displayState:"RESEARCH_WATCH",reviewBy:"2026-12-10"}]}}});
 assert.ok(!r.some((x:any)=>["MacroPulse","Pareto investigation"].includes(x.area)&&x.cause==="FRESHNESS"));
 assert.ok(r.some((x:any)=>x.area==="Exchange technicals"&&x.priority==="P1"));
 assert.ok(r.some((x:any)=>x.area==="Hotpicks"&&x.priority==="P2"));
});
test("critical macro gaps and pending creators are targeted without a blanket repair mandate",()=>{
 const r=gaps({expectedSession:"2026-12-07",macro:{metrics:[{id:"US_HY_OAS",value:null,status:"UNAVAILABLE"},{id:"US10Y_REAL",value:2,status:"CURRENT"}]},intelligence:{records:[{kind:"CREATOR",publishedAt:"2026-12-08T10:00:00Z",transcriptStatus:"UNAVAILABLE"}]}});
 assert.ok(r.some((x:any)=>x.area==="Recovery confirmation"&&x.priority==="P1"&&x.evidence.includes("US_HY_OAS")));
 assert.ok(r.some((x:any)=>x.area==="Recovery confirmation"&&x.cause==="QUALIFICATION"));
 assert.ok(r.some((x:any)=>x.area==="Official rates freshness"&&x.cause==="ACQUISITION"));
 assert.ok(r.some((x:any)=>x.area==="Macro metric breadth"&&x.priority==="P2"));
 assert.ok(r.some((x:any)=>x.area==="Creator transcript backlog"&&x.priority==="P2"));
});

test("health groups keep normal access, quant qualification and no-setup outcomes out of critical incidents",()=>{
 const groups=vm.runInNewContext(app.slice(app.indexOf("function decisionHealthGroups("),app.indexOf("function decisionGapPanel("))+"\ndecisionHealthGroups",{}) as Function;
 const rows=[{area:"Exchange technicals",priority:"P1",cause:"ACCESS"},{area:"Quant Lab",priority:"P0",cause:"CALCULATION"},{area:"Hotpicks",priority:"P2",cause:"QUALIFICATION"},{area:"Market collection",priority:"P0",cause:"FRESHNESS"},{area:"Collector scheduling",priority:"P1",cause:"ACQUISITION"}];
 const g=groups(rows);
 for(const k of ["core","review","qualification","access","background"])assert.equal(g[k].length,1,k);
});
test("native recovery and delayed scheduler are independently detected only in authorized evidence",()=>{
 const expectedSession="2026-12-07",u={session:expectedSession,rows:[{symbol:"SPY",session:expectedSession,historySession:expectedSession,basis:"NATIVE_HISTORY"},{symbol:"QQQ",session:expectedSession,historySession:expectedSession,basis:"PROVISIONAL_CLOSE_BRIDGE"}]};
 const s={expectedSession,universeDaily:u,collectionWatchdog:{status:"MISSED_OR_DELAYED",expectedSlot:"2026-12-07T01:35:00Z"}};
 const r=gaps(s),core=r.find((x:any)=>x.area==="Core EMA histories");
 assert.ok(core.evidence.includes("9/10"));assert.ok(core.evidence.includes("QQQ"));assert.ok(r.some((x:any)=>x.area==="Collector scheduling"));
 const anon=gaps({...s,publicResearch:true});
 assert.ok(!anon.some((x:any)=>["Core EMA histories","Collector scheduling"].includes(x.area)));
});
test("expired conflicting Hotpicks remains a conflict, not merely a due review",()=>{
 const r=gaps({expectedSession:"2026-12-07",hotpicksV2:{watches:{state:"CONFLICT",validUntil:"2026-12-01",rows:[]}}});
 assert.ok(r.some((x:any)=>x.area==="Hotpicks"&&x.priority==="P0"&&x.state==="CONFLICT"));
});
test("health leads with decision triage and preserves expandable diagnostics",()=>{
 const code=app.slice(app.indexOf("function health(){"),app.indexOf("const descriptions="));
 assert.ok(code.includes("return decisionGapPanel(snapshot,true)+counts"));
 for(const title of ["Scheduled execution and source receipts","Instrument and provider diagnostics","Supporting source diagnostics"])assert.ok(code.includes('overviewEvidenceGroup("'+title+'"'));
 assert.match(code,/data-health|research-delivery/);
 const delivery=app.slice(app.indexOf("function deliveryPage(){"),app.indexOf("function health(){"));
 for(const name of ["scheduledResearchDeliveryPanel", "researchDelivery", "reviewConflictPanel", "gapResolutionPanel", "creatorQuality"])assert.ok(delivery.includes(name+"("),name);
});

test("delivery gaps with two markers keep their evidence and action in separate responsive cells",()=>{
 const css=readFileSync(new URL("../web/style.css",import.meta.url),"utf8");
 const panel=vm.createContext({});
 const helpers=app.split("\n").filter(l=>/^const (esc|btn|card|empty)=/.test(l)).join("\n");
 vm.runInContext(helpers+"\n"+app.slice(app.indexOf("function decisionGapRows("),app.indexOf("function gapResolutionPanel(")),panel);
 const rows=["ME-20261228-0735","ME-20261227-1935"].map(marker=>({lane:"EVENTS",marker,label:"Material Events <test>",state:"NO_MATCHING_REPORT"}));
 const html=panel.decisionGapPanel({researchDeliveryAudit:{version:1,state:"READABLE",rows}},true);
 assert.match(html,/class="story-row decision-gap-group" open/);
 assert.match(html,/class="decision-gap-table"/);
 assert.match(html,/Material Events &lt;test&gt;/);
 assert.match(html,/Observed gap<\/span>ME-20261228-0735 · NO MATCHING REPORT; ME-20261227-1935 · NO MATCHING REPORT<\/td>/);
 assert.match(html,/Next action<\/span>Existing lane .*data-page="data-health">Open<\/button>/);
 assert.match(css,/\.decision-gap-table\{table-layout:fixed;white-space:normal\}/);
 assert.match(css,/\.decision-gap-table :is\(th,td\)\{[^}]*overflow-wrap:anywhere/);
 assert.match(css,/@container \(max-width: 640px\)\{\s*\.decision-gap-table[^}]*display:block/);
});
