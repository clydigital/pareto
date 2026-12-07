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

test("Compass exposes matching private drafts without promoting bias weights",async()=>{
 const now=Date.now(),m=readModel({},new Date(now)),nodes=new Map<string,any>();
 const document={getElementById(id:string){if(!nodes.has(id))nodes.set(id,{innerHTML:"",textContent:"",value:"",open:false,classList:{remove(){},toggle(){}},addEventListener(){},close(){this.open=false;},showModal(){this.open=true;}});return nodes.get(id);},addEventListener(){},body:{classList:{toggle(){},contains(){return false;}}}};
 const review={kind:"MARKET",instrument:"NDX",horizon:"1–5 sessions",stance:"CAUTION",confidence:"LOW",observation:"Fixture observation",thesis:"Fixture thesis <unsafe>",countercase:"Fixture countercase",trigger:"Fixture test",limitations:"Fixture limitation",report_url:"https://docs.google.com/document/d/fixture_123456/edit",asOf:new Date(now-60000).toISOString(),reviewBy:new Date(now+86400000).toISOString(),status:"DRAFT",technical:{label:"Fixture EMA context"}};
 const context={document,window:{addEventListener(){}},location:{hash:""},localStorage:{getItem(){return "[]";}},fetch:async()=>({ok:true,json:async()=>m}),fixture:m,review};
 const code=(await readFile("web/app.js","utf8")).replace(/render\(\);refresh\(\);\s*$/,"");
 const result=runInNewContext(code+`
 snapshot=fixture;
 const publicView=v05Compass();
 snapshot={...fixture,researchVault:{status:"CONNECTED",reviews:[review]}};
 const privateView=v05Compass(),ndx=snapshot.biases.find(b=>b.id==="NDX"),short=ndx.horizons.find(h=>h.id==="SHORT");
 biasDetail("NDX");const drawer=$("detail").innerHTML;
 const matching=compassReview(ndx,short),wrongHorizon=compassReview(ndx,ndx.horizons.find(h=>h.id==="LONG")),approved=compassReview(ndx,{...short,status:"CURRENT"}),expired=compassReview(ndx,short,Date.parse(review.reviewBy)+1);
 snapshot.researchVault.status="UNAVAILABLE";const disconnected=compassReview(ndx,short);
 ({publicView,privateView,drawer,matching,wrongHorizon,approved,expired,disconnected,count:snapshot.researchCoverage.current})
 `,context);
 assert.doesNotMatch(result.publicView,/Fixture thesis|— · CAUTION/);
 assert.match(result.privateView,/— · CAUTION/);
 assert.match(result.privateView,/0 \/ 18 approved current assessments · 1 current qualitative reviews/);
 assert.match(result.drawer,/Fixture thesis &lt;unsafe&gt;/);
 assert.match(result.drawer,/Fixture countercase/);
 assert.match(result.drawer,/Read source report/);
 assert.match(result.drawer,/not an approved market bias/);
 assert.equal(result.matching.due,false);assert.equal(result.wrongHorizon,null);assert.equal(result.approved,null);assert.equal(result.expired.due,true);assert.equal(result.disconnected,null);assert.equal(result.count,0);
});

import {bulkMarketActivation} from "../runtime/credentials.ts";
test("Massive activation independent of Twelve and explicit opt-in",()=>{const env={MASSIVE_API_KEY:"fixture",PARETO_BULK_MARKET:"yes",PARETO_MARKET_APPROVED:"yes"};assert.equal(marketActivation(env).eligible,false);assert.equal(bulkMarketActivation(env).eligible,true);assert.equal(bulkMarketActivation({...env,PARETO_BULK_MARKET:"no"}).eligible,false);assert.equal(bulkMarketActivation({...env,MASSIVE_API_KEY:""}).status,"NO_CREDENTIAL");assert.ok(!JSON.stringify(bulkMarketActivation(env)).includes("fixture"));});

