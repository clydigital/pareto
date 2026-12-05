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
 let reports=[],status="UNAVAILABLE";
 try{if(Array.isArray(reportRows)){reports=readReportIndex(reportRows.map(r=>({...r.payload,body:r.body})),+now,true);status="CONNECTED";}}catch{}
 const withCreators=mergeCreatorFeed(s,Array.isArray(creators)&&creators.length===1?creators[0]:null,+now);
 const enriched=Array.isArray(dossiers)?mergeCreatorDossiers(withCreators,dossiers,+now):{...withCreators,creatorDossierStatus:"UNAVAILABLE"};
 return {...enriched,...(edition??{}),thesisMemory:thesis,researchVault:{status,reports,reviews:reviewQueue(reports,s,+now)},hostedNotice:"Research desk · no sign-in required. Source dates and evidence status retained. Restricted provider feeds and account data are not included."};
}
window.paretoReadSnapshot=async()=>{
 const base=await fetch("./api/snapshot.json",{cache:"no-store"});if(!base.ok)throw Error("Base schema unavailable");
 const [s,context,reports,creators,dossiers]=await Promise.all([base.json(),safe(display("select=key,payload&key=in.(context,thesis,edition)")),safe(display("select=key,payload,body&key=like.report:*&order=updated_at.desc&limit=25")),safe(read("/rest/v1/pareto_public_creator_feed?select=refreshed_at,records&singleton=eq.true")),safe(read("/rest/v1/pareto_public_creator_dossiers?select=video_id,publisher,published_at,reviewed_at,rows,quality&order=reviewed_at.desc&limit=100"))]);
 return assembleResearch(s,context,reports,creators,dossiers);
};
