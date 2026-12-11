import test from "node:test";
import assert from "node:assert/strict";
import {bursaPersonalHistory,bursaWindow} from "../collectors/eodhd-bursa-personal.ts";
const now=new Date("2026-12-12T01:00:00Z");
const window=bursaWindow(now);
const bars=Array.from({length:365},(_,i)=>new Date(Date.parse(window.from)+i*86400000)).filter(d=>d.getUTCDay()!==0&&d.getUTCDay()!==6).map((d,i)=>{const p=10+i*.01+Math.sin(i/4)*.4;return {date:d.toISOString().slice(0,10),open:p,high:p+1,low:p-1,close:p,adjusted_close:p*.8,volume:1000};});
test("Bursa uses only adjusted close in D/W technical context, preserves raw quote separately",()=>{
 const x=bursaPersonalHistory("5347.KLSE",bars,now)!;
 assert.equal(x.scope,"PERSONAL_ONLY");assert.equal(x.calendar,"UNVERIFIED");assert.equal(x.rawClose,bars.at(-1)!.close);assert.equal(x.adjustedClose,bars.at(-1)!.adjusted_close);
 assert.equal(x.frames[0].bands[0].warmup,"READY");assert.equal(x.frames[0].bands[2].warmup,"SHORT_WARMUP");assert.equal(x.frames[1].bands[0].warmup,"SHORT_WARMUP");
 assert.equal(x.frames[0].qualification,"CALENDAR_UNVERIFIED");assert.ok(x.frames[0].bands[0].ema!<x.rawClose);
 assert.ok(x.frames[0].stochRsiD!==null&&x.frames[0].stochRsiD>=0&&x.frames[0].stochRsiD<=100);
 assert.ok(x.frames[1].asOf!<"2026-12-07");
});
test("Bursa model rejects wrong listing, incomplete current day, duplicates and large gaps",()=>{
 assert.equal(bursaPersonalHistory("9999.KLSE",bars,now),null);
 assert.equal(bursaPersonalHistory("5347.KLSE",[...bars,{...bars.at(-1)!,date:window.today}],now),null);
 assert.equal(bursaPersonalHistory("5347.KLSE",[...bars,bars.at(-1)!],now),null);
 assert.equal(bursaPersonalHistory("5347.KLSE",[...bars.slice(0,20),...bars.slice(30)],now),null);
 const short=bursaPersonalHistory("6742.KLSE",bars.slice(-150),now)!;
 assert.equal(short.frames[0].bands[1].warmup,"SHORT_WARMUP");assert.equal(short.frames[0].bands[3].warmup,"INSUFFICIENT");
});

import {runBursaPersonal} from "../jobs/bursa-personal.ts";
test("personal collection is approval gated, daily lease first, then three requests and readback",async()=>{
 const calls:string[]=[],env={PARETO_EODHD_PERSONAL_APPROVED:"yes",EODHD_API_KEY:"fixture-secret",GITHUB_EVENT_NAME:"schedule"};
 const transport=(async(input:URL|string)=>{const u=new URL(String(input));calls.push(u.pathname);return Response.json(u.pathname.endsWith("/user")?{apiRequests:3,dailyRateLimit:20,apiRequestsDate:"2026-12-12"}:bars);}) as typeof fetch;
 const call=async(op:string,args?:Record<string,unknown>)=>{calls.push(op);
  if(op==="bursa_reserve")return {status:"RESERVED",lease:"11111111-1111-4111-8111-111111111111"};
  if(op==="bursa_commit"){assert.equal((args?.rows as any[]).length,3);assert.ok((args?.rows as any[]).every(x=>x.scope==="PERSONAL_ONLY"));return {status:"STORED",rows:3};}
  return {status:"STORED",rows:3,stored:3};
 };
 const x=await runBursaPersonal(env,transport,call,now);
 assert.equal(x.status,"STORED");assert.deepEqual(calls,["bursa_reserve","/api/user","/api/eod/5347.KLSE","/api/eod/6742.KLSE","/api/eod/5141.KLSE","bursa_commit","bursa_check"]);
 assert.ok(!JSON.stringify(x).includes("adjusted_close"));
 calls.length=0;assert.equal((await runBursaPersonal({...env,PARETO_EODHD_PERSONAL_APPROVED:"no"},transport,call,now)).status,"NOT_APPROVED");assert.equal(calls.length,0);
 assert.equal((await runBursaPersonal(env,transport,async()=>({status:"ALREADY_ATTEMPTED"}),now)).status,"ALREADY_ATTEMPTED");assert.equal(calls.length,0);
});

