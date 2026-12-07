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
