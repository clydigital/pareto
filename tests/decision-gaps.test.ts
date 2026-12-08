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