import {readBursaPersonal} from "../web/owner-market.js";
import {readFileSync} from "node:fs";
import vm from "node:vm";
test("owner Bursa reader strips raw history and fails closed for duplicate or unqualified data",()=>{
 const p=bursaPersonalHistory("5347.KLSE",bars,now)!;
 const v=readBursaPersonal([{payload:p}],+now);
 assert.equal(v.status,"CONNECTED");assert.equal(v.rows.length,1);assert.equal(v.rows[0].rawClose,p.rawClose);
 assert.equal("bars" in v.rows[0],false);
 assert.equal(readBursaPersonal([{payload:p},{payload:p}],+now).status,"UNAVAILABLE");
 assert.equal(readBursaPersonal([{payload:{...p,scope:"PUBLIC"}}],+now).status,"UNAVAILABLE");
 assert.equal(readBursaPersonal([{payload:{...p,rawClose:0}}],+now).status,"UNAVAILABLE");
 const bad=structuredClone(p);bad.frames[0].bands[1].warmup="INSUFFICIENT";
 assert.equal(readBursaPersonal([{payload:bad}],+now).status,"UNAVAILABLE");
});
test("Bursa personal render requires owner access independent of publicResearch mode",()=>{
 const p=bursaPersonalHistory("5347.KLSE",bars,now)!;
 const v=readBursaPersonal([{payload:p}],+now);
 const s=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=s.indexOf("function bursaPersonalCell("),end=s.indexOf("function bursaDecisionPanel(",start);
 assert.ok(start>=0&&end>start);
 const cell=vm.runInNewContext(s.slice(start,end)+";bursaPersonalCell",{esc:String,fmt:(x:unknown)=>x===null?"—":String(x)});
 assert.match(cell({publicResearch:true,bursaPersonal:v},"MY:5347"),/Sign in/);
 const rendered=cell({publicResearch:true,bursaPersonalAccess:"OWNER",bursaPersonal:v},"MY:5347");
 assert.match(rendered,/Raw EOD close/);assert.match(rendered,/Adjusted close/);assert.match(rendered,/20 EMA/);assert.match(rendered,/Stoch RSI D/);assert.match(rendered,/calendar unverified/);
});

import {ownerBursaValuations} from "../web/owner-market.js";
test("Bursa owner valuation overlay exports only qualified assumptions, never positions",()=>{
 const id="MY:5347",v={instrumentId:id,currency:"MYR",low:8,base:10,high:12,asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-14T00:00:00Z",status:"CURRENT",method:"Fixture earnings sensitivity",assumptions:"Fixture only",sourceUrl:"https://example.invalid/filing"};
 const item={id,market:"MY",currency:"MYR",valuation:v,holding:{quantity:100,averageCost:7},pnl:123};
 const p={status:"READY",items:[item],totals:[{cash:123}]};
 const x=ownerBursaValuations(p,+now);assert.equal(x.length,1);assert.equal(x[0].base,10);
 assert.ok(!JSON.stringify(x).includes("holding"));assert.ok(!JSON.stringify(x).includes("cash"));
 assert.equal(ownerBursaValuations({...p,items:[item,item]},+now).length,0);
 assert.equal(ownerBursaValuations({...p,items:[{...item,valuation:{...v,sourceUrl:"javascript:bad"}}]},+now).length,0);
 assert.equal(ownerBursaValuations(p,Date.parse("2026-12-15T00:00:00Z"))[0].status,"REVIEW_DUE");
});
test("Bursa comparison uses dated raw EOD close, owner marker, exact currency and expiry",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("function bursaEodComparison("),end=source.indexOf("function bursaValuationCell(",start);
 assert.ok(start>=0&&end>start);
 const compare=vm.runInNewContext(source.slice(start,end)+";bursaEodComparison");
 const id="MY:5347",v={instrumentId:id,currency:"MYR",low:8,base:10,high:12,asOf:"2026-12-10T00:00:00Z",reviewBy:"2026-12-20T00:00:00Z",status:"CURRENT"};
 const row={instrumentId:id,source:"EODHD",currency:"MYR",asOf:"2026-12-11",retrievedAt:"2026-12-12T00:00:00Z",rawClose:10,adjustedClose:8};
 const s={publicResearch:true,bursaPersonalAccess:"OWNER",bursaValuations:[v],bursaPersonal:{status:"CONNECTED",rows:[row]}};
 const c=compare(s,id,+now);assert.equal(c.state,"COMPARABLE");assert.equal(c.gaps[1],0);assert.ok(Math.abs(c.gaps[2]-20)<1e-9);
 assert.equal(compare({...s,bursaPersonalAccess:undefined},id,+now).state,"NOT_CONNECTED");
 assert.equal(compare({...s,bursaValuations:[]},id,+now).state,"NO_VALUATION");
 assert.equal(compare(s,id,Date.parse("2026-12-16T01:00:00Z")).state,"QUOTE_AGED");
 assert.equal(compare({...s,bursaValuations:[{...v,reviewBy:"2026-12-11T00:00:00Z"}]},id,+now).state,"REVIEW_DUE");
 assert.equal(compare({...s,bursaPersonal:{status:"CONNECTED",rows:[{...row,currency:"USD"}]}},id,+now).state,"QUOTE_REQUIRED");
 assert.equal(compare({...s,bursaPersonal:{status:"UNAVAILABLE",rows:[row]}},id,+now).state,"QUOTE_REQUIRED");
});

