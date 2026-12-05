import {attachCalendarValues} from "./calendar-values.js";
import {mergeCalendarBootstrap} from "./calendar-bootstrap.js";
import {mergeCreatorFeed,mergeCreatorDossiers} from "./shared-creator-feed.js";
import {readReportIndex,reviewQueue} from "./research-report-index.js";
import {hostedEdition} from "./hosted-edition.js";
import {PROJECT,PUBLIC_KEY} from "./hosted-config.js";
const headers={apikey:PUBLIC_KEY};
async function read(path){
 const r=await fetch(PROJECT+path,{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Research read rejected");
 const stream=r.body?.getReader();if(!stream)throw Error("Missing response");
 let count=0,text="";const decoder=new TextDecoder();
 try{while(true){const c=await stream.read();if(c.done)break;count+=c.value.length;if(count>4000000)throw Error("Response exceeds bound");text+=decoder.decode(c.value,{stream:true});}return JSON.parse(text+decoder.decode());}
 finally{await stream.cancel().catch(()=>{});}
}
const display=(path)=>read("/rest/v1/pareto_research_display?"+path);
const safe=async(p)=>{try{return await p;}catch{return null;}};
export function assembleResearch(base,context,reportRows,creators,dossiers,now=new Date()){
 const items=new Map((Array.isArray(context)?context:[]).map(r=>[r.key,r.payload]));
 const c=items.get("context")??{};
 const s={...base,publicResearch:true};
 for(const key of ["generatedAt","expectedSession","macro","calendar","fundamentals","intelligence","official","earningsArchive"])if(c[key]!=null)s[key]=c[key];
 const edition=hostedEdition(items.has("edition")?[items.get("edition")]:[],now);
 const thesis=items.get("thesis")??null;
 let reports=[],status="UNAVAILABLE",rejected=0,failedLanes=[];
 if(Array.isArray(reportRows)){
  const batches=reportRows.every(r=>r&&Object.hasOwn(r,"lane")&&Object.hasOwn(r,"rows"))?reportRows:[{lane:"ALL",rows:reportRows}];
  const seen=new Set();
  for(const batch of batches){
   if(!Array.isArray(batch.rows)){failedLanes.push(batch.lane);continue;}
   for(const row of batch.rows)try{
    const r=readReportIndex([{...row.payload,body:row.body}],+now,true)[0];
    if(seen.has(r.marker))throw Error("Duplicate marker");
    seen.add(r.marker);reports.push(r);
   }catch{rejected++;}
  }
  reports.sort((a,b)=>b.report_day.localeCompare(a.report_day)||b.marker.localeCompare(a.marker));
  status=failedLanes.length===batches.length?"UNAVAILABLE":rejected||failedLanes.length?"PARTIAL":"CONNECTED";
 }
 if(Array.isArray(s.macro?.metrics)){
  const metrics=s.macro.metrics,recovered=metrics.filter(m=>Number.isFinite(m.value)).length,lagged=metrics.filter(m=>Number.isFinite(m.value)&&m.status==="STALE_OR_LAGGED").length;
  s.macro={...s.macro,coverage:{total:metrics.length,available:recovered-lagged,recovered,lagged,missing:metrics.length-recovered}};
 }
 const withCreators=mergeCreatorFeed(s,Array.isArray(creators)&&creators.length===1?creators[0]:null,+now);
 const enriched=Array.isArray(dossiers)?mergeCreatorDossiers(withCreators,dossiers,+now):{...withCreators,creatorDossierStatus:"UNAVAILABLE"};
 return {...enriched,...(edition??{}),calendar:attachCalendarValues(mergeCalendarBootstrap(enriched.calendar,+now),enriched.macro,[],[],+now,Number.isFinite(Date.parse(enriched.generatedAt))?Date.parse(enriched.generatedAt):+now),thesisMemory:thesis,researchVault:{status,reports,rejected,failedLanes,reviews:reviewQueue(reports,s,+now)},hostedNotice:"Research desk · no sign-in required. Source dates and evidence status retained. Restricted provider feeds and account data are not included."};
}
window.paretoReadSnapshot=async()=>{
 const base=await fetch("./api/snapshot.json",{cache:"no-store"});if(!base.ok)throw Error("Base schema unavailable");
 const [s,context,reports,creators,dossiers]=await Promise.all([base.json(),safe(display("select=key,payload&key=in.(context,thesis,edition)")),Promise.all(["MACRO","INVESTIGATION","EVENTS","AI16","CREATOR"].map(async lane=>({lane,rows:await safe(display("select=key,payload,body&key=like.report:*&payload->>lane=eq."+lane+"&order=payload->>report_day.desc,payload->>marker.desc&limit=5"))}))),safe(read("/rest/v1/pareto_public_creator_feed?select=refreshed_at,records&singleton=eq.true")),safe(read("/rest/v1/pareto_public_creator_dossiers?select=video_id,publisher,published_at,reviewed_at,rows,quality&order=reviewed_at.desc&limit=100"))]);
 return assembleResearch(s,context,reports,creators,dossiers);
};
