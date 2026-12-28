import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {BULK_SYMBOLS,STYLE_PAIRS,bulkSessions,retainedBulkSessions,readBulkMarket,collectBulkMarket,parseGroupedDay} from "../collectors/massive-bulk-market.ts";

const now=new Date("2026-12-28T06:00:00Z"),dates=retainedBulkSessions(now);
const added=["MDY","IJR","IWO","IWN","IWC","KRE","IWD","IWF","QUAL","USMV","MTUM"];
const cache=(n:number)=>({version:1,entries:{"bulk-market":{value:{days:Object.fromEntries(dates.slice(0,n).map((session,i)=>[session,{
 session,retrievedAt:now.toISOString(),closes:{SPY:200-i,IWM:100-i,MDY:160,IJR:110-i,IWO:120+i,IWN:120,IWC:60,KRE:52}
}]))}}}});
const read=(n:number)=>readBulkMarket(cache(n),now);
const near=(a:number|null,b:number)=>assert.ok(a!==null&&Math.abs(a-b)<1e-10);

test("new funds use only the grouped response and never cause a history or repair request",async()=>{
 const session=dates[0],t=Date.parse(session+"T18:00:00Z");
 const results=added.map(T=>({T,t,c:100,o:99,h:102,l:98}));
 const d=parseGroupedDay({status:"OK",adjusted:false,results},session,now);
 assert.deepEqual(Object.keys(d.closes),added);
 assert.equal(d.ohlc,undefined);
 assert.ok(added.every(s=>!BULK_SYMBOLS.includes(s)));
 const c=cache(6);
 for(const row of Object.values(c.entries["bulk-market"].value.days))row.closes=Object.fromEntries(BULK_SYMBOLS.map(s=>[s,100])) as typeof row.closes;
 const env={PARETO_MARKET_APPROVED:"yes",PARETO_BULK_MARKET:"yes",MASSIVE_API_KEY:"fixture"};
 let requests=0;
 const transport=async()=>{requests++;return Response.json({status:"OK",adjusted:false,results})};
 assert.equal((await collectBulkMarket(c,env,transport,()=>now)).status,"NOT_DUE");
 assert.equal(requests,0);
 delete c.entries["bulk-market"].value.days[session];
 const next=await collectBulkMarket(c,env,transport,()=>now);
 assert.equal(requests,1);
 assert.equal(next.status,"ACQUIRED");
 assert.equal(readBulkMarket(next.cache,now).rows.find(r=>r.symbol==="IJR")?.close,100);
});

test("six ratios use matched price returns, not percentage-point differences",()=>{
 const b=read(6);
 assert.deepEqual(b.sessions,["2026-12-24","2026-12-23","2026-12-22","2026-12-21","2026-12-18","2026-12-17"]);
 assert.deepEqual(b.sizeRotation.rows.map(r=>r.pair),["IWM/SPY","MDY/SPY","IJR/IWM","IWO/IWN","IWC/IWM","KRE/SPY"]);
 for(const r of b.sizeRotation.rows){
  const [a,d]=r.pair.split("/").map(sym=>b.rows.find(q=>q.symbol===sym)!);
  for(const n of [1,3,5] as const)near(r.returns[n],100*((100+a.returns[n])/(100+d.returns[n])-1));
 }
 near(b.sizeRotation.rows[0].returns[5],100*((100/200)/(95/195)-1));
 assert.equal(read(5).sizeRotation.rows[0].returns[5],null);
 assert.equal(read(1).sizeRotation.rows[0].returns[1],null);
});

test("EMA warm-up uses the full contiguous retained series, oldest to newest",()=>{
 const row=(n:number)=>read(n).sizeRotation.rows[0];
 assert.equal(row(19).ema[20],null);
 assert.equal(row(49).ema[50],null);
 for(const n of [20,50] as const){
  const ratios=dates.slice(0,65).map((_,i)=>(100-i)/(200-i)).reverse();
  const expected=ratios.slice(1).reduce((v,p)=>p*2/(n+1)+v*(n-1)/(n+1),ratios[0]);
  near(row(65).ema[n],expected);
  assert.ok(row(n).ema[n]!>0);
 }
});

