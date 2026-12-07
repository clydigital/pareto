import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {runInNewContext} from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const helpers=app.slice(app.indexOf("const btn="),app.indexOf("const ticker="));
const preview=app.slice(app.indexOf("function calendarPreview(){"),app.indexOf("function preEventResearchPanel(){"));
const overview=app.slice(app.indexOf("function v05Overview(){"),app.indexOf("function changesPage(){"));
const ctx={esc:(v:unknown)=>String(v??""),snapshot:{technicalChanges:{items:[1]},radar:{leads:[1]},calendar:{events:[]}},selectedCalendar:()=>({provider:"Fixture",status:"READABLE",events:[{importance:"HIGH",scheduledAt:"2026-12-08T00:00:00Z"}]}),calendarState:()=>"UPCOMING",calendarRows:()=>"<table><tr><td>Upcoming release</td></tr></table>",dailyOpportunityPanel:()=>"",deskBrief:()=>"",preEventResearchPanel:()=>"",marketBreadthPanel:()=>"",v05Compass:()=>"",sectorComparison:()=>"",researchReviewPanel:()=>"",pageLink:()=>"",technicalDesk:()=>"<section>Technicals</section>",divergencePreview:()=>"<section>Divergences</section>",macroStrip:()=>"<section>Macro</section>"};
test("calendar action stays inside card header; preview is full-width sibling after technical grid",()=>{
 const html=runInNewContext(helpers+preview+overview+"v05Overview()",ctx);
 assert.match(html,/<\/section><\/div><section class="card"><div class="card-head"><h2>Next catalysts<\/h2><button class="button" data-page="calendar">Full calendar<\/button><\/div><table>/);
 assert.equal((html.match(/data-page="calendar"/g)||[]).length,1);
 assert.match(html,/source-specific estimates, not averaged\.<\/div><\/section><section>Macro/);
});
test("one available technical panel does not create a half-width grid",()=>{
 const html=runInNewContext(helpers+preview+overview+"v05Overview()",{...ctx,snapshot:{...ctx.snapshot,radar:{leads:[]}}});
 assert.ok(!html.includes('class="grid2"'));assert.ok(html.includes("Next catalysts"));
});
