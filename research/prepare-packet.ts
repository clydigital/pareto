import {appendKeylessEvidence} from "./keyless-evidence.ts";
import {priorTheses} from "./prior-theses.ts";
import {createHash} from "node:crypto";
import type {readModel} from "../web/read-model.ts";
import {validatePacket,type Source,type Measurement} from "./brain-contract.ts";
import type {Lane} from "./brain-policy.ts";
type Model=ReturnType<typeof readModel>;
export function preparePacket(model:Model,lane:Lane,now:Date,prior:unknown=[]){
 const asOf=now.toISOString(),sources:Source[]=[],measurements:Measurement[]=[],gaps:string[]=[];
 let sourceCap=90;
 const add=(s:Omit<Source,"id"|"rights">,m?:Omit<Measurement,"id"|"sourceId">)=>{
 if(sources.length>=sourceCap)return;
 const id="s-"+createHash("sha256").update(s.originalId+"|"+s.observedAt+"|"+s.url).digest("hex").slice(0,24);
 if(sources.some(v=>v.id===id))return;
 sources.push({...s,id,rights:"LOCAL_ONLY"});if(m)measurements.push({...m,id:"m-"+id,sourceId:id});
 };
 for(const m of model.macro.metrics){
 if(m.value===null||!m.url||!m.date||m.status==="STALE_OR_LAGGED"||m.status==="UNAVAILABLE")continue;
 add({originalId:"macro:"+m.id+":"+m.date,publisher:m.source,url:m.url,class:"MARKET_DATA",observedAt:asOf,retrievedAt:asOf,summary:m.label+" = "+m.value+" "+m.unit+"; period "+m.date+"; local capture by "+asOf+", not exact original release time.",primaryRegion:m.id.startsWith("JP")?"Asia":m.id.startsWith("EU")||m.id.startsWith("DE")?"Europe":"US",affectedRegions:[]},{instrument:m.id,metric:m.label,value:m.value,unit:m.unit,currency:"not applicable",period:m.date,basis:"published series definition",adjustment:"source definition",benchmark:"none",method:m.source,observedAt:asOf});
 }
 for(const q of model.compassQuotes){
 if(q.price===null||!q.observedAt||!["RECENT","LAST_SESSION"].includes(q.status))continue;
 const at=new Date(q.observedAt).toISOString();if(at>asOf)continue;
 add({originalId:"quote:"+q.provider+":"+q.symbol+":"+at,publisher:q.provider,url:q.provider==="FMP"?"https://site.financialmodelingprep.com/developer/docs":"https://twelvedata.com/docs",class:"MARKET_DATA",observedAt:at,retrievedAt:asOf,summary:q.symbol+" = "+q.price+" "+q.unit+"; "+q.status+"; provider change "+(q.changePct===null?"unknown":q.changePct+"%")+". Local capture, not original retrieval time.",primaryRegion:"Other",affectedRegions:[]});
 }
 for(const r of model.rows.filter(r=>r.status==="INDICATIVE"&&r.session&&r.sourceUrl&&r.price!==null).slice(0,25)){
 const returns=[1,3,5].filter(n=>Number.isFinite(r.returns?.[n])).map(n=>n+"D "+r.returns?.[n]+"%").join(", ");
 const ema=r.scan?.observations.filter(o=>o.warmup==="READY").map(o=>o.frame+" "+o.period+" EMA "+o.band).join("; ")??"";
 add({originalId:"history:"+r.symbol+":"+r.session,publisher:"Validated market history",url:r.sourceUrl!,class:"MARKET_DATA",observedAt:asOf,retrievedAt:asOf,summary:(r.symbol+" completed close "+r.price+" USD; session "+r.session+"; returns "+(returns||"unavailable")+"; "+ema+"; local capture, not live tape; adjustment parity unverified.").slice(0,1500),primaryRegion:"US",affectedRegions:[]});
 }
 for(const r of model.intelligence.records.slice(0,35)){
 const pub=new Date(r.publishedAt).toISOString(),ret=new Date(r.retrievedAt).toISOString();if(ret>asOf||pub>ret)continue;
 const c=r.kind==="CREATOR",vid=c?new URL(r.url).searchParams.get("v"):null;
 if(c&&(!vid||!/^[A-Za-z0-9_-]{11}$/.test(vid)))continue;
 add({originalId:c?"youtube:"+vid:"record:"+r.url,publisher:r.publisher,url:c?"https://www.youtube.com/watch?v="+vid:r.url,class:c?"CREATOR":r.kind==="X_WIRE"?"SOCIAL":r.kind==="RESEARCH"?"INTERPRETATION":"REPORTING",observedAt:pub,retrievedAt:ret,summary:(c&&r.transcriptStatus==="UNAVAILABLE"?"Metadata only; no creator argument available.":r.summary+"; Why: "+r.whyItMatters+"; Countercase: "+r.countercase+(c?"; transcript-derived summary, not raw transcript or consumption proof.":"; imported research, not independent verification.")).slice(0,1500),primaryRegion:"Other",affectedRegions:[],...(c?{creator:r.publisher,videoId:vid!,publishedAt:pub,transcriptStatus:r.transcriptStatus==="UNAVAILABLE"?"UNAVAILABLE":"PARTIAL"}:{})});
 }
 // Preserve original source budget, then admit at most five bounded local-only additions.
 sourceCap=95;appendKeylessEvidence(model,now,add,gaps);
 const rss=(model as any).industryRss;
 if(rss?.scope==="PRIVATE_DISCOVERY_ONLY"){
  const recent=Array.isArray(rss.rows)?rss.rows.length:0;
  gaps.push("Industry RSS: "+recent+" private discovery leads; review owner News view, open publisher originals, verify supplier/customer exposure and new event roots. No automatic score, price or trade impact; no headline forwarded to model.");
 }
 if(model.macro.coverage.available<model.macro.coverage.total)gaps.push("Incomplete macro coverage");
 if(model.compassQuoteCoverage.available<6)gaps.push("Incomplete compass coverage");
 if(model.coverage.available<model.coverage.total)gaps.push("Incomplete technical histories");
 if(!sources.some(s=>s.class==="CREATOR"&&s.transcriptStatus!=="UNAVAILABLE"))gaps.push("No eligible transcript-derived creator records");
 const theses=priorTheses(prior,now);
 if(!theses.length)gaps.push("Prior thesis ledger not supplied; import exact prior identities separately.");
 else gaps.push("Imported historical Bluebelly theses are unverified against the current session; reassess rather than assume validity.");
 gaps.push("All receipts remain local-only until individual source rights are reviewed.");
 return validatePacket({version:1,id:"packet-"+asOf.replace(/[^0-9]/g,""),asOf,lane,previousEditionId:null,sources,measurements,gaps,theses},now);
}
