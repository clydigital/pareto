import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const helpers=app.slice(app.indexOf("function disclosureEntries("),app.indexOf("function renderPage("));

function details(label:string,open=false,parent:any=null,articleLabel=""){
 const node:any={open,parentElement:{closest:()=>parent},querySelector:()=>({textContent:label}),closest:(selector:string)=>selector==="article"&&articleLabel?{querySelector:()=>({textContent:articleLabel})}:null};
 return node;
}
function root(nodes:any[]){return {querySelectorAll:()=>nodes};}
test("nested disclosures survive tab redraw and explicit closure",()=>{
 const ctx:any=runInNewContext(helpers+";({readDisclosures,restoreDisclosures})");
 const outer=details("Research context",true),inner=details("Other findings · 4",true,outer),closed=details("Earlier review",false,outer);
 const state=ctx.readDisclosures(root([outer,inner,closed]));
 const nextOuter=details("Research context"),nextInner=details("Other findings · 7",false,nextOuter),nextClosed=details("Earlier review",true,nextOuter);
 ctx.restoreDisclosures(root([nextOuter,nextInner,nextClosed]),state);
 assert.equal(nextOuter.open,true);
 assert.equal(nextInner.open,true);
 assert.equal(nextClosed.open,false);
});
test("distinct cards with identical summary labels do not inherit each other's state",()=>{
 const ctx:any=runInNewContext(helpers+";({readDisclosures,restoreDisclosures})");
 const state=ctx.readDisclosures(root([details("Full instrument details",true,null,"SPY"),details("Full instrument details",false,null,"QQQ")]));
 const q=details("Full instrument details",true,null,"QQQ"),s=details("Full instrument details",false,null,"SPY");
 ctx.restoreDisclosures(root([q,s]),state);
 assert.equal(q.open,false);
 assert.equal(s.open,true);
});
test("TechniCards sidebar shortcut targets the cards layout and scroll anchor",()=>{
 assert.match(app,/data-page="ema-scanner" data-technicards="yes"/);
 assert.match(app,/if\(d\.technicards==="yes"\)\{emaLayout="Cards";/);
 assert.match(app,/id="technicards-grid"/);
 assert.match(app,/\$\("technicards-grid"\)\?\.scrollIntoView/);
});
