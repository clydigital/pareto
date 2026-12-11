import {readIdeasToday,readHotpicksV2} from "./attention-findings.js";
import {readOptionalOwnerMarket,initOwnerMarket} from "./owner-market.js";
import {compareThesisLedger,compareReviewReports} from "./thesis-change.js";
import {attentionDesk,readAttentionArchive,storyJourneys,calendarPreparation,gapHistory,industryThesisHistory} from "./attention-findings.js";
import {readBiquoteCalendar,readBiquoteQuotes,readBiquoteTechnical,brokerResearch,readBiquoteExtra} from "./biquote-public.js";
import {attachCalendarValues} from "./calendar-values.js";
import {readProviderCalendar} from "./provider-calendar.js";
import {mergeCalendarBootstrap} from "./calendar-bootstrap.js";
import {mergeCreatorFeed,mergeRecoveredCreatorFeed,mergeScheduledCreatorReviews} from "./shared-creator-feed.js";
import {readPowerStackReview,powerResearchCoverage} from "./power-stack-review.js";
import {readReportIndex,reviewQueueState,compareReportLog,createReadCache,expectedResearchDeliveries,researchDeliveryKeys,researchDeliveryAudit} from "./research-report-index.js";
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
// Only cache previously readable, bounded research responses in this tab.
// Never persist account data or replace successful empty responses with old records.
const cachedRead=createReadCache();
// Metadata only; never turn private coverage into displayable observations.
export function readCollectionSummary(raw,now=Date.now()){
 if(!raw||raw.version!==1)return null;
 const stamp=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=now?v:null;
 const count=(v,max=1000)=>Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
 const status=(v,allowed)=>allowed.includes(v)?v:"UNVERIFIED";
 const asOf=stamp(raw.asOf),revision=count(raw.revision,1000000000),session=typeof raw.session==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(raw.session)&&Number.isFinite(Date.parse(raw.session))&&Date.parse(raw.session)<=Date.parse(asOf)?raw.session:null;
 const prices=count(raw.prices),priceTotal=count(raw.priceTotal),histories=count(raw.histories),historyTotal=count(raw.historyTotal),matchedRelationships=count(raw.matchedRelationships),relationshipTotal=count(raw.relationshipTotal);
 if(!asOf||revision===null||!session||[prices,priceTotal,histories,historyTotal,matchedRelationships,relationshipTotal].some(x=>x===null)||prices>priceTotal||histories>historyTotal||matchedRelationships>relationshipTotal)return null;
 return {version:1,asOf,revision,session,prices,priceTotal,histories,historyTotal,matchedRelationships,relationshipTotal,dailyEma:count(raw.dailyEma,historyTotal),dailyMomentum:count(raw.dailyMomentum,historyTotal),weeklyMomentum:count(raw.weeklyMomentum,historyTotal),fourHour:count(raw.fourHour,priceTotal),marketAsOf:stamp(raw.marketAsOf),marketState:status(raw.marketState,["ACQUIRED","CONNECTOR_SEED","NO_NEW_DATA","SIZE_LIMIT_RETAINED","NOT_DUE","FAILED","NOT_APPROVED","NOT_RUN","NO_CREDENTIAL"]),officialAsOf:stamp(raw.officialAsOf),preparedAt:stamp(raw.preparedAt),preparationState:status(raw.preparationState,["PREPARED_LOCAL_ONLY","SIZE_LIMIT","UNAVAILABLE"])};
}
export function assembleResearch(base,context,reportRows,creators,dossiers,now=new Date(),delivery={},reviewSources=[],creatorCards=[],equitySources=[],sentimentSources=[]){
 const items=new Map((Array.isArray(context)?context:[]).map(r=>[r.key,r.payload]));
 const c=items.get("context")??{};
 const s={...base,publicResearch:true,collectionSummary:readCollectionSummary(c.collectionSummary,+now)};
 for(const key of ["generatedAt","expectedSession","macro","calendar","fundamentals","intelligence","official","earningsArchive"])if(c[key]!=null)s[key]=c[key];
 const edition=hostedEdition(items.has("edition")?[items.get("edition")]:[],now);
 const thesis=items.get("thesis")??null;
 let reports=[],status="UNAVAILABLE",rejected=0,failedLanes=[];
 if(Array.isArray(reportRows)){
  const batches=reportRows.every(r=>r&&Object.hasOwn(r,"lane")&&Object.hasOwn(r,"rows"))?reportRows:[{lane:"ALL",rows:reportRows}];
  const seen=new Set();
  for(const batch of batches){
   if(batch.state==="RETAINED"||batch.state==="UNAVAILABLE")failedLanes.push(batch.lane);
   if(!Array.isArray(batch.rows)){if(!failedLanes.includes(batch.lane))failedLanes.push(batch.lane);continue;}
   for(const row of batch.rows)try{
    const r=readReportIndex([{...row.payload,body:row.body,report_logged_at:row.report_logged_at}],+now,true)[0];
    if(seen.has(r.marker))throw Error("Duplicate marker");
    seen.add(r.marker);reports.push(r);
   }catch{rejected++;}
  }
  reports.sort(compareReportLog);
  status=failedLanes.length===batches.length&&!reports.length?"UNAVAILABLE":rejected||failedLanes.length?"PARTIAL":"CONNECTED";
 }
 if(Array.isArray(s.macro?.metrics)){
  const metrics=s.macro.metrics,recovered=metrics.filter(m=>Number.isFinite(m.value)).length,lagged=metrics.filter(m=>Number.isFinite(m.value)&&m.status==="STALE_OR_LAGGED").length;
  s.macro={...s.macro,coverage:{total:metrics.length,available:recovered-lagged,recovered,lagged,missing:metrics.length-recovered}};
 }
 const reviewArchive=[];
 for(const row of Array.isArray(reviewSources)?reviewSources.slice(0,36):[])try{
  const r=readReportIndex([{...row.payload,body:row.body,report_logged_at:row.report_logged_at}],+now,true)[0];
  if(r.lane==="INVESTIGATION"&&r.body&&r.review_validation==="VALID"&&!reports.some(x=>x.marker===r.marker)&&!reviewArchive.some(x=>x.marker===r.marker))reviewArchive.push(r);
 }catch{rejected++;}
 const sentimentReports=[];
 for(const row of Array.isArray(sentimentSources)?sentimentSources.slice(0,8):[])try{
  const r=readReportIndex([{...row.payload,body:row.body,report_logged_at:row.report_logged_at}],+now,true)[0];
  if(r.lane==="INVESTIGATION"&&r.body?.split("\n").some(l=>l.startsWith("PARETO_SENTISENSE_V1 "))&&!sentimentReports.some(x=>x.marker===r.marker))sentimentReports.push(r);
 }catch{/* independent bounded source; invalid records never admitted */}
 const equityArchive=[];
 for(const row of Array.isArray(equitySources)?equitySources.slice(0,120):[])try{
  const r=readReportIndex([row.payload],+now,true)[0];
  if(["AI16","INVESTIGATION","EVENTS"].includes(r.lane)&&r.review_validation==="VALID"&&!reports.some(x=>x.marker===r.marker)&&!reviewArchive.some(x=>x.marker===r.marker)&&!equityArchive.some(x=>x.marker===r.marker))equityArchive.push(r);
 }catch{rejected++;}
 const withCreators=mergeCreatorFeed(s,Array.isArray(creators)&&creators.length===1?creators[0]:null,+now);
 const recovered=items.get("creator-recovered");
 const enriched=mergeScheduledCreatorReviews(mergeRecoveredCreatorFeed(withCreators,recovered,dossiers,+now),creatorCards,+now);
 const ps=items.get("power-stack");
 const powerStackReview=readPowerStackReview(ps?[ps]:[],+now);
 const ideasToday=readIdeasToday(reports,s.expectedSession,+now,delivery['report:INVESTIGATION']?.state??'UNAVAILABLE');
 const hotpicksV2=readHotpicksV2(reports,s.expectedSession,+now,delivery['report:INVESTIGATION']?.state??'UNAVAILABLE');
 const reviewState=reviewQueueState([...reports,...reviewArchive,...equityArchive],s,+now),reviews=reviewState.reviews;
 const powerStackCoverage=powerResearchCoverage(powerStackReview,reviews,+now);
 const attentionArchive=readAttentionArchive(items.get("attention"),+now);
 const attention=attentionDesk([...reports,...attentionArchive,...reviewArchive,...equityArchive],+now,s.expectedSession);
 const gaps=gapHistory([...reports,...attentionArchive,...reviewArchive],+now);
 const industry=industryThesisHistory([...reports,...attentionArchive,...reviewArchive],+now);
 const journey=storyJourneys(thesis?.versions,[...reports,...attentionArchive,...reviewArchive],+now);
 const thesisChanges={ledger:compareThesisLedger(thesis?.versions,now),reviews:compareReviewReports([...reports,...reviewArchive].filter(r=>r.body&&r.review_validation==="VALID"),now)};
 return {...enriched,...(edition??{}),calendar:attachCalendarValues(mergeCalendarBootstrap(enriched.calendar,+now),enriched.macro,[],[],+now,Number.isFinite(Date.parse(enriched.generatedAt))?Date.parse(enriched.generatedAt):+now),thesisMemory:thesis,ideasToday,hotpicksV2,powerStackReview,powerStackCoverage,attentionDesk:attention,gapHistory:gaps,industryTheses:industry,storyJourneys:journey,calendarPreparation:calendarPreparation(journey,mergeCalendarBootstrap(enriched.calendar,+now)?.events??[],+now),thesisChanges,delivery,researchVault:{status:status==="UNAVAILABLE"&&(reviewArchive.length||equityArchive.length)?"PARTIAL":status,reports,reviewArchive,equityArchive,sentimentReports,rejected,failedLanes,reviews,reviewConflicts:reviewState.conflicts,invalidReviewReports:reviewState.invalidReports},hostedNotice:"Research desk · no sign-in required. Source dates and evidence status retained. Restricted provider feeds and account data are not included."};
}
window.paretoReadSnapshot=async()=>{
 const array=Array.isArray, lanes=["MACRO","INVESTIGATION","EVENTS","AI16","CREATOR"];
 const auditNow=Date.now(),auditSlots=expectedResearchDeliveries(auditNow),auditKeys=researchDeliveryKeys(auditSlots);
 const jobs=[
 ["base",async()=>{const r=await fetch("./api/snapshot.json",{cache:"no-store",signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("Base schema unavailable");return r.json();},v=>v&&Array.isArray(v.rows)&&Array.isArray(v.biases)&&v.macro&&v.calendar],
 ["context",()=>read("/rest/v1/pareto_desk_context?select=key,payload"),array],
 ["scheduled-delivery",()=>auditKeys.length?display("select=key,payload,report_logged_at&body=not.is.null&key=in.("+auditKeys.map(encodeURIComponent).join(",")+")&limit=50"):Promise.resolve([]),array],
 ...lanes.map(lane=>["report:"+lane,()=>display("select=key,payload,body,report_logged_at&key=like.report:*&payload->>lane=eq."+lane+"&order=payload->>report_day.desc,report_logged_at.desc.nullslast,key.asc&limit=5"),array]),
 ["sentiment-reports",()=>display("select=key,payload,body,report_logged_at&key=like.report:*&payload->>lane=eq.INVESTIGATION&body=like.*PARETO_SENTISENSE_V1%20*&order=payload->>report_day.desc,report_logged_at.desc.nullslast,key.asc&limit=8"),array],
 ["compass-reviews",()=>read("/rest/v1/pareto_compass_review_sources?select=key,payload,body&limit=36"),array],
 ["equity-reviews",()=>read("/rest/v1/pareto_equity_review_sources?select=key,payload&order=updated_at.desc,key.asc&limit=120"),array],
 ["creators",()=>read("/rest/v1/pareto_public_creator_feed?select=refreshed_at,records&singleton=eq.true"),array],
 ["creator-cards",()=>read("/rest/v1/pareto_creator_review_cards?select=key,payload&limit=150"),array],
 ["dossiers",()=>read("/rest/v1/pareto_public_creator_dossiers?select=video_id,publisher,published_at,reviewed_at,rows,quality&order=reviewed_at.desc&limit=100"),array]
 ];
 const providerPromise=readProviderCalendar(),biquotePromise=readBiquoteCalendar(),biquoteQuotesPromise=readBiquoteQuotes(),biquoteTechnicalPromise=readBiquoteTechnical();
 const results=Object.fromEntries(await Promise.all(jobs.map(async ([key,load,accept])=>[key,await cachedRead(key,load,accept)])));
 const base=results.base.data;if(!base)throw Error("Base schema unavailable");
 const delivery=Object.fromEntries(Object.entries(results).map(([key,{state,checkedAt,lastSuccess}])=>[key,{state,checkedAt,lastSuccess}]));
 const broker=await biquoteTechnicalPromise;
 return readOptionalOwnerMarket({...assembleResearch(base,results.context.data,lanes.map(lane=>({lane,rows:results["report:"+lane].data,state:results["report:"+lane].state})),results.creators.data,results.dossiers.data,new Date(),delivery,results["compass-reviews"].data,results["creator-cards"].data,results["equity-reviews"].data,results["sentiment-reports"].data),researchDeliveryAudit:researchDeliveryAudit(auditSlots,results["scheduled-delivery"].data,results["scheduled-delivery"].state,auditNow),providerCalendar:await providerPromise,biquoteCalendar:await biquotePromise,biquoteQuotes:await biquoteQuotesPromise,biquoteTechnical:broker,brokerResearch:brokerResearch(broker,Date.now())});
};

// Exact archived report lookup for a per-video card whose source has rotated out
// of the five-report briefing. Read-only; no private document URL is returned.
window.paretoReadReport=async marker=>{
 if(typeof marker!=="string"||!/^(CMI|AI16|BRI|ME|MP)-[A-Za-z0-9_-]{1,90}$/.test(marker))return null;
 const rows=await display("select=key,payload,body,report_logged_at&key=eq.report:"+encodeURIComponent(marker)+"&limit=1");
 if(!Array.isArray(rows)||rows.length!==1||rows[0].key!=="report:"+marker)return null;
 const r=readReportIndex([{...rows[0].payload,body:rows[0].body,report_logged_at:rows[0].report_logged_at}],Date.now(),true)[0];
 return ["CREATOR","AI16","INVESTIGATION","EVENTS","MACRO"].includes(r.lane)&&r.marker===marker&&r.body?r:null;
};

// Explicit, bounded per-symbol on-demand call, not in the page-load jobs.
window.paretoReadBrokerExtra=(symbol,interval)=>readBiquoteExtra(symbol,interval);

if(typeof document!=="undefined"&&typeof location!=="undefined")initOwnerMarket();
