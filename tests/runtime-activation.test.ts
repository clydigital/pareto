import test from "node:test";import assert from "node:assert/strict";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";import {join} from "node:path";
import {runInNewContext} from "node:vm";
import {twelveKey,credentialStatus,marketActivation} from "../runtime/credentials.ts";
import {preflight} from "../runtime/preflight.ts";
import {readModel} from "../web/read-model.ts";
test("aliases accepted; conflicts fail without secret disclosure",()=>{assert.equal(twelveKey({TWELVEDATA_API_KEY:"fixture"}),"fixture");assert.equal(twelveKey({TWELVE_DATA_API_KEY:"fixture",TWELVEDATA_API_KEY:"fixture"}),"fixture");assert.throws(()=>twelveKey({TWELVE_DATA_API_KEY:"fixture-a",TWELVEDATA_API_KEY:"fixture-b"}),/Conflicting/);assert.equal(credentialStatus({TWELVEDATA_API_KEY:"fixture"}).twelveData,"PRESENT");assert.ok(!JSON.stringify(credentialStatus({TWELVEDATA_API_KEY:"fixture"})).includes("fixture"));});
test("preflight refuses repo-local storage and confirms external private directories without network",async()=>{const dir=await mkdtemp(join(tmpdir(),"pareto-ready-"));try{const a=await preflight({PARETO_MARKET_VAULT:dir,PARETO_RESEARCH_VAULT:dir,TWELVEDATA_API_KEY:"fixture"});assert.equal(a.localReady,true);assert.equal(a.collectionConfigured,true);assert.equal(a.networkVerified,false);assert.equal((await preflight({PARETO_MARKET_VAULT:process.cwd(),PARETO_RESEARCH_VAULT:dir})).localReady,false);}finally{await rm(dir,{recursive:true,force:true});}});
test("frontend rendering smoke across all pages using actual snapshot shape",async()=>{const m=readModel({},new Date("2026-12-03T10:00:00Z")),nodes=new Map<string,any>();
 const document={getElementById(id:string){if(!nodes.has(id))nodes.set(id,{innerHTML:"",textContent:"",value:"",open:false,classList:{remove(){},toggle(){}},addEventListener(){},close(){this.open=false;},showModal(){this.open=true;}});return nodes.get(id);},addEventListener(){},body:{classList:{toggle(){},contains(){return false;}}}};
 const context={document,window:{addEventListener(){}},location:{hash:""},localStorage:{getItem(){return "[]";}},fetch:async()=>({ok:true,json:async()=>m}),fixture:m};
 const code=(await readFile("web/app.js","utf8")).replace(/render\(\);refresh\(\);\s*$/,"");
 runInNewContext(code+"\nsnapshot=fixture;for(const p of pages){navigate(p.id);if(!$('content').innerHTML.includes('<h1>'))throw Error('Missing page '+p.id);} instrument('SPY');biasDetail('XAUUSD');",context);
 assert.match(nodes.get("detail").innerHTML,/Gold/);
});

test("market activation preserves explicit opt-in, detects missing or conflicting keys and never reveals credentials",()=>{
 const base={TWELVEDATA_API_KEY:"fixture-secret",PARETO_AUTO_MARKET:"yes"};
 assert.equal(marketActivation(base).eligible,false);
 const ok=marketActivation({...base,PARETO_MARKET_APPROVED:"yes"});assert.equal(ok.eligible,true);assert.equal(ok.providerEntitlement,"UNVERIFIED");assert.equal(ok.providerRequests,0);assert.ok(!JSON.stringify(ok).includes("fixture-secret"));
 assert.equal(marketActivation({PARETO_MARKET_APPROVED:"yes"}).status,"NO_CREDENTIAL");assert.equal(marketActivation({PARETO_MARKET_APPROVED:"yes"}).eligible,false);
 const conflict=marketActivation({...base,TWELVE_DATA_API_KEY:"different",PARETO_MARKET_APPROVED:"yes"});assert.equal(conflict.status,"CREDENTIAL_CONFLICT");assert.equal(conflict.eligible,false);
});
