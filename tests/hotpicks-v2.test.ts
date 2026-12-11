import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {splitAttention,readHotpicksV2} from "../web/attention-findings.js";
import {readReportIndex} from "../web/research-report-index.js";
const now=Date.parse("2026-12-07T16:00:00Z"),asOf="2026-12-07T15:00:00Z",validUntil="2026-12-08T14:00:00Z",session="2026-12-04";
const tape={root:"market:20261204",family:"MARKET_TAPE",basis:"SOURCE_CHECKED",marker:"MP-test",url:"https://example.com/market",claim:"Matched completed daily observation",observedAt:"2026-12-04T21:00:00Z",session};
const issuer={root:"issuer:20261207",family:"ISSUER",basis:"SOURCE_CHECKED",marker:"ME-test",url:"https://example.com/issuer",claim:"Issuer disclosure",observedAt:asOf};
const transcript={root:"video:test",family:"TRANSCRIPT",basis:"ATTRIBUTED",marker:"CMI-test",url:"https://www.youtube.com/watch?v=fixture",claim:"Attributed observation; chart not independently verified",observedAt:asOf};
const idea={id:"new-idea",cluster:"new-driver",instrument:"US:UNSEEN",assetClass:"STOCK",venue:"US listed equity",currency:"USD",identityUrl:"https://example.com/issuer",title:"New catalyst",readiness:"CONDITIONAL_SETUP",setup:"LONG_WATCH",direction:"BULLISH",confidence:"MEDIUM",horizon:"Next session",whyNow:"A new premise changed",confirmation:"Confirm daily band reclaim",invalidation:"Close back below band",countercase:"Demand weakens",limitation:"No live trigger",reviewBy:validUntil,chartUrl:null,evidence:[tape,issuer],components:{catalyst:1,technical:1,mechanism:0.5,relative:0.5,attention:null,tradability:1}};
const story={id:"story",format:"COTD",headline:"Why the new catalyst matters",whyNow:"New disclosure",angle:"Compare related industries",check:"Verify chart and timing",evidence:[issuer]};
const edition={version:2,session,asOf,validUntil,status:"PARTIAL",inputs:["MACRO","CREATOR","AI16","EVENTS"].map(lane=>({lane,state:lane==="CREATOR"?"UNAVAILABLE":"VERIFIED",marker:lane==="CREATOR"?null:lane+"-test"})),watches:[idea],stories:[story]};
const body=(e:any)=>"Report body\n\nPARETO_ATTENTION_V1\n"+JSON.stringify({version:1,findings:[],hotpicksV2:e});
const report=(e:any,marker="BRI-test",logged=asOf,lane="INVESTIGATION")=>readReportIndex([{lane,marker,report_day:"2026-12-07",status:"PARTIAL",title:"Fixture",summary:"Fixture",limitations:"Fixture",body:body(e),report_logged_at:logged}],now,true)[0];
const read=(e:any,clock=now,expected=session)=>readHotpicksV2([report(e)],expected,clock);
test("dynamic unseen equity is admitted without membership in a preset watchlist; missing source yields partial edition",()=>{
 const r=read(edition);assert.equal(r.watches.state,"PARTIAL");assert.equal(r.watches.rows[0].instrument,"US:UNSEEN");assert.equal(r.watches.rows[0].displayState,"CONDITIONAL_SETUP");assert.equal(r.stories.rows.length,1);
});
test("missing or retained tape downgrades a setup rather than deleting a useful watch; unknown components do not renormalize",()=>{
 const x={...idea,evidence:[issuer,transcript],components:{...idea.components,attention:1}};
 const r=read({...edition,watches:[x]}).watches.rows[0];
 assert.equal(r.displayState,"RESEARCH_WATCH");assert.equal(r.components.technical,null);assert.equal(r.components.relative,null);assert.equal(r.components.attention,null);assert.equal(r.points,40);
 const old=read({...edition,watches:[{...idea,evidence:[{...tape,basis:"RETAINED"},issuer]}]}).watches.rows[0];assert.equal(old.displayState,"RESEARCH_WATCH");
});
test("same source repeated is not independent, no live trigger from daily tape",()=>{
 const x=read({...edition,watches:[{...idea,evidence:[tape,{...issuer,root:tape.root}]}]}).watches.rows[0];assert.equal(x.displayState,"RESEARCH_WATCH");
 const r=read({...edition,watches:[{...idea,readiness:"TRIGGER_OBSERVED"}]});assert.equal(r.watches,null);assert.equal(r.stories.rows.length,1);
});
test("invalid card does not erase other watches or story; future clocks and unsafe URLs rejected",()=>{
 const good={...idea,id:"valid",instrument:"US:VALID"};
 const variants=[{...idea,identityUrl:"https://docs.google.com/document/d/private"},{...idea,evidence:[{...issuer,observedAt:"2026-12-08T00:00:00Z"}]},{...idea,assetClass:"FX",instrument:"FX:EURUSD",currency:"EUR"},{...idea,chartUrl:"https://example.com/unsafe"},{...idea,components:{...idea.components,technical:8}}];
 for(const bad of variants){const r=read({...edition,watches:[bad,good]});assert.equal(r.watches.rows.length,1);assert.equal(r.watches.rows[0].instrument,"US:VALID");assert.equal(r.stories.rows.length,1);}
});
test("malformed sections, duplicate and conflicting rows, and legitimate empty results differ",()=>{
 const r=read({...edition,watches:[idea,{...idea,id:"duplicate"}]});assert.equal(r.watches,null);assert.equal(r.stories.rows.length,1);
 const w=read({...edition,stories:[{...story,evidence:[transcript]}]});assert.equal(w.watches.rows.length,1);assert.equal(w.stories,null);
 const empty=read({...edition,watches:[]});assert.equal(empty.watches.rows.length,0);assert.equal(empty.watches.state,"PARTIAL");
});
test("retained editions cannot show current setups after read failure, expiry or changed US session",()=>{
 const r=report(edition);assert.equal(readHotpicksV2([r],session,now,"RETAINED").watches.rows[0].displayState,"REVIEW_DUE");
 assert.equal(readHotpicksV2([r],session,Date.parse(validUntil)).watches.rows[0].displayState,"REVIEW_DUE");
 assert.equal(readHotpicksV2([r],"2026-12-07",now).watches.rows[0].displayState,"RESEARCH_WATCH");
 const fx={...idea,id:"fx",instrument:"FX:EURUSD",assetClass:"FX",venue:"Spot FX",currency:"USD",readiness:"RESEARCH_WATCH"};
 assert.equal(read({...edition,watches:[fx]},now,"2026-12-07").watches.rows[0].displayState,"RESEARCH_WATCH");
});
test("conflicting editions withheld; invalid latest falls back to last good as retained; non-writer ignored",()=>{
 const old=report(edition,"BRI-old","2026-12-07T15:00:00Z");
 const conflicting=report({...edition,watches:[{...idea,whyNow:"Different thesis"}]},"BRI-other","2026-12-07T15:01:00Z");
 assert.equal(readHotpicksV2([old,conflicting],session,now).watches.state,"CONFLICT");
 assert.equal(readHotpicksV2([old,conflicting],session,now).stories.rows.length,1);
 const bad=report({...edition,version:99},"BRI-bad","2026-12-07T15:02:00Z");
 assert.equal(readHotpicksV2([old,bad],session,now).watches.state,"REVIEW_DUE");
 assert.equal(readHotpicksV2([report(edition,"ME-test",asOf,"EVENTS")],session,now).state,"NOT_PUBLISHED");
 assert.equal(splitAttention("Report\n\nPARETO_ATTENTION_V1\n{\"hotpicksV2\":",now).hotpicks_validation,"INVALID");
});
test("ranking deterministic on input permutation, independent of social popularity and missing components",()=>{
 const a={...idea,id:"a",instrument:"US:AAA"},b={...idea,id:"b",instrument:"US:BBB"};
 const order=(watches:any[])=>read({...edition,watches}).watches.rows.map((r:any)=>r.instrument);
 assert.deepEqual(order([b,a]),["US:AAA","US:BBB"]);assert.deepEqual(order([a,b]),order([b,a]));
});
test("top three diverse, markets filter correctly; stale watches remain visible but not top focus",()=>{
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const code=app.slice(app.indexOf("function hpWatchRows("),app.indexOf("function hpSelectedChart("));
 const rows=[...read(edition).watches.rows,{...idea,id:"b",instrument:"US:B",displayState:"RESEARCH_WATCH"},{...idea,id:"c",cluster:"fx",instrument:"FX:EURUSD",assetClass:"FX",displayState:"RESEARCH_WATCH"},{...idea,id:"d",cluster:"crypto",displayState:"REVIEW_DUE"}];
 const result=runInNewContext(code+"\nhpWatchRows(section,filter,clock)",{section:{rows,state:"PARTIAL",validUntil},filter:null,clock:now,retainedRefreshAt:null});
 assert.equal(result.top.length,1);assert.equal(result.rest.length,3);assert.equal(result.qualified,1);
 assert.match(app,/Pareto Brain · US trade & watch today/);assert.match(app,/Emerging opportunities/);assert.match(app,/Open provider trending widgets/);
});

