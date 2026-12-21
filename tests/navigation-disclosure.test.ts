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

test("reader navigation separates regime, rates, compass and delivery while preserving old hashes",()=>{
 const ctx:any=runInNewContext(app.slice(0,app.indexOf("let page="))+";({pages,navigationMarkup,canonicalPage,primaryPage})",{emaLayout:"Cards"});
 const nav=ctx.navigationMarkup("overview");
 for(const [route,label] of [["economic-watch","Regime Watch"],["technicards-watch","TechniCards Watch"],["market-compass","Market Compass"],["xl-etfs","XL ETFs"],["research-delivery","Research Delivery"]])assert.ok(nav.includes(`data-page="${route}">${label}`),route);
 assert.equal(ctx.canonicalPage("regime-watch"),"economic-watch");
 assert.equal(ctx.canonicalPage("live-markets"),"markets");
 assert.equal(ctx.canonicalPage("ideas-today"),"hotpicks");
 assert.equal(ctx.primaryPage("thesis-monitor"),"market-compass");
 assert.equal(ctx.primaryPage("research-delivery"),"administration");
 assert.equal(new Set(ctx.pages.map((p:any)=>p.id)).size,ctx.pages.length);
 assert.match(app,/canonicalPage\(initial\)/);
 assert.match(app,/"market-compass":v05Compass,"research-delivery":deliveryPage/);
});
