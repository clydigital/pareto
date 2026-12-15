import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("TechniCards use lean completed-session performance and true period opens",()=>{
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const src=app.slice(app.indexOf("function priceStructureCard("),app.indexOf("function emaVisualCards("));
 const structure={source:"native",session:"2026-12-14",close:105,returns:{1:1,3:3,5:5,21:21,63:63},weekPct:5,monthPct:10,yearOpenPct:25,levels:[{label:"Week open",value:100},{label:"Month open",value:95}]};
 const ctx={nativePriceStructure:()=>structure,groupedPriceStructure:()=>null,esc:String,fmt:(v:any)=>Number.isFinite(v)?String(v):"—",pct:(v:any)=>Number.isFinite(v)?v+"%":"—",tone:()=>"",verticalLevels:()=>""};
 const render=runInNewContext(src+";priceStructureCard",ctx);
 const html=render({});
 assert.match(html,/>1D<.*>1%<.*>3D<.*>3%<.*>5D<.*>5%</);
 assert.match(html,/Week open 100 · .*5%/);
 assert.match(html,/Month open 95 · .*10%/);
 assert.doesNotMatch(html,/21D|63D|From year open/);
 structure.levels=[];structure.weekPct=null as any;structure.monthPct=null as any;
 assert.match(render({}),/Week open — · .*—/);
});
