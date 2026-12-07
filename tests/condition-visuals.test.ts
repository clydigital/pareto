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
