import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const sql=readFileSync(new URL("../storage/quant-review-vault.sql",import.meta.url),"utf8");
const market=readFileSync(new URL("../web/owner-market.js",import.meta.url),"utf8");
test("manual vault hides receipts without owner session and displays dated reviews on session mismatch",()=>{
 const code=app.slice(app.indexOf("function manualQuantVaultPanel(){"),app.indexOf("function quantPage(){"));
 const record={study_id:"QUANT-TEST-v1",review_key:"r1",title:"Private evidence",stage:"MEASURED_UNQUALIFIED",recorded_at:"2026-12-10T00:00:00Z",evidence_date:"2026-12-09",protocol_version:"v1",sample_min:9,gates:{},summary:"SECRET RECEIPT",blockers:["Small sample"],receipt_url:"https://docs.google.com/document/d/example/edit"};
 const render=(snapshot:unknown)=>runInNewContext(code+"\nmanualQuantVaultPanel()",{snapshot,esc:(x:unknown)=>String(x).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;"),card:(a:string,b:string)=>a+b,empty:String,table:()=>"<table/>"});
 assert.doesNotMatch(render({marketAccess:"SIGNED_OUT",quantVaultAccess:"OWNER",quantVault:[record]}),/SECRET RECEIPT/);
 assert.doesNotMatch(render({marketAccess:"CONNECTED",quantVault:[record]}),/SECRET RECEIPT/);
 assert.match(render({marketAccess:"SESSION_MISMATCH",quantVaultAccess:"OWNER",quantVault:[record]}),/SECRET RECEIPT/);
 assert.match(render({marketAccess:"CONNECTED",quantVaultAccess:"OWNER",quantVault:[record]}),/0 validated/);
 assert.doesNotMatch(render({marketAccess:"CONNECTED",quantVaultAccess:"OWNER",quantVault:[{...record,receipt_url:"javascript:alert(1)"}]}),/javascript:/);
 assert.match(render({marketAccess:"CONNECTED",quantVaultAccess:"OWNER",quantVault:null}),/Vault read unavailable/);
});
test("manual qualification schema retains owner read-only access and rejects incomplete validation",()=>{
 assert.match(sql,/enable row level security/);
 assert.match(sql,/revoke all on public\.pareto_quant_review_vault from public,anon,authenticated,service_role/);
 assert.match(sql,/grant select on public\.pareto_quant_review_vault to authenticated/);
 assert.match(sql,/sample_min>=30/);
 assert.match(sql,/"manual_review":true/);
 assert.match(sql,/cardinality\(blockers\)=0/);
 assert.match(market,/readManualQuantVault\(t\)/);
 assert.doesNotMatch(market,/pareto_quant_review_vault[^\n]*method:"POST"/);
});