test("V3 shared sources admit detailed and compact opportunities independently and preserve V2 history",()=>{
 const sources=[{id:"tape",...tape},{id:"issuer",...issuer}].map(({claim,...x})=>x);
 const refs=[{ref:"tape",claim:tape.claim},{ref:"issuer",claim:issuer.claim}];
 const {evidence:ignored,...base}=idea;
 const detailed={...base,instrumentType:"COMMON",refs};
 const lead=(n:number)=>({id:"lead-"+n,cluster:"cluster-"+n,instrument:"US:NEW"+n,assetClass:"STOCK",instrumentType:"COMMON",venue:"US listed equity",currency:"USD",identityUrl:"https://example.com/issuer",title:"New ticker "+n,setup:"EVENT_WATCH",direction:"WAIT",whyNow:"Source qualified lead",confirmation:"Check original catalyst",reviewBy:validUntil,refs:[refs[1]]});
 const {evidence:storyEvidence,...storyBase}=story;
 const v3={...edition,version:3,sources,watches:[detailed],leads:Array.from({length:12},(_,i)=>lead(i)),stories:[{...storyBase,refs:[refs[1]]}]};
 const parse=(e:any)=>readReportIndex([{lane:"INVESTIGATION",marker:"BRI-v3",report_day:"2026-12-07",status:"PARTIAL",title:"Fixture",summary:"Fixture",limitations:"Fixture",body:"Report\n\nPARETO_ATTENTION_V1\n"+JSON.stringify({version:1,findings:[],hotpicksV3:e}),report_logged_at:asOf}],now,true)[0];
 const r=readHotpicksV2([parse(v3)],session,now);
 assert.equal(r.watches.rows.length,1);assert.equal(r.leads.rows.length,12);assert.equal(r.stories.rows.length,1);assert.equal(r.leads.rows[0].displayState,"DISCOVERED");
 const invalid=readHotpicksV2([parse({...v3,leads:[lead(0),{...lead(1),refs:[{ref:"missing",claim:"Invalid"}]},{...lead(2),instrument:detailed.instrument}]} )],session,now);
 assert.equal(invalid.leads.rows.length,1);assert.equal(invalid.watches.rows.length,1);assert.equal(invalid.stories.rows.length,1);
 const dup=readHotpicksV2([parse({...v3,sources:[...sources,sources[0]]})],session,now);
 assert.equal(dup.watches,null);assert.equal(dup.leads.rows.length,12);assert.equal(dup.stories.rows.length,1);
 const etf=readHotpicksV2([parse({...v3,watches:[{...detailed,instrumentType:"ETF"}]})],session,now);assert.equal(etf.watches.rows[0].displayState,"RESEARCH_WATCH");
 assert.equal(readHotpicksV2([parse(v3)],session,Date.parse(validUntil)).leads.rows[0].displayState,"REVIEW_DUE");
 assert.equal(read(edition).watches.rows.length,1);
});
test("V3 twenty instruments fit compact packet and oversized packets fail closed",()=>{
 const {evidence:ignored,...base}=idea;
 const {claim,...src}=issuer;
 const refs=[{ref:"source",claim:"Independent issuer fact"}];
 const watches=Array.from({length:8},(_,n)=>({...base,id:"watch"+n,instrument:"US:W"+n,cluster:"c"+n,instrumentType:"COMMON",refs}));
 const leads=Array.from({length:12},(_,n)=>({id:"lead"+n,instrument:"US:L"+n,cluster:"l"+n,assetClass:"STOCK",instrumentType:"COMMON",venue:"US equity",currency:"USD",identityUrl:"https://example.com/issuer",title:"Candidate",setup:"EVENT_WATCH",direction:"WAIT",whyNow:"New event",confirmation:"Verify timing",reviewBy:validUntil,refs}));
 const e={...edition,version:3,sources:[{id:"source",...src}],watches,leads,stories:[]};
 const packet=JSON.stringify({version:1,findings:[],hotpicksV3:e});
 assert.ok(packet.length<22000);assert.ok(Buffer.byteLength(packet)<22000);
 const result=splitAttention("Report\n\nPARETO_ATTENTION_V1\n"+packet,now);
 assert.equal(result.hotpicks_validation,"VALID");assert.equal(result.hotpicks_v2.watches.rows.length,8);assert.equal(result.hotpicks_v2.leads.rows.length,12);
 assert.equal(splitAttention("Report\n\nPARETO_ATTENTION_V1\n"+packet+" ".repeat(22000),now).hotpicks_validation,"INVALID");
});