test("a missing or invalid leg breaks the window without borrowing an older observation",()=>{
 const c=cache(50),days=c.entries["bulk-market"].value.days;
 days[dates[2]].closes.IWM=0;
 const b=readBulkMarket(c,now);
 const r=b.sizeRotation.rows[0];
 assert.equal(r.matched,2);assert.ok(r.returns[1]!>0);
 assert.equal(r.returns[3],null);assert.equal(r.returns[5],null);
 assert.deepEqual(r.ema,{20:null,50:null});
 assert.ok(b.sizeRotation.rows[1].ema[50]!>0);
 delete days[dates[0]];
 const stale=readBulkMarket(c,now).sizeRotation;
 assert.ok(stale.rows.every(r=>r.matched===0&&r.ratio===null&&r.returns[1]===null));
});

const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const slice=(start:string,end:string)=>app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)));
const ui=slice("const esc=","const groups=")+slice("const fmt=","const empty=")+
 slice("function xlSigned(","\n")+slice("function xlChart(","// Relative sentiment")+
 slice("let marketWindow=3","function marketBreadthModel(")+slice("const moverGroups=","function overviewMarketStrip(");
const render=(bulkMarket:any,overrides={},group="Size")=>runInNewContext(ui+'moverGroup=group;moverWindow=5;marketMoversCard(s)',{
 group,
 s:{expectedSession:dates[0],publicResearch:true,privateMarket:{revision:1},bulkMarket,...overrides}
});
test("the small-cap tab ranks matched ETF returns and labels the ratio EMA warm-up",()=>{
 const html=render(read(20));
 assert.match(html,/data-movergroup="Size">Small caps/);
 assert.equal((html.match(/class="xl-bar-row"/g)??[]).length,8);
 assert.match(html,/IWM\/SPY.*20 closes/);
 assert.doesNotMatch(html,/NaN|Infinity|undefined/);
 const old=read(6);
 assert.match(render({...old,sizeRotation:undefined}),/IWM\/SPY.*\+2.63%.*Awaiting refresh/);
 assert.doesNotMatch(render(read(5)),/class="xl-bar-row"/);
});
test("protected data and stale, duplicate or inconsistent observations cannot generate a signal",()=>{
 const b=read(50);
 assert.doesNotMatch(render(b,{privateMarket:null}),/IWM\/SPY|class="xl-bar-row"/);
 assert.doesNotMatch(render(b,{expectedSession:"2026-12-28"}),/IWM\/SPY|class="xl-bar-row"/);
 const iwm=b.rows.find(r=>r.symbol==="IWM")!;
 for(const bad of [{...iwm,session:dates[1]},{...iwm,source:"other"},iwm]){
  const html=render({...b,rows:[...b.rows,bad]});
  assert.match(html,/IWM\/SPY.*No matched close/);
  assert.doesNotMatch(html,/data-instrument="IWM"/);
 }
 const r=b.sizeRotation.rows[0];
 r.ratio=0.4;
 assert.match(render(b),/IWM\/SPY.*No matched close/);
});

