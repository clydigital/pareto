import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const registry=readFileSync(new URL("../docs/PARETO_QUANT_STUDY_REGISTRY.md",import.meta.url),"utf8");
const contract=readFileSync(new URL("../docs/PARETO_SCHEDULED_EVIDENCE_CONTRACT.md",import.meta.url),"utf8");
const ids=["QUANT-RETRO-CAPITULATION-QQQ-v1","QUANT-RETRO-CREDIT-EQUITY-v1","QUANT-RETRO-DOLLAR-STREAK-v1","QUANT-RETRO-PRODUCTIVITY-TIGHTENING-v1","QUANT-RETRO-SECTOR-LEADERSHIP-REBOUND-v1","QUANT-RETRO-SECTOR-CREDIT-REBOUND-HYG-LQD-v1"];
test("retrospective registry renders six documented research protocols and no invented outcomes",()=>{
 const code=app.slice(app.indexOf("function registeredQuantStudiesPanel(){"),app.indexOf("function quantPage(){"));
 const rendered=runInNewContext(code+"\nregisteredQuantStudiesPanel()",{
  esc:String,card:(title:string,body:string,note:string)=>title+body+note,
  table:(headers:string[],rows:string[][])=>headers.join("|")+rows.map(r=>r.join("|")).join("\n")
 });
 for(const id of ids){assert.equal(rendered.split(id).length,2);assert.ok(registry.includes(id));}
 assert.match(rendered,/6 registered protocols/);
 assert.match(rendered,/Registration is not execution or validation/);
 assert.match(rendered,/dated Investigation reports/);
 assert.doesNotMatch(rendered,/win rate|qualified signal|historical return:|probability:|data:image/);
 assert.match(rendered,/rel="noopener noreferrer"/);
});
test("existing Quant readiness stays independent, with existing Investigation report path and bounded review",()=>{
 assert.ok(app.includes('function quantPage(){return quantReadinessPanel()+registeredQuantStudiesPanel()+reportIndex(["INVESTIGATION"],true)'));
 assert.ok(contract.includes("PARETO_QUANT_STUDY_REGISTRY.md"));
 assert.match(contract,/retrospective protocols never change the frozen forward study/);
 assert.match(registry,/No new scheduler/);
 assert.match(registry,/REGISTERED_NOT_TESTED/);
 assert.match(registry,/SMALL_SAMPLE/);
});
