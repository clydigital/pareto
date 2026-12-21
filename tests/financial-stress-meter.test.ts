import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8"),ctx=vm.createContext({esc:(v:any)=>String(v??"")});
vm.runInContext(app.slice(app.indexOf("/* Financial stress meter v1:"),app.indexOf("/* End financial stress meter v1 */")),ctx);
const now=Date.parse("2026-12-09T07:00:00Z"),at="2026-12-09T06:00:00Z";
const series=(id:string,value:number)=>({id,latest:{date:"2026-12-04",value},observations:[{date:"2026-12-04",value},{date:"2026-11-27",value:value-.2}]});
const sample={keylessMacro:{financialStress:{status:"UPDATED",successAt:at,value:{basis:"WEEKLY_CURRENT_VINTAGE",series:[series("STLFSI4",-.4),series("NFCI",-.5),series("ANFCI",.2)]}}}};
test("stress uses source zero and separate weekly direction, not blended scores",()=>{const m=ctx.financialStressModel(sample,now);assert.equal(m.main.value,-.4);assert.equal(m.label,"Below average");assert.equal(m.trend,"Rising");assert.equal(m.coverage,3);assert.equal(ctx.financialStressModel({},now).available,false);assert.equal(ctx.financialStressModel({...sample,publicResearch:true},now).coverage,0);});
test("stale, failed and missing main observations do not fabricate low stress",()=>{assert.equal(ctx.financialStressModel(sample,now+15*86400000).available,false);const f=structuredClone(sample);f.keylessMacro.financialStress.status="FAILED";assert.equal(ctx.financialStressModel(f,now).available,false);const p=structuredClone(sample);p.keylessMacro.financialStress.value.series.shift();const m=ctx.financialStressModel(p,now);assert.equal(m.coverage,2);assert.equal(m.available,false);assert.ok(!ctx.stressRail(null).includes("stress-marker"));});
test("weekly stress is not on the overview header; credit detail remains accessible",()=>{assert.doesNotMatch(app,/financialStressShortcut\(snapshot\)\+decisionGapPanel\(snapshot\)/);assert.match(app,/data-page="market-conditions" data-macroview="Financial stress"/);assert.match(app,/macroView==="Financial stress"\)return tabs\+financialStressPanel\(snapshot\)/);assert.match(app,/d\.page==="market-conditions"&&macroTabs\.includes\(d\.macroview\)/);});

test("signed-in public research shell reads only authorized owner stress projection",()=>{
 const projected={publicResearch:true,marketAccess:"CONNECTED",ownerFinancialStress:sample.keylessMacro.financialStress};
 assert.equal(ctx.financialStressModel(projected,now).main.value,-.4);
 assert.equal(ctx.financialStressModel({...projected,marketAccess:"SESSION_MISMATCH"},now).coverage,3);
 assert.equal(ctx.financialStressModel({...projected,marketAccess:"SIGNED_OUT"},now).coverage,0);
 assert.equal(ctx.financialStressModel({...projected,marketAccess:"READ_FAILED"},now).coverage,0);
 assert.equal(ctx.financialStressModel({...sample,publicResearch:true,marketAccess:"CONNECTED"},now).coverage,0);
});