const styles=(n:number)=>{
 const c=cache(n);
 for(const [i,day] of Object.values(c.entries["bulk-market"].value.days).entries()){
  Object.assign(day.closes,{IWD:90+i,IWF:80-i,QUAL:75+i,USMV:50,MTUM:250-i,RSP:180-i,MAGS:60+i});
 }
 return c;
};
test("style returns keep value first and use the same matched close grid as size",()=>{
 const b=readBulkMarket(styles(65),now);
 const rows=b.styleRotation.rows;
 assert.deepEqual(rows.map(r=>r.pair),["IWD/IWF","IWN/IWO","QUAL/SPY","USMV/SPY","MTUM/SPY","RSP/SPY","MAGS/RSP"]);
 assert.equal(STYLE_PAIRS.length,7);
 for(const r of rows){
  const [a,d]=r.pair.split("/").map(sym=>b.rows.find(q=>q.symbol===sym)!);
  for(const n of [1,3,5] as const)near(r.returns[n],100*((100+a.returns[n])/(100+d.returns[n])-1));
 }
 const inverse=b.sizeRotation.rows.find(r=>r.pair==="IWO/IWN")!;
 near(rows[1].returns[5],100*(1/(1+inverse.returns[5]!/100)-1));
 const values=dates.map((_,i)=>(90+i)/(80-i)).reverse();
 for(const n of [20,50] as const){
  near(rows[0].ema[n],values.slice(1).reduce((v,p)=>v+2/(n+1)*(p-v),values[0]));
  assert.equal(readBulkMarket(styles(n-1),now).styleRotation.rows[0].ema[n],null);
 }
});
test("a missing style leg invalidates only the affected windows and never creates a stale EMA",()=>{
 const c=styles(50);
 const days=c.entries["bulk-market"].value.days;
 Object.assign(days[dates[2]].closes,{IWF:0});
 const b=readBulkMarket(c,now);
 const r=b.styleRotation.rows[0];
 assert.equal(r.matched,2);
 assert.ok(Number.isFinite(r.returns[1]));
 assert.equal(r.returns[3],null);
 assert.equal(r.returns[5],null);
 assert.deepEqual(r.ema,{20:null,50:null});
 assert.ok(b.styleRotation.rows[1].ema[50]!>0);
 delete days[dates[0]];
 assert.ok(readBulkMarket(c,now).styleRotation.rows.every(r=>r.ratio===null&&r.matched===0));
});
test("Styles preserves the owner gate, reports partial coverage and rejects inconsistent returns",()=>{
 const b=readBulkMarket(styles(20),now);
 const view=(x:any,overrides={})=>render(x,overrides,"Styles");
 const html=view(b);
 assert.match(html,/data-movergroup="Styles">Styles/);
 assert.match(html,/IWD\/IWF.*20 closes/);
 assert.equal((html.match(/class="xl-bar-row"/g)??[]).length,10);
 assert.doesNotMatch(html,/NaN|Infinity|undefined/);
 assert.doesNotMatch(view(b,{privateMarket:null}),/IWD\/IWF|class="xl-bar-row"/);
 assert.doesNotMatch(view(b,{expectedSession:"2026-12-28"}),/IWD\/IWF|class="xl-bar-row"/);
 assert.match(view({...b,styleRotation:undefined}),/IWD\/IWF.*Awaiting refresh/);
 assert.match(view(read(6)),/IWD\/IWF.*No matched close/);
 b.styleRotation.rows[0].returns[5]=999;
 assert.doesNotMatch(view(b),/999\.00%/);
 const dup=b.rows.find(r=>r.symbol==="IWD")!;
 assert.match(view({...b,rows:[...b.rows,dup]}),/IWD\/IWF.*No matched close/);
});

test("private 250-session history warms the six ratios without changing core retention",()=>{
 const c:any=cache(20),all=[...dates];
 for(let i=65;all.length<250;i++){
  const d=new Date(Date.parse(dates[0])-i*86400000),key=d.toISOString().slice(0,10);
  if(key>=dates.at(-1)!||[0,6].includes(d.getUTCDay())||["2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25","2026-06-19","2026-07-03","2026-09-07"].includes(key))continue;
  all.push(key);
 }
 assert.equal(all.at(-1),"2025-12-29");
 const closes=Object.fromEntries(all.map((d,i)=>[d,{SPY:200-i/2,IWM:100-i/4,MDY:160,IJR:110,IWO:120,IWN:120,IWC:60,KRE:52}]));
 c.sizeBackfill={provider:"Massive",adjusted:false,retrievedAt:now.toISOString(),closes};
 const b=readBulkMarket(c,now);
 assert.ok(b.sizeRotation.rows.every(r=>r.matched===250&&r.ema[50]!>0));
 assert.equal(b.retainedSessions,20);
 assert.equal(b.rows.find(r=>r.symbol==="IWM")!.close,100);
 assert.equal(b.rows.find(r=>r.symbol==="KRE")!.bridgeCloses.length,15);
 assert.match(render(b),/IWM\/SPY.*250 closes/);
 const mixed=structuredClone(c);
 delete mixed.entries["bulk-market"].value.days[dates[0]].closes.KRE;
 const fallback=readBulkMarket(mixed,now);
 assert.match(render(fallback),/KRE\/SPY.*250 closes/);
 assert.equal(fallback.rows.find(r=>r.symbol==="KRE")!.source,"Massive daily bars · unadjusted price");
 assert.doesNotMatch(render({...fallback,rows:fallback.rows.map(r=>r.symbol==="KRE"?{...r,historySource:"other"}:r)}),/KRE\/SPY.*250 closes/);
 assert.doesNotMatch(render(b,{privateMarket:null}),/IWM\/SPY/);
 delete closes[all[80]].KRE;
 assert.equal(readBulkMarket(c,now).sizeRotation.rows[5].matched,80);
 c.sizeBackfill.adjusted=true;
 assert.equal(readBulkMarket(c,now).sizeRotation.rows[0].matched,20);
});
