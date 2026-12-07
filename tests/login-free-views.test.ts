import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const build=readFileSync(new URL("../jobs/build-public-preview.ts",import.meta.url),"utf8");
const helpers=app.slice(app.indexOf("function brokerVisualCards("),app.indexOf("function brokerEvidencePanel("));
const context=vm.createContext({
 fmt:(n:number)=>n.toFixed(2),esc:(v:unknown)=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;"),windowN:5,emaFrame:"D",period:50,
 brokerValue:(v:number)=>v.toFixed(2),signedVisualScale:()=>10,signedVerticalBars:(items:unknown)=>JSON.stringify(items),
 verticalLevels:()=>"level rail",visualBandLevels:()=>[],verticalMomentum:()=>"momentum gauge"
});
vm.runInContext(helpers,context);
test("login-free broker cards accept only readable indicative observations",()=>{
 const s=vm.runInContext('brokerVisualCards([{label:"US500 CFD",symbol:"US500",status:"READABLE",result:{status:"INDICATIVE",close:7000,asOf:"2026-12-04T00:00:00Z",returns:{1:1,3:2,5:3},frames:[{frame:"D",bands:[{period:50,status:"READY",lower:6800,ema:6900,upper:7000}]}]}},{label:"Retained example",status:"RETAINED",result:{status:"INDICATIVE",close:3000,asOf:"2026-12-01"}},{label:"Invalid example",status:"READABLE",result:{status:"INDICATIVE",close:null,asOf:"2026-12-04"}}],"ema")',context);
 assert.match(s,/US500 CFD/);assert.match(s,/Broker indicative/);assert.match(s,/level rail/);assert.match(s,/momentum gauge/);assert.doesNotMatch(s,/Retained example|Invalid example/);
});
test("public matched broker cards preserve instrument identities and exact selected window",()=>{
 const s=vm.runInContext('brokerRelationshipCards([{label:"Nasdaq CFD vs S&P CFD",a:"USTEC",b:"US500",windows:[{n:5,left:2,right:-1,gap:3,asOf:"2026-12-04"}]},{label:"Unmatched",windows:[]},{label:"Wrong window",windows:[{n:1,left:1,right:0,gap:1,asOf:"2026-12-04"}]}])',context);
 assert.match(s,/\+3.00 pp/);assert.match(s,/A: USTEC · B: US500/);assert.match(s,/Broker candles/);assert.doesNotMatch(s,/Unmatched|Wrong window/);
});
test("ordinary page refresh and header no longer require owner authentication",()=>{
 assert.doesNotThrow(()=>new vm.Script(app));
 assert.doesNotMatch(app,/Public research and broker observations update without an account/);
 assert.match(app,/marketAccessLine\(snapshot,page\)/);
 assert.match(app,/Exchange closes · owner access required/);
 assert.doesNotMatch(app,/Sign in to Pareto if your session is not active/);
 assert.match(build,/Exchange data access/);
 assert.doesNotMatch(build,/html=html\.replace\('<input id="search"','<button id="auth-open"/);
});

test("exchange coverage notice is conditional and distinguishes access from a data failure",()=>{const src=app.slice(app.indexOf("let marketWindow=3"),app.indexOf("function legacyMomentumCell"))+app.slice(app.indexOf("function marketAccessLine("),app.indexOf("function render(){"));const c=vm.createContext({esc:(v:unknown)=>String(v),btn:(label:string)=>label});vm.runInContext(src,c);assert.equal(vm.runInContext('marketAccessLine({publicResearch:true,rows:[],priceCoverage:{available:0,total:39}},"intelligence")',c),"");assert.match(vm.runInContext('marketAccessLine({publicResearch:true,rows:[],expectedSession:"2026-12-04",priceCoverage:{available:0,total:39},collectionSummary:{prices:39,priceTotal:39,session:"2026-12-04"}},"markets")',c),/protected collector 39 \/ 39/);assert.match(vm.runInContext('marketAccessLine({publicResearch:true,rows:[],priceCoverage:{available:0,total:39},marketAccess:"READ_FAILED"},"ema-scanner")',c),/read failed/);assert.doesNotMatch(vm.runInContext('marketAccessLine({publicResearch:true,rows:[],priceCoverage:{available:39,total:39},privateMarket:{session:"2026-12-04",revision:19}},"markets")',c),/owner access required/);});