test("source report drawer can open horizon evidence outside rolling report list",async()=>{const m=readModel({},new Date()),nodes=new Map<string,any>();const document={getElementById(id:string){if(!nodes.has(id))nodes.set(id,{innerHTML:"",textContent:"",value:"",open:false,classList:{remove(){},toggle(){}},addEventListener(){},close(){},showModal(){this.open=true;}});return nodes.get(id);},addEventListener(){},body:{classList:{toggle(){},contains(){return false;}}}};const context={document,window:{addEventListener(){}},location:{hash:""},localStorage:{getItem(){return "[]";}},fetch:async()=>({ok:true,json:async()=>m}),fixture:m};const code=(await readFile("web/app.js","utf8")).replace(/render\(\);refresh\(\);\s*$/,"");const out=runInNewContext(code+`snapshot={...fixture,researchVault:{reports:[],reviewArchive:[{marker:"old-horizon",title:"Older source",lane:"INVESTIGATION",report_day:"2026-12-01",status:"PARTIAL",summary:"Retained evidence",limitations:"Dated",body:"Older review body"}]}};reportDetail("old-horizon");$("detail").innerHTML`,context);assert.match(out,/Older review body/);});

test("Compass quote rendering prefers fresh exact, then fresh labelled broker, never stale change",async()=>{
 const now=Date.parse("2026-12-07T06:00:00Z"),src=await readFile("web/app.js","utf8");
 const start=src.indexOf("function compassPrice("),end=src.indexOf("\nfunction biasCards(",start);
 const q={id:"XAUUSD",symbol:"XAU/USD",price:3790,precision:2,unit:"USD / troy oz",provider:"Twelve Data",status:"RECENT",observedAt:"2026-12-07T05:30:00Z",changePct:1.11};
 const broker={symbol:"XAUUSD",label:"Gold / USD (OTC)",mid:3754,at:"2026-12-07T05:59:00Z",status:"INDICATIVE",change:-1.2};
 const context={now,q,broker,snapshot:{compassQuotes:[q],biquoteQuotes:{status:"READABLE",quotes:[broker]}},esc:String,pct:(x:unknown)=>Number.isFinite(x)?String(x)+"%":"—",tone:()=>"muted",current:(r:any)=>r.price,change:()=>0,quoteStatus:()=>"Historical close",quoteTime:()=>"2026-12-04",fmt:String,brokerSymbol:(id:string)=>id==="SPX"?"US500":id==="NDX"?"USTEC":id,brokerValue:String};
 const out=runInNewContext(src.slice(start,end)+`
 const gold={id:"XAUUSD",proxy:"GLD"};
 const freshBroker=compassPrice(gold,null,now);
 snapshot.compassQuotes=[{...q,observedAt:"2026-12-07T05:59:00Z"}];
 const direct=compassPrice(gold,null,now);
 snapshot.compassQuotes=[q];snapshot.biquoteQuotes.status="RETAINED";
 const retained=compassPrice(gold,null,now);
 snapshot.compassQuotes=[];snapshot.biquoteQuotes={status:"READABLE",quotes:[{...broker,symbol:"US500",label:"S&P 500 CFD"}]};
 const cfd=compassPrice({id:"SPX",proxy:"SPY"},{price:730},now);
 snapshot.biquoteQuotes.quotes[0].at="2026-12-07T05:30:00Z";
 const proxy=compassPrice({id:"SPX",proxy:"SPY"},{price:730},now);
 ({freshBroker,direct,retained,cfd,proxy})
 `,context);
 assert.match(out.freshBroker,/Gold \/ USD \(OTC\).*Biquote.*INDICATIVE/);
 assert.doesNotMatch(out.freshBroker,/Twelve Data/);
 assert.match(out.direct,/Twelve Data.*RECENT/);
 assert.match(out.retained,/RETAINED/);assert.doesNotMatch(out.retained,/-1\.2%/);
 assert.match(out.cfd,/S&P 500 CFD.*Biquote/);assert.match(out.cfd,/Separate reference: SPY proxy/);
 assert.match(out.proxy,/SPY proxy/);assert.doesNotMatch(out.proxy,/S&P 500 CFD/);
});