test("Hotpicks exact technical card respects owner boundary, session and native warmup",()=>{
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const code=app.slice(app.indexOf("function hpTechnicalModel("),app.indexOf("function hpTechnicalCard("));
 const b={frame:"D",period:20,multiplier:1,asOf:session,warmup:"READY",lower:95,ema:100,upper:105,closeHolds:[{crossedOn:session,direction:"up",boundary:"lower",status:"BREAK_ONLY",consecutiveCloses:1}]};
 const r={symbol:"UNSEEN",session,status:"INDICATIVE",price:102,scan:{asOf:session,recentSessionQuality:{status:"VERIFIED",expectedSession:session},observations:[b,{...b,period:50,warmup:"SHORT_WARMUP"},{...b,period:100,multiplier:1}]},momentum:[{frame:"D",status:"INDICATIVE",asOf:session,d:85},{frame:"W",status:"INDICATIVE",asOf:"2026-11-27",d:1}]};
 const s={publicResearch:true,privateMarket:{},expectedSession:session,rows:[r]};
 const read=(snapshot:any,i:any=idea,retained=false)=>runInNewContext(code+"\nhpTechnicalModel(snapshot,i,retained)",{snapshot,i,retained});
 const v=read(s);assert.equal(v.state,"COMPLETED");assert.equal(v.bands.length,1);assert.equal(v.above.value,105);assert.equal(v.below.value,100);assert.equal(v.signals.length,1);assert.equal(v.momentum.length,1);
 assert.equal(read({...s,privateMarket:null}).state,"OWNER_ACCESS");
 assert.equal(read({...s,expectedSession:"2026-12-07"}).state,"UNAVAILABLE");
 assert.equal(read({...s,rows:[r,r]}).state,"UNAVAILABLE");
 assert.equal(read(s,{...idea,instrument:"COMMODITY:XAUUSD",assetClass:"COMMODITY"}).state,"NO_EXACT_SERIES");
 assert.equal(read(s,idea,true).state,"DATED");
 const shared={symbol:"UNSEEN",session,disagree:false,technicalClose:102,technical:{contractVersion:"pareto-native-technicals/1",asOf:session,frames:{D:{20:{basis:100,lower:95,upper:105,warmup:"READY"}}},stochRsiD:85}};
 const t=read({...s,rows:[],sharedMarket:{rows:[shared]}});assert.equal(t.shared,true);assert.equal(t.bands.length,1);assert.equal(t.signals.length,0);
 assert.equal(read({...s,rows:[],sharedMarket:{rows:[{...shared,disagree:true}]}}).state,"UNAVAILABLE");
 assert.equal(read({...s,rows:[],sharedMarket:{rows:[{...shared,technical:{...shared.technical,contractVersion:"pareto-close-bridge/1"}}]}}).state,"UNAVAILABLE");
 const bridge={...shared,technical:{contractVersion:"pareto-close-bridge/1",asOf:session,baselineSession:"2026-12-03",appendedSessions:1,overlapSessions:3,emaBands:{20:{basis:100,lower:95,upper:105,warmup:"READY"}},stochRsiD:85}};
 const p=read({...s,rows:[],sharedMarket:{rows:[bridge]},technicalChanges:{items:[{symbol:"UNSEEN",asOf:session}]}});assert.equal(p.state,"PROVISIONAL");assert.equal(p.bands.length,1);assert.equal(p.momentum.length,1);assert.equal(p.signals.length,0);assert.equal(p.changes.length,0);
 assert.equal(read({...s,rows:[],sharedMarket:{rows:[{...bridge,disagree:true}]}}).state,"UNAVAILABLE");
 assert.equal(read({...s,rows:[],bulkMarket:{session,rows:[{symbol:"UNSEEN",session,status:"COMPLETED_CLOSE",close:102}]}}).state,"CLOSE_ONLY");
 assert.match(app,/hpTechnicalCard\(i\)\+hpFundamentalCard\(i\)/);assert.match(app,/Trade reasoning/);
});

