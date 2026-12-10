import test from "node:test";import assert from "node:assert/strict";
import {dailyUniverse} from "../core/universe-daily.ts";
import {BULK_SYMBOLS} from "../collectors/massive-bulk-market.ts";
import {HISTORY_SYMBOLS} from "../collectors/us-etf-history.ts";
import {HISTORY,planHostedMarket} from "../jobs/hosted-market-pilot.ts";
const now=new Date("2026-12-08T02:00:00Z"),session="2026-12-07";
test("full daily registry exactly matches 116 grouped symbols and bounded history planner",()=>{assert.equal(BULK_SYMBOLS.length,116);assert.deepEqual([...HISTORY_SYMBOLS].sort(),[...BULK_SYMBOLS].sort());assert.deepEqual([...HISTORY].sort(),[...BULK_SYMBOLS].sort());assert.ok(planHostedMarket({},now).length<=6);});
test("current grouped close never promotes missing history to EMA coverage",()=>{const bulk={session,rows:BULK_SYMBOLS.map(symbol=>({symbol,session,status:"COMPLETED_CLOSE",close:100}))};const u=dailyUniverse({},bulk,now);assert.equal(u.coverage.prices,116);assert.equal(u.coverage.native,0);assert.equal(u.coverage.projected,0);assert.equal(u.momentumCoverage.unavailable,116);assert.equal(u.momentumCoverage.native+u.momentumCoverage.provisional,0);assert.equal(u.changes.length,0);assert.ok(u.rows.every(r=>r.basis==="UNAVAILABLE"));});
test("prior session does not count as current price coverage",()=>{const u=dailyUniverse({}, {session:"2026-12-04",rows:BULK_SYMBOLS.map(symbol=>({symbol,session:"2026-12-04",status:"COMPLETED_CLOSE",close:100}))},now);assert.equal(u.coverage.prices,0);});

import {bulkSessions} from "../collectors/massive-bulk-market.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
test("XL current native history and guarded projected history remain separate; bad overlap fails closed",()=>{
 const sessions=bulkSessions(now,15),old=sessions[1],dates:string[]=[];
 for(let t=Date.parse(old);dates.length<1005;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)dates.unshift(d);}
 const closes=dates.map((d,i)=>({date:d,close:100+Math.sin(i/4)*2}));
 const fresh=103;
 const raw=(symbol:string,current:boolean)=>({provider:"Twelve Data",retrievedAt:current?now.toISOString():"2026-12-05T01:00:00Z",payload:{status:"ok",meta:{symbol,interval:"1day",currency:"USD",type:"ETF",exchange_timezone:"America/New_York",mic_code:"ARCX"},values:[...closes,...(current?[{date:session,close:fresh}]:[])].map(p=>({datetime:p.date,open:p.close,high:p.close+1,low:p.close-1,close:p.close,volume:10000}))}});
 const points=sessions.slice(0,6).reverse().map(date=>({date,close:date===session?fresh:closes.find(x=>x.date===date)!.close}));
 const grouped=(symbol:string,bridgeCloses=points)=>({symbol,session,status:"COMPLETED_CLOSE",source:"Massive grouped daily · unadjusted price",close:fresh,bridgeCloses});
 const histories={XLK:raw("XLK",true),XLP:raw("XLP",false),XLY:raw("XLY",false)};
 const before=JSON.stringify(histories);
 const bulk={session,sessions:sessions.slice(0,6),bridgeSessions:sessions,source:"Massive grouped daily · unadjusted price",rows:[grouped("XLK"),grouped("XLP"),grouped("XLY",points.map(p=>p.date===old?{...p,close:p.close*2}:p))]};
 const u=dailyUniverse(histories,bulk,now);
 assert.equal(u.rows.find(r=>r.symbol==="XLK")?.basis,"NATIVE_HISTORY");
 assert.equal(u.rows.find(r=>r.symbol==="XLP")?.basis,"PROVISIONAL_CLOSE_BRIDGE");
 assert.equal(u.rows.find(r=>r.symbol==="XLY")?.basis,"UNAVAILABLE");
 assert.equal(u.coverage.native,1);assert.equal(u.coverage.projected,1);assert.equal(u.coverage.nativeAllFour,1);
 const n=u.rows.find(r=>r.symbol==="XLK")!,p=u.rows.find(r=>r.symbol==="XLP")!,bad=u.rows.find(r=>r.symbol==="XLY")!;
 assert.equal(n.bands.length,4);assert.ok(n.higherBands.some(b=>b.frame==="W"&&b.period===20&&b.warmup==="READY"&&b.anchorDay<session));
 assert.ok(p.higherBands.some(b=>b.frame==="W"&&b.period===20&&b.warmup==="READY"&&b.anchorDay<session));assert.equal(bad.higherBands.length,0);
 assert.equal(u.frameCoverage.W[20].native,1);assert.equal(u.frameCoverage.W[20].provisional,1);assert.equal(u.frameCoverage.M[200].native,0);assert.equal(u.frameCoverage.M[200].provisional,0);
 assert.ok(u.changes.filter(e=>e.symbol==="XLP").every(e=>e.basis==="PROVISIONAL_CLOSE_BRIDGE"&&["1D","1W","1D vs 1W","1D / 1W"].includes(e.frame)&&e.kind!=="HOLD"&&e.id.startsWith("PROVISIONAL|")));
 assert.ok(u.changes.some(e=>e.frame==="1D vs 1W"||e.frame==="1W"||e.frame==="1D / 1W"),"weekly attention must reach the full-universe queue");
 assert.equal(JSON.stringify(histories),before);
 for(const r of u.rows){if(r.dailyStochRsi){assert.equal(r.dailyStochRsi.asOf,session);assert.equal(r.dailyStochRsi.d,r.stochRsiD);assert.ok(r.dailyStochRsi.d!>=0&&r.dailyStochRsi.d!<=100);}else assert.equal(r.stochRsiD,null);}
 const m=u.momentumCoverage;assert.equal(m.native+m.provisional+m.unavailable,116);assert.equal(m.overbought+m.neutral+m.oversold,m.native+m.provisional);
});

