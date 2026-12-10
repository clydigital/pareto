import test from "node:test";import assert from "node:assert/strict";
import {readFileSync} from "node:fs";import {runInNewContext} from "node:vm";
import {capitulation,creditEquity,dollarStreak,productivity,revisedProductivityEvents,leadershipRebound,moodTransitions,MOOD_SYMBOLS,LEADERSHIP_CREDIT_SYMBOLS,shift,type Bar,type Point} from "../core/quant-retro.ts";
import {retrospectiveQuant} from "../core/quant-retro-cache.ts";
import {parseQuantPublic,collectQuantPublic} from "../collectors/quant-public.ts";
const bar=(date:string,close=100):Bar=>({date,open:close,low:close*.99,close});
function dates(start:string,n:number){const a:string[]=[];for(let i=0;a.length<n;i++){const d=shift(start,i);if(![0,6].includes(new Date(d).getUTCDay()))a.push(d);}return a;}
test("capitulation uses next open, nonoverlap and incomplete outcomes",()=>{
 const a=dates("2024-01-04",70).map(d=>bar(d));a[1]=bar(a[1].date,97);a[2]=bar(a[2].date,95);a[3]={...bar(a[3].date,100),open:100};a[7]=bar(a[7].date,110);
 const r=capitulation(a,a);assert.equal(r.lastCandidate,a[2].date);const g=r.outcomes[0].groups.find(g=>g.group==="CAPITULATION")!;assert.equal(g.n,1);assert.equal(g.mean,9.9);assert.equal(g.meanExcess,0);assert.equal(g.smallSample,true);
 assert.throws(()=>capitulation([...a,a.at(-1)!],a));
});
test("credit proxy and exact spread use different groups and availability gate",()=>{
 const a=dates("2024-01-01",100).map((d,i)=>bar(d,100+i));const ratio=a.map((b,i)=>({date:b.date,value:100-i*.2,availableOn:b.date}));const spread=a.map((b,i)=>({date:b.date,value:300+2*i,availableOn:shift(b.date,1)}));
 const proxy=creditEquity(a,a,ratio,"2024-06-01","HYG_LQD_RATIO");assert.ok(proxy.spy[0].groups.some(g=>g.group==="PROXY_WEAKENING"&&g.n>0));
 const exact=creditEquity(a,a,spread,"2024-06-01","OAS_BP");assert.ok(exact.spy[0].groups.some(g=>g.group==="WIDENING"));assert.ok(!exact.spy[0].groups.some(g=>g.group.startsWith("PROXY")));
 assert.throws(()=>creditEquity(a,a,[{date:"2024-01-01",value:5,availableOn:"2023-12-31"}],"2024-06-01","OAS_BP"));
});
test("six-week study detects first streak only and rejects calendar gaps",()=>{
 const points=Array.from({length:25},(_,i)=>({date:shift("2024-01-05",i*7),value:100+i}));
 const r=dollarStreak(points,"2024-08-01");assert.equal(r.lastCandidate,points[6].date);assert.equal(r.outcomes[0].groups[0].n,1);assert.equal(r.outcomes[0].groups[0].positive,1);
 assert.equal(dollarStreak(points.filter((_,i)=>i!==5),"2024-08-01").lastCandidate,points[12].date);
});
test("productivity revised anchor is separate from release vintage, bp units",()=>{
 const e=[{quarter:"2020-01-01",availableOn:"2020-03-31",productivity:4,ulc:-1,targetNow:2,target90d:1.5},{quarter:"2020-04-01",availableOn:"2020-06-30",productivity:1,ulc:2,targetNow:3,target90d:2}];
 const out={DGS10:[{date:"2020-03-31",value:1},{date:"2020-06-30",value:1.5},{date:"2020-09-30",value:2}]};
 const r=productivity(e,out,"2020-12-31","REVISED_QUARTER_END");assert.equal(r.events,1);assert.equal(r.outcomes[0].series[0].groups[0].mean,50);assert.equal(r.basis,"REVISED_QUARTER_END");
 const p=[{date:"2020-01-01",value:100},{date:"2020-04-01",value:101}],u=[{date:"2020-01-01",value:100},{date:"2020-04-01",value:99}],t=[{date:"2020-04-01",value:1},{date:"2020-06-30",value:2}];const rr=revisedProductivityEvents(p,u,t,t,"2020-12-31");assert.equal(rr[0].availableOn,"2020-06-30");assert.ok(rr[0].productivity>4);
});
test("public source validation and one request per admitted slot; no ICE, no duplicate",async()=>{
 const now=new Date("2026-12-09T20:00:00Z");const ids=["DTWEXBGS","DFEDTARL","DFEDTARU","DGS10","DFII10","DGS3MO"];
 const raw="observation_date,"+ids.join(",")+"\n2026-12-01,100,2,2.25,4,2,4.2\n2026-12-02,101,2,2.25,4.1,2.1,4.3";
 assert.equal(parseQuantPublic(raw,ids,now).DTWEXBGS.length,2);assert.equal(parseQuantPublic(raw,ids,now).DGS3MO[1].value,4.3);assert.throws(()=>parseQuantPublic(raw+"\n2026-12-02,1,2,3,4,5,6",ids,now));
 const urls:string[]=[];const transport=async(u:URL)=>{urls.push(u.toString());return new Response(u.searchParams.get("id")?.includes("OPHNFB")?"observation_date,OPHNFB,ULCNFB\n2026-01-01,100,100\n2026-04-01,101,99":raw);};
 const a=await collectQuantPublic({},transport as typeof fetch,now);const b=await collectQuantPublic(a.cache,transport as typeof fetch,now);const c=await collectQuantPublic(b.cache,transport as typeof fetch,now);
 assert.equal(urls.length,2);assert.equal(c.status.daily,"COOLDOWN");assert.ok(urls.every(u=>!u.includes("BAML")&&!u.includes("apikey")));
});
test("missing data never produces a qualified result; owner UI never shows unsigned receipts",()=>{
 const r=retrospectiveQuant({}, {},new Date("2026-12-09T20:00:00Z"),"2026-12-08");assert.equal(r.rows.length,10);assert.ok(r.rows.every(x=>x.status==="BLOCKED"));assert.equal(r.qualified,0);assert.equal(r.ledgerMutated,false);
 const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");const code=app.slice(app.indexOf("function retrospectiveResultsPanel(){"),app.indexOf("function quantPage(){"));
 const render=(snapshot:unknown)=>runInNewContext(code+"\nretrospectiveResultsPanel()",{snapshot,esc:String,card:(a:string,b:string)=>a+b,empty:String,table:()=>"<table/>"});
 assert.doesNotMatch(render({marketAccess:"SIGNED_OUT",privateMarket:{},quantRetrospective:r}),/EXACT_OAS/);
 assert.match(render({marketAccess:"CONNECTED",privateMarket:{},quantRetrospective:r}),/EXACT_OAS/);
});

test("leadership and credit interaction share the aligned rebound cohort, zero cells are explicit",()=>{
 const ds=dates("2023-01-02",400),spy=ds.map((d,i)=>bar(d,i<300?200-i*.3:110+(i-300)*.15));
 const input=Object.fromEntries(LEADERSHIP_CREDIT_SYMBOLS.map(s=>[s,spy.map((b,i)=>bar(b.date,b.close*(s==="HYG"?1-i*.001:s==="SMH"||s==="XLF"||s==="IWM"||s==="RSP"?1+i*.001:1)))]));
 const cutoff=ds[370],r=leadershipRebound(input,cutoff,true),base=leadershipRebound(input,cutoff);
 assert.ok(r.reboundWeeks>0);assert.equal(r.reboundWeeks,base.reboundWeeks);assert.equal(r.latestAlignedDay?.date,cutoff);
 assert.equal(r.latestAlignedDay?.credit,"PROXY_WEAKENING");assert.equal(r.outcomes[0].groups.length,16);assert.equal(base.outcomes[0].groups.length,4);
 const joint=r.outcomes[0].groups.find(g=>g.group==="BROAD_PROXY_WEAKENING")!;
 assert.ok(joint.n>0);assert.equal(joint.n,r.outcomes[0].groups.find(g=>g.group==="ALL_REBOUNDS")!.n);
 assert.equal(r.outcomes[0].groups.find(g=>g.group==="NARROW_PROXY_STRENGTHENING")!.n,0);
 assert.equal(r.outcomes[0].groups.find(g=>g.group==="NARROW_PROXY_STRENGTHENING")!.mean,null);
 const shortened={...input,LQD:input.LQD.filter(b=>b.date!==ds[365])};const gap=leadershipRebound(shortened,cutoff,true);assert.ok(gap.latestAlignedDay!.date<cutoff);assert.ok(gap.excludedWeeks>0);
 const without={...input};delete without.LQD;assert.throws(()=>leadershipRebound(without,cutoff,true));assert.doesNotThrow(()=>leadershipRebound(without,cutoff,false));
 assert.deepEqual(leadershipRebound(input,cutoff,true),leadershipRebound(Object.fromEntries(Object.entries(input).map(([s,b])=>[s,b.filter(x=>x.date<=cutoff)])),cutoff,true));
});

test("mood transition uses consecutive matched sessions, next open and explicit no-event cohorts",()=>{
 const ds=dates("2024-01-02",100),cal=(d:string)=>![0,6].includes(new Date(d).getUTCDay());
 const slopes:Record<string,number>={SPY:1,RSP:2,IWM:2,SMH:2,QQQ:1,XLY:2,XLP:1,HYG:2,LQD:1};
 const all=Object.fromEntries(MOOD_SYMBOLS.map(s=>[s,ds.map((d,i)=>bar(d,100*Math.exp(slopes[s]*(i<15?-i:i-30)*.003)))]));
 const result=moodTransitions(all,ds[90],cal);
 assert.equal(result.end,ds[90]);assert.equal(result.current.state,"ON");
 assert.ok(result.spy[0].groups.find(g=>g.group==="OFF_TO_MIXED")!.n>0||result.spy[0].groups.find(g=>g.group==="OFF_TO_ON")!.n>0);
 assert.equal(result.spy[0].groups.find(g=>g.group==="ON_TO_OFF")!.n,0);
 assert.equal(result.spy[0].groups.find(g=>g.group==="ON_TO_OFF")!.mean,null);
 assert.deepEqual(result,moodTransitions(Object.fromEntries(Object.entries(all).map(([s,a])=>[s,a.filter(x=>x.date<=ds[90])])),ds[90],cal));
 assert.throws(()=>moodTransitions({...all,LQD:all.LQD.filter(x=>x.date!==ds[50])},ds[90],cal),/MOOD_SESSION_GAPS/);
 assert.throws(()=>moodTransitions(all,ds[90],()=>null),/MOOD_CALENDAR/);
 assert.equal(result.lateSpy[0].groups.find(g=>g.group==="ALL_ELIGIBLE")!.n,0);
});
