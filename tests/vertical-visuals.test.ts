import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const source=app.slice(app.indexOf("function verticalLevels("),app.indexOf("function rail(r){"));
const context=vm.createContext({fmt:(n:number)=>n.toFixed(2),esc:(v:unknown)=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;"),snapshot:{expectedSession:"2026-12-04"},band:()=>({warmup:"READY",upper:110,ema:100,lower:90,anchorDay:"2026-12-04"})});
vm.runInContext(source,context);
test("vertical levels handle collisions and omit nonfinite values",()=>{
 const s=vm.runInContext('verticalLevels([{label:"Upper",value:100,kind:"upper"},{label:"Close",value:100,kind:"mark"},{label:"Lower",value:100,kind:"lower"},{label:"Bad",value:null,kind:"lower"}])',context);
 assert.match(s,/100\.00/);assert.doesNotMatch(s,/NaN|Infinity|Bad/);
 const textYs=[...s.matchAll(/<text x="47" y="([^"]+)"/g)].map(x=>Number(x[1]));assert.equal(textYs.length,3);assert.ok(textYs.every((x,i)=>i===0||x-textYs[i-1]>=23));
});
test("momentum marks exact D thresholds; no marker for missing/invalid readings",()=>{
 const m=(v:number)=>vm.runInContext('verticalMomentum({status:"INDICATIVE",d:'+v+',asOf:"2026-12-04"},"D")',context);
 assert.match(m(80),/vs-overbought/);assert.match(m(20),/vs-oversold/);assert.match(m(50),/vs-neutral/);assert.doesNotMatch(m(101),/class="vs-marker"/);
 assert.doesNotMatch(vm.runInContext('verticalMomentum(null)',context),/class="vs-marker"/);
});
test("technical ladder rejects stale close and shows exact anchor and close",()=>{
 const stale=vm.runInContext('technicalVisual({status:"INDICATIVE",session:"2026-12-03",price:105,momentum:[]})',context);
 assert.match(stale,/unavailable/);assert.doesNotMatch(stale,/105/);
 const good=vm.runInContext('technicalVisual({symbol:"SPY",status:"INDICATIVE",session:"2026-12-04",price:105,momentum:[]})',context);
 assert.match(good,/105\.00/);assert.match(good,/anchor 2026-12-04/);assert.match(good,/Upper band/);
});
test("render script parses and retains table and compass routes",()=>{
 assert.doesNotThrow(()=>new vm.Script(app));assert.match(app,/emaLayout==="Table"/);assert.match(app,/compassTechnicalVisual\(b,r\)/);assert.match(app,/archivedWatchVisual\(x.ticker\)/);
});

test("Compass uses actual current technical source rather than price-only ETF row",()=>{
 const c=vm.createContext({fmt:(n:number)=>n.toFixed(2),esc:String,snapshot:{expectedSession:"2026-12-04",publicResearch:true,privateMarket:{}},band:()=>undefined,brokerValue:(n:number)=>n.toFixed(2),brokerEntry:()=>({status:"READABLE",symbol:"US500",label:"S&P broker CFD",result:{status:"INDICATIVE",asOf:"2026-12-04T00:00:00Z",close:7000,frames:[{frame:"D",bands:[{period:50,status:"READY",lower:6800,ema:6900,upper:7100}],momentum:{status:"INDICATIVE",d:45,asOf:"2026-12-04"}}]}})});
 vm.runInContext(source,c);
 const r='{symbol:"SPY",status:"INDICATIVE",session:"2026-12-04",price:600,momentum:[]}';
 const render=()=>vm.runInContext('compassTechnicalVisual({id:"SPX"},'+r+')',c);
 assert.match(render(),/Biquote broker indicative/);assert.match(render(),/6900.00/);assert.match(render(),/45.00/);
 vm.runInContext('snapshot.universeDaily={session:"2026-12-04",rows:[{symbol:"SPY",session:"2026-12-04",basis:"NATIVE_HISTORY",technicalClose:601,bands:[{period:50,frame:"D",anchorDay:"2026-12-04",warmup:"READY",lower:580,ema:590,upper:610}],stochRsiD:42}]}',c);
 assert.match(render(),/Native history/);assert.match(render(),/590.00/);assert.doesNotMatch(render(),/6900.00/);
 vm.runInContext('snapshot.universeDaily.rows[0].basis="PROVISIONAL_CLOSE_BRIDGE";brokerEntry=()=>null',c);
 assert.match(render(),/Provisional close bridge/);
 vm.runInContext('snapshot.universeDaily.rows[0].bands[0].warmup="SHORT_WARMUP"',c);
 assert.match(render(),/short warmup/);assert.match(render(),/590.00/);
 vm.runInContext('snapshot.privateMarket=null',c);
 assert.match(render(),/unavailable/);assert.doesNotMatch(render(),/590.00/);
});

test("PowerStack uses current universe-only daily bands, including provisional coverage, and keeps owner scope",()=>{
 const session="2026-12-14",b={frame:"D",anchorDay:session,warmup:"READY",lower:90,ema:100,upper:110};
 const c=vm.createContext({fmt:(n:number)=>n.toFixed(2),esc:String,rowFor:()=>null,band:()=>undefined,snapshot:{expectedSession:session,publicResearch:true,privateMarket:{},universeDaily:{session,rows:[{symbol:"CEG",session,basis:"PROVISIONAL_CLOSE_BRIDGE",technicalClose:95,bands:[{...b,period:20},{...b,period:50}],stochRsiD:42}]}}});
 vm.runInContext(source,c);
 const render=()=>vm.runInContext('powerDailyVisual("CEG")',c);
 assert.match(render(),/20 EMA/);assert.match(render(),/50 EMA/);assert.match(render(),/Provisional close bridge/);
 vm.runInContext('snapshot.privateMarket=null',c);assert.equal(render(),"");
 vm.runInContext('snapshot.privateMarket={};snapshot.universeDaily.rows[0].session="2026-12-11"',c);assert.equal(render(),"");
});

test("shared daily contract keeps price basis, warmup and identity failures explicit on both surfaces",()=>{
 const session="2026-12-15",base={frame:"D",anchorDay:session,warmup:"READY",lower:90,ema:100,upper:110,sampleCount:300};
 const row={symbol:"AKAM",session,historySession:session,basis:"NATIVE_HISTORY",close:105,technicalClose:105,bands:[{...base,period:20},{...base,period:50}]};
 const s={expectedSession:session,publicResearch:true,privateMarket:{},universeDaily:{session,rows:[row]},bulkMarket:{session,rows:[{symbol:"AKAM",session,close:105,status:"COMPLETED_CLOSE",source:"Massive grouped daily · unadjusted price"}]}};
 const c=vm.createContext({fmt:(n:number)=>n.toFixed(2),esc:String,rowFor:()=>null,band:()=>undefined,snapshot:s});
 vm.runInContext(source,c);
 const state=()=>vm.runInContext('sharedDailyQualification(snapshot,"AKAM")',c);
 const p=()=>vm.runInContext('powerDailyVisual("AKAM")',c);
 const t=()=>vm.runInContext('technicalVisual({symbol:"AKAM"},"D",50)',c);
 assert.equal(state(),"NATIVE_READY");assert.match(p(),/snapshot checks passed/);assert.match(t(),/snapshot checks passed/);
 row.technicalClose=104.97;assert.equal(state(),"CLOSE_BASIS_MISMATCH");assert.match(p(),/Close-basis mismatch/);assert.match(t(),/Close-basis mismatch/);
 row.technicalClose=105;row.basis="PROVISIONAL_CLOSE_BRIDGE";assert.equal(state(),"PROVISIONAL_ONLY");assert.match(p(),/Provisional only/);
 row.basis="NATIVE_HISTORY";row.bands[1].sampleCount=130;assert.equal(state(),"WARMUP_OR_BAND_GAP");
 row.bands[1].sampleCount=300;s.universeDaily.rows.push({...row});assert.equal(state(),"IDENTITY_CONFLICT");
 s.universeDaily.rows.pop();s.privateMarket=null as any;assert.equal(state(),"OWNER_SCOPE");assert.equal(p(),"");
});