import {BULK_HISTORY_ADDITIONS} from "../collectors/us-etf-history.ts";
test("expansion reserves headroom and at most one new baseline per run",()=>{
 const extra=new Set<string>(BULK_HISTORY_ADDITIONS),history=Object.fromEntries(HISTORY.filter(s=>!extra.has(s)).map(s=>[s,{}]));
 const cache={entries:{"market-pilot":{value:{history}}}};
 assert.ok(planHostedMarket(cache,now).filter(j=>j.lane==="history"&&extra.has(j.symbol)).length<=1);
 assert.equal(planHostedMarket({...cache,padding:"x".repeat(6700001)},now).filter(j=>j.lane==="history"&&extra.has(j.symbol)).length,0);
});

import {developingPeriodBands} from "../core/universe-daily.ts";
test("developing bands use latest completed daily mark, separate from confirmed anchors",()=>{
 const bars=[];for(let i=0;i<1000;i++){const t=Date.parse(session)-i*86400000;bars.unshift({time:t/1000,close:100+i/100});}
 const d=developingPeriodBands(bars,session),w=d.find(b=>b.frame==="W"&&b.period===20),m=d.find(b=>b.frame==="M"&&b.period===20);
 assert.ok(w&&m);assert.equal(w.anchorDay,session);assert.equal(m.state,"DEVELOPING_FROM_DAILY_CLOSE");assert.equal(m.warmup,"SHORT_WARMUP");
 assert.equal(developingPeriodBands(bars,"2026-12-08").length,0);
 const last=bars.at(-1)!;const next=developingPeriodBands([...bars.slice(0,-1),{...last,close:110}],session);
 assert.notEqual(next.find(b=>b.frame==="W"&&b.period===20)?.ema,w.ema);
});

import {extendedPeriodBands} from "../core/universe-daily.ts";
test("extended source-period history validates three completed closes, rejects overlap mismatch and separates developing context",()=>{
 const session="2026-12-08",now=new Date("2026-12-09T02:00:00Z"),rows=[];
 for(let i=259;i>=0;i--)rows.push([new Date(Date.parse("2026-11-30")-i*7*86400000).toISOString().slice(0,10),100]);
 const bars=["2026-11-20","2026-11-27","2026-12-04","2026-12-07"].map(day=>({time:Date.parse(day)/1000,close:100}));
 const h={symbol:"SPY",source:"twelve-data",bars} as any;
 const raw={version:1,symbol:"SPY",interval:"1week",provider:"Twelve Data",provenance:"CONNECTOR_PERIOD_CLOSE_PLUS_REFERENCE",retrievedAt:now.toISOString(),rows};
 const a=extendedPeriodBands(raw,h,session,now,101);
 assert.equal(a.sampleCount,260);assert.equal(a.anchorDay,"2026-12-04");assert.equal(a.confirmed.find(b=>b.period===50)?.warmup,"READY");assert.equal(a.developing.find(b=>b.period===50)?.anchorDay,session);
 assert.equal(extendedPeriodBands({...raw,rows:rows.map((r,i)=>i===259?[r[0],110]:r)},h,session,now).confirmed.length,0);
 assert.equal(extendedPeriodBands({...raw,symbol:"QQQ"},h,session,now).confirmed.length,0);
 const rolled=extendedPeriodBands({...raw,rows:rows.slice(0,-1)}, {...h,bars:[{time:Date.parse("2026-11-13")/1000,close:100},...bars]},session,now);
 assert.equal(rolled.sampleCount,260);assert.equal(rolled.anchorDay,"2026-12-04");
 assert.equal(extendedPeriodBands({...raw,rows:[...rows,["2026-12-07",100]]},h,session,now).confirmed.length,0);
});

import {scannerConvergence} from "../core/universe-daily.ts";
import {calculateEmaBand} from "../core/ema-sd-levels.ts";
test("3N scanner convergence is separate from strict 5N qualification and fails near boundaries",()=>{
 for(const [period,width] of [[20,1],[50,1],[100,.5],[200,.25]]){
  const history=Array.from({length:5*period+5},(_,i)=>100+Math.sin(i*2*Math.PI/period)*5);
  const short=history.slice(-3*period),strict=calculateEmaBand(short,period,width)!;
  assert.equal(strict.status,"SHORT_WARMUP");
  const tested=scannerConvergence(short,period,width,140);
  assert.equal(tested.state,"STABLE");
  assert.equal(tested.nearBoundary,false);
  assert.equal(scannerConvergence(short,period,width,strict.upper).nearBoundary,true);
  assert.equal(scannerConvergence(short.slice(1),period,width,140).state,"LIMITED_HISTORY");
  assert.equal(calculateEmaBand(history,period,width)!.status,"READY");
  const full=scannerConvergence(history,period,width,140);
  assert.equal(full.state,"STABLE");
  assert.ok(full.deltaPct!==null&&full.deltaPct<=.1);
  const discontinuous=[...Array(period).fill(500),...Array(2*period).fill(100)];
  assert.equal(scannerConvergence(discontinuous,period,width,140).state,"SEED_SENSITIVE");
 }
});
