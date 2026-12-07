// Run after Pages deploy, using the exact artifact and public read contracts.
// No browser, account session, provider quote calls or private data access.
import {readFile,readdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";
const dir=resolve("dist-preview"),origin="https://clydigital.github.io/pareto/";
const sha=process.env.GITHUB_SHA??"local";
const digest=b=>createHash("sha256").update(b).digest("hex");
async function files(p=""){
 const out=[];
 for(const e of await readdir(join(dir,p),{withFileTypes:true})){
  const n=p+e.name;
  if(e.isDirectory())out.push(...await files(n+"/"));
  else if(n!==".nojekyll")out.push(n);
 }
 return out;
}
async function get(url,headers={}){
 const r=await fetch(url,{headers,redirect:"error",signal:AbortSignal.timeout(12000),cache:"no-store"});
 if(!r.ok)throw Error("HTTP "+r.status);
 const reader=r.body?.getReader();if(!reader)throw Error("Missing body");
 let size=0;const chunks=[];
 try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>4000000)throw Error("Response exceeds bound");chunks.push(v.value);}}finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(chunks);
}
const names=await files();assert.ok(names.includes("index.html")&&names.includes("api/snapshot.json")&&names.includes("hosted-reader.js"));
let verified=false;
for(let attempt=1;attempt<=5;attempt++){
 try{
  await Promise.all(names.map(async name=>{
   const u=new URL(name,origin);u.searchParams.set("release",sha);
   const [actual,expected]=await Promise.all([get(u),readFile(join(dir,name))]);
   if(digest(actual)!==digest(expected))throw Error("Artifact mismatch: "+name);
  }));
  verified=true;break;
 }catch(e){console.log("Published artifact attempt "+attempt+": "+String(e.message).slice(0,160));if(attempt<5)await new Promise(r=>setTimeout(r,8000));}
}
assert.ok(verified,"Published files do not match built artifact");
console.log(JSON.stringify({check:"DEPLOYED_ARTIFACT_HASHES",status:"PASS",files:names.length,commit:sha}));
const moduleUrl=name=>pathToFileURL(join(dir,name)).href;
globalThis.window={};
const {assembleResearch,readCollectionSummary}=await import(moduleUrl("hosted-reader.js"));
const {PROJECT,PUBLIC_KEY}=await import(moduleUrl("hosted-config.js"));
assert.equal(PROJECT,"https://qdtlrfgxpsnxajiptrno.supabase.co");
const publicRead=async path=>JSON.parse((await get(PROJECT+path,{apikey:PUBLIC_KEY})).toString("utf8"));
const base=JSON.parse(await readFile(join(dir,"api/snapshot.json"),"utf8"));
const html=await readFile(join(dir,"index.html"),"utf8");
assert.ok(html.includes("Content-Security-Policy"));
for(const [file,attribute] of [["app.js","src"],["style.css","href"],["hosted-reader.js","src"]]){
 const expected=digest(await readFile(join(dir,file))).slice(0,16);
 const versioned="./"+file+"?v="+expected;
 assert.ok(html.includes(attribute+'="'+versioned+'"'),"Missing or stale asset version: "+file);
 assert.equal(digest(await get(new URL(versioned,origin))),digest(await readFile(join(dir,file))),"Versioned asset differs: "+file);
}
console.log(JSON.stringify({check:"VERSIONED_UI_ASSETS",status:"PASS"}));
const seenModules=new Set();
async function verifyModule(name){
 if(seenModules.has(name))return;
 seenModules.add(name);
 const source=(await readFile(join(dir,name))).toString("utf8");
 for(const m of source.matchAll(/(?:\bfrom\s*|\bimport\s*)["']\.\/([A-Za-z0-9_-]+\.js)(?:\?v=([0-9a-f]{16}))?["']/g)){
  const bytes=await readFile(join(dir,m[1])),expected=digest(bytes);
  assert.equal(m[2],expected.slice(0,16),"Unversioned or stale module dependency: "+name+" -> "+m[1]);
  assert.equal(digest(await get(new URL(m[1]+"?v="+m[2],origin))),expected,"Dependency differs: "+m[1]);
  await verifyModule(m[1]);
 }
}
await verifyModule("hosted-reader.js");
assert.ok(seenModules.size>=10,"Incomplete hosted module graph");
console.log(JSON.stringify({check:"VERSIONED_MODULE_GRAPH",status:"PASS",modules:seenModules.size}));

const context=await publicRead("/rest/v1/pareto_desk_context?select=key,payload");
assert.ok(Array.isArray(context));
const c=context.find(x=>x.key==="context")?.payload;
assert.ok(c&&Array.isArray(c.macro?.metrics)&&!Object.hasOwn(c,"rows")&&!Object.hasOwn(c,"researchPacket")&&!Object.hasOwn(c,"portfolio"),"Invalid public context");
assert.ok(readCollectionSummary(c.collectionSummary),"Collection summary contract missing or invalid");
const lanes=["MACRO","INVESTIGATION","EVENTS","AI16","CREATOR"];
const reads=await Promise.allSettled(lanes.map(lane=>publicRead("/rest/v1/pareto_research_display?select=key,payload,body&key=like.report:*&payload->>lane=eq."+lane+"&order=payload->>report_day.desc,payload->>marker.desc&limit=5")));
const batches=lanes.map((lane,i)=>({lane,rows:reads[i].status==="fulfilled"&&Array.isArray(reads[i].value)?reads[i].value:null,state:reads[i].status==="fulfilled"&&Array.isArray(reads[i].value)?"READABLE":"UNAVAILABLE"}));
const [creators,creatorCards,dossiers]=await Promise.all([
 publicRead("/rest/v1/pareto_public_creator_feed?select=refreshed_at,records&singleton=eq.true"),
 publicRead("/rest/v1/pareto_creator_review_cards?select=key,payload&limit=150"),
 publicRead("/rest/v1/pareto_public_creator_dossiers?select=video_id,publisher,published_at,reviewed_at,rows,quality&order=reviewed_at.desc&limit=100")
]);
const model=assembleResearch(base,context,batches,creators,dossiers,new Date(),{},[],creatorCards,[]);
assert.ok(model.researchVault.reports.some(r=>r.lane==="CREATOR"&&r.body),"Creator reports disappeared");
assert.ok(model.intelligence.records.some(r=>r.kind==="CREATOR"&&r.transcriptStatus!=="UNAVAILABLE"),"Creator reviews disappeared");
console.log(JSON.stringify({check:"CREATOR_PUBLIC_READ",status:"PASS",reviews:model.intelligence.records.filter(r=>r.kind==="CREATOR"&&r.transcriptStatus!=="UNAVAILABLE").length}));
assert.ok(model.publicResearch&&model.collectionSummary&&Array.isArray(model.biases)&&Array.isArray(model.researchVault.reports));
console.log(JSON.stringify({check:"PUBLIC_CONTRACT",status:"PASS",revision:model.collectionSummary.revision,readableLanes:batches.filter(b=>b.state==="READABLE").length,reportCount:model.researchVault.reports.length,rejected:model.researchVault.rejected,attention:model.attentionDesk.total}));
if(batches.some(b=>b.state!=="READABLE"))console.log("::warning::Some report lanes unavailable during smoke; page render checked with partial data.");
// Run the actual deployed JS, against a minimal DOM harness. No simulated
// provider response is represented as live; no external browser needed.
const elements=new Map();
const el=id=>{if(!elements.has(id))elements.set(id,{innerHTML:"",textContent:"",value:"",open:false,classList:{toggle(){},remove(){}},addEventListener(){},close(){},showModal(){}});return elements.get(id);};
const ctx={document:{getElementById:el,addEventListener(){},body:{classList:{toggle(){},contains(){return false;}}}},window:{addEventListener(){},paretoReadSnapshot:async()=>model,paretoReadBrokerExtra:async()=>({status:"UNAVAILABLE",result:null})},location:{hash:""},localStorage:{getItem(){return "[]";},setItem(){}},fetch:async()=>{throw Error("Unexpected harness fetch");},console,innerWidth:1400};
const js=await readFile(join(dir,"app.js"),"utf8");
await runInNewContext(js+`\n(async()=>{await refresh();const checks=[['overview','Market briefing'],['creator-intelligence','Publication day · MYT'],['ema-scanner','stock-linked technicals'],['divergences','monetary relationships'],['changes','Research attention'],['thesis-monitor','Current research judgments'],['screener','Discovery tools'],['data-health','Private collection'],['power-stack','Position and valuation context'],['ideas-today','Ideas Today']];for(const [route,needle] of checks){navigate(route);if(!$('content').innerHTML.includes('<h1>')||!$('content').innerHTML.includes(needle))throw Error('Render failed: '+route);}for(const p of pages){navigate(p.id);if(!$('content').innerHTML.includes('<h1>'))throw Error('Render failed: '+p.id);}return pages.length;})()`,ctx,{timeout:20000}).then(n=>console.log(JSON.stringify({check:"DEPLOYED_RENDER_HARNESS",status:"PASS",pages:n})));
console.log("Browserless verification passed. Visual layout, browser CSP/CORS and live provider reads are outside this check.");