test("Hotpicks rank tabs render only the selected tier; all admitted cards remain reachable",()=>{
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8"),css=readFileSync(new URL("../web/style.css",import.meta.url),"utf8");
 const code=app.slice(app.indexOf("let hotpicksFilter="),app.indexOf("function hotpicksLink("))+app.slice(app.indexOf("function hpWatchRows("),app.indexOf("function hpSelectedChart("))+app.slice(app.indexOf("function hpDecisionShortlist("),app.indexOf("function v05Overview("));
 const w=Array.from({length:8},(_,n)=>({...idea,id:"w"+n,instrument:"US:W"+n,cluster:"w"+n,readiness:"RESEARCH_WATCH",displayState:"RESEARCH_WATCH"}));
 const leads=Array.from({length:12},(_,n)=>({...idea,id:"l"+n,instrument:"US:L"+n,cluster:"l"+n,readiness:"DISCOVERED",displayState:"DISCOVERED",compact:true}));
 const render=(filter="All",direction="All",mode="Rank",query="",clock=now,rank="a")=>runInNewContext(code+"\nhotpicksFilter=filter;hpDirection=direction;hpGroupBy=mode;hpRankTab=rank;hotpicksPage()",{filter,direction,mode,rank,search:query,Date:{now:()=>clock,parse:Date.parse},snapshot:{hotpicksV2:{state:"READY",watches:{state:"CURRENT",rows:w,asOf,validUntil,marker:"BRI-test"},leads:{state:"CURRENT",rows:leads,asOf,validUntil},stories:null}},retainedRefreshAt:null,esc:String,fmt:String,hpLegacy:()=>null,hpTechnicalModel:()=>({state:"UNAVAILABLE"}),hpTechnicalCard:()=>"<div>technical</div>",hpFundamentalCard:()=>"<div>fundamentals</div>",hpSelectedChart:()=>"",hotpicksSources:()=>"",hotpicksLink:()=>"",btn:()=>"",card:(title:string,body:string)=>"<section>"+title+body+"</section>",table:(heads:string[],rows:string[][])=>"<table>"+heads.join("|")+rows.map(r=>r.join("|")).join("")+"</table>",empty:String,hotpicksLive:()=>""});
 const keysOf=(h:string)=>[...h.matchAll(/data-hp-pick="([^"]+)"/g)].map(m=>m[1]);
 const pageFor=(rank:string,mode="Rank",query="",clock=now)=>render("All","All",mode,query,clock,rank);
 const html=pageFor("a"),b=pageFor("b"),c=pageFor("c");
 assert.match(html,/Trade decision shortlist/);assert.match(html,/No current conditional setup in these filters/);assert.equal(keysOf(html).length,3);assert.equal(keysOf(b).length,5);assert.equal(keysOf(c).length,12);
 assert.equal(new Set([...keysOf(html),...keysOf(b),...keysOf(c)]).size,20);
 assert.equal((html.match(/class="hp-priority"/g)??[]).length,3);assert.match(html,/20 match filters · 3 in selected rank/);
 assert.match(html,/data-hprank="a" aria-pressed="true"/);assert.match(b,/data-hprank="b" aria-pressed="true"/);assert.match(c,/data-hprank="c" aria-pressed="true"/);
 assert.match(html,/Rank A · Priority research watches/);assert.doesNotMatch(html,/Rank B · Other research watches|Rank C · Emerging opportunities/);
 assert.match(b,/Rank B · Other research watches/);assert.match(c,/Rank C · Emerging opportunities/);
 assert.match(html,/data-hpticker="US:W0"/);assert.doesNotMatch(html,/data-hpticker="US:L0"/);assert.match(c,/data-hpticker="US:L0"/);
 for(const mode of ["Rank","Asset class","Setup"])for(const [rank,count] of [["a",3],["b",5],["c",12]] as const){const h=pageFor(rank,mode);assert.equal(keysOf(h).length,count);assert.equal(new Set(keysOf(h)).size,count);assert.equal((h.match(/<div>technical<\/div>/g)??[]).length,count);assert.equal((h.match(/<div>fundamentals<\/div>/g)??[]).length,count);}
 assert.deepEqual(keysOf(pageFor("a","Rank","US:W0")),["US:W0"]);assert.equal(keysOf(pageFor("a","Rank","US:L0")).length,0);assert.deepEqual(keysOf(pageFor("c","Rank","US:L0")),["US:L0"]);
 assert.equal(keysOf(render("ETFs")).length,0);assert.equal(keysOf(render("All","Short")).length,0);assert.equal(keysOf(render("US stocks","Long")).length,3);
 const expired=Date.parse(validUntil),dated=pageFor("dated","Rank","",expired);assert.equal(keysOf(dated).length,20);for(const mode of ["Rank","Asset class","Setup"])for(const [rank,count] of [["a",3],["b",5],["c",12],["dated",20]] as const){const h=pageFor(rank,mode,"",expired);assert.equal(keysOf(h).length,count);assert.equal(new Set(keysOf(h)).size,count);assert.doesNotMatch(h,/class="hp-priority"/);assert.equal((h.match(/class="hp-status">Review due/g)??[]).length,count);}assert.match(dated,/Review due · Previous edition/);assert.doesNotMatch(dated,/class="hp-priority"/);
 assert.match(app,/hpRankTab=d.hprank;render\(\)/);assert.equal((html.match(/class="hp-rank-tab(?: active)?"/g)??[]).length,3);assert.equal((html.match(/id="hp-rank-control"/g)??[]).length,1);assert.match(html,/id="hp-section-a"[^>]*><div id="hp-rank-control"/);assert.doesNotMatch(html,/class="hp-rank-heading"/);assert.match(dated,/data-hprank="dated"/);assert.match(css,/\.hp-inline-rank \.hp-rank-tabs\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);assert.doesNotMatch(html,/<summary>Technical card, fundamentals/);assert.match(css,/\.hp-pick-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test("Hotpicks full-universe fallback is exact-symbol, dated and does not promote provisional signals",()=>{
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8"),code=app.slice(app.indexOf("function hpTechnicalModel("),app.indexOf("function hpTechnicalCard("));
 const b={frame:"D",period:50,anchorDay:session,warmup:"READY",lower:95,ema:100,upper:105};
 const row={symbol:"UNSEEN",session,basis:"NATIVE_HISTORY",technicalClose:102,bands:[b],stochRsiD:55};
 const s={publicResearch:true,privateMarket:{},expectedSession:session,rows:[],universeDaily:{session,rows:[row]}};
 const read=(snapshot:any)=>runInNewContext(code+"\nhpTechnicalModel(snapshot,i)",{snapshot,i:idea});
 const n=read(s);assert.equal(n.state,"COMPLETED");assert.equal(n.universe,true);assert.equal(n.bands[0].ema,100);
 const p=read({...s,universeDaily:{session,rows:[{...row,basis:"PROVISIONAL_CLOSE_BRIDGE",higherBands:[{...b,frame:"W",anchorDay:"2026-11-27"}]}]},technicalChanges:{items:[{symbol:"UNSEEN",asOf:session}]}});
 assert.equal(p.state,"PROVISIONAL");assert.equal(p.bands.length,1);assert.equal(p.signals.length,0);assert.equal(p.changes.length,0);
 assert.equal(read({...s,universeDaily:{session,rows:[row,row]}}).state,"UNAVAILABLE");
 assert.equal(read({...s,universeDaily:{session,rows:[{...row,session:"2026-11-27"}]}}).state,"UNAVAILABLE");
 assert.equal(read({...s,privateMarket:null}).state,"OWNER_ACCESS");
});