test("Bursa research scenarios remain separate from approved ranges and expire",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("function bursaEodComparison("),end=source.indexOf("function bursaValuationCell(",start);
 const draft=vm.runInNewContext(source.slice(start,end)+";bursaDraftScenario");
 const as=Date.parse("2026-12-12T01:00:00Z");
 const s={publicResearch:true,bursaPersonalAccess:"OWNER",bursaValuations:[],bursaPersonal:{status:"CONNECTED",rows:[{instrumentId:"MY:5347",source:"EODHD",currency:"MYR",rawClose:10,adjustedClose:8,asOf:"2026-12-11",retrievedAt:"2026-12-12T00:00:00Z"}]}};
 const t=draft(s,"MY:5347",as);assert.ok(Math.abs(t.ttm-.7764)<1e-9);assert.ok(Math.abs(t.levels[1]-.892*.60/.0475)<1e-9);assert.match(t.cashEvidence,/RM6.565b/);assert.match(t.forecast,/0.892/);assert.equal(t.capitalContext.roePeriod,"FY26F");assert.equal(t.priceAsOf,"2026-12-11");
 assert.equal(s.bursaValuations.length,0);
 assert.equal(draft({...s,bursaPersonalAccess:undefined},"MY:5347",as).gaps,null);
 assert.ok(Math.abs(draft(s,"MY:6742",as).ttm-.1903)<1e-9);assert.ok(Math.abs(draft(s,"MY:6742",as).levels[1]-4.016)<1e-9);
 assert.ok(Math.abs(draft(s,"MY:5141",as).ttm-.1118)<1e-9);assert.ok(Math.abs(draft(s,"MY:5141",as).levels[1]-1.51)<1e-9);
 assert.equal(draft(s,"MY:9999",as),null);assert.equal(draft(s,"MY:5347",Date.parse("2026-12-26T00:00:00Z")),null);
});

test("Bursa capital cross-check separates ROE, external WACC and SOTP sensitivity",()=>{
 const source=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
 const start=source.indexOf("function bursaEodComparison("),end=source.indexOf("function bursaValuationCell(",start);
 const f=vm.runInNewContext(source.slice(start,end)+";({draft:bursaDraftScenario,context:bursaCapitalContext})",{esc:String,fmt:(x:number)=>x.toFixed(2),table:(_:unknown,rows:unknown)=>JSON.stringify(rows)});
 const t=Date.parse("2026-12-12T01:00:00Z"),s={};
 const y=f.draft(s,"MY:6742",t),body=f.context(y);
 assert.equal(y.capitalContext.roe,9.6);assert.match(body,/45\.94%/);assert.match(body,/4\.93/);assert.match(body,/3\.46/);
 assert.match(body,/ROE is not ROIC/);assert.match(body,/not established/);
 const n=f.draft(s,"MY:5347",t);assert.match(f.context(n),/WACC 7\.01%/);assert.equal(n.capitalContext.roePeriod,"FY26F");
 assert.match(f.context(f.draft(s,"MY:5141",t)),/13x pre-upcycle/);
});
