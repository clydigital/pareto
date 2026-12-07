const roster=new Set(["StockedUp","Wall Street Truth Bombs","FXEvolution","TraderNick","MeetKevin","ClearValueTax"]);
const supplement="Traders Reality",manualMarker=x=>typeof x==="string"&&/^CMI-[A-Za-z0-9_-]*-MANUAL-[A-Za-z0-9_-]+$/.test(x);
const s=(x,n)=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
// Only bounded, attributed review fields; no raw transcript or HTML is admitted.
export function readCreatorDetails(input,reviewed){
 if(!reviewed||!input||typeof input!=="object")return null;
 const claims=Array.isArray(input.claims)?input.claims.slice(0,10).filter(x=>x&&s(x.text,600)).map(x=>({text:x.text,check:s(x.check,400)?x.check:null,verificationNeeded:x.verificationNeeded===true})):[]; 
 const notes=Array.isArray(input.notes)?input.notes.slice(0,10).filter(x=>x&&s(x.kind,60)&&s(x.text,600)).map(x=>({kind:x.kind,text:x.text})):[];
 const topics=Array.isArray(input.topics)?[...new Set(input.topics.filter(x=>s(x,100)))].slice(0,16):[];
 return {logic:s(input.logic,1200)?input.logic:null,claims,notes,topics};
}
export function mergeCreatorFeed(snapshot,row,now=Date.now(),allowManualSupplement=false){
 if(!row||!Array.isArray(row.records)||row.records.length>150||!Number.isFinite(Date.parse(row.refreshed_at))||Date.parse(row.refreshed_at)>now+60000)return {...snapshot,creatorFeedStatus:"UNAVAILABLE"};
 const records=new Map((snapshot.intelligence?.records??[]).filter(r=>r.kind!=="CREATOR"||roster.has(r.publisher)||(r.publisher===supplement&&r.scheduledReview===true&&manualMarker(r.sourceReportMarker))).map(r=>[r.id,r]));
 for(const r of row.records){
 if(!r||!/^bb-youtube-[A-Za-z0-9_-]{11}$/.test(r.id)||r.kind!=="CREATOR"||!(roster.has(r.publisher)||(allowManualSupplement&&r.publisher===supplement&&r.transcriptStatus==="PARTIAL"&&r.summaryBasis==="TRANSCRIPT"))||r.url!=="https://www.youtube.com/watch?v="+r.id.slice(11)||!s(r.title,200)||!s(r.summary,1000)||!s(r.whyItMatters,1200)||!s(r.countercase,500)||!s(r.nextCheck,500))continue;
 const pub=Date.parse(r.publishedAt),ret=Date.parse(r.retrievedAt);
 if(!Number.isFinite(pub)||!Number.isFinite(ret)||pub>ret||ret>now+60000)continue;
 const partial=r.transcriptStatus==="PARTIAL"&&r.summaryBasis==="TRANSCRIPT",pending=r.transcriptStatus==="UNAVAILABLE"&&r.summaryBasis==="METADATA_ONLY";
 if(!partial&&!pending||pending&&pub<now-30*86400000)continue;
 records.set(r.id,{id:r.id,title:r.title,publisher:r.publisher,url:r.url,kind:"CREATOR",publishedAt:r.publishedAt,retrievedAt:r.retrievedAt,summary:r.summary,whyItMatters:r.whyItMatters,countercase:r.countercase,nextCheck:r.nextCheck,transcriptStatus:r.transcriptStatus,claims:partial&&Array.isArray(r.claims)?r.claims.filter(c=>c?.kind==="INTERPRETATION"&&s(c.text,500)).slice(0,1).map(c=>({kind:c.kind,text:c.text,evidenceUrl:null,evidenceAt:null})):[],instruments:[],themes:[],creatorDetails:readCreatorDetails(r.creatorDetails,partial),upstreamState:s(r.upstreamState,30)?r.upstreamState:"unknown"});
 }
 return {...snapshot,intelligence:{...snapshot.intelligence,records:[...records.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))},creatorFeedStatus:now-Date.parse(row.refreshed_at)>4*3600000?"STALE":"CONNECTED",creatorFeedAt:row.refreshed_at};
}

const dossierKinds=new Set(["event","key_player","mechanism","scenario","asset_exposure","verification","trade_idea","next_test","countercase","change"]);
const bases=new Set(["CREATOR_VIEW","VERIFIED","ANALYSIS","UNRESOLVED"]);
export function mergeCreatorDossiers(snapshot,input,now=Date.now()){
 if(!Array.isArray(input)||input.length>100)return {...snapshot,creatorDossierStatus:"UNAVAILABLE"};
 const map=new Map();
 for(const x of input){
  if(!x||!(roster.has(x.publisher)||x.publisher===supplement)||!/^([A-Za-z0-9_-]{11})$/.test(x.video_id)||!Array.isArray(x.rows)||x.rows.length>30||!s(x.quality,1200)||!Number.isFinite(Date.parse(x.published_at))||!Number.isFinite(Date.parse(x.reviewed_at))||Date.parse(x.reviewed_at)<Date.parse(x.published_at)||Date.parse(x.reviewed_at)>now+60000)continue;
  const rows=x.rows.filter(r=>r&&dossierKinds.has(r.kind)&&bases.has(r.basis)&&s(r.label,160)&&s(r.text,1000)).map(r=>({kind:r.kind,basis:r.basis,label:r.label,text:r.text,evidenceUrl:typeof r.evidenceUrl==="string"&&/^https:\/\/[^\s]+$/.test(r.evidenceUrl)&&r.evidenceUrl.length<=500?r.evidenceUrl:null}));
  if(rows.length)map.set("bb-youtube-"+x.video_id,{publisher:x.publisher,publishedAt:x.published_at,reviewedAt:x.reviewed_at,rows,quality:x.quality});
 }
 return {...snapshot,creatorDossierStatus:"CONNECTED",intelligence:{...snapshot.intelligence,records:(snapshot.intelligence?.records??[]).map(r=>{const d=map.get(r.id);return r.kind==="CREATOR"&&r.transcriptStatus!=="UNAVAILABLE"&&d&&r.publisher===d.publisher&&Date.parse(r.publishedAt)===Date.parse(d.publishedAt)?{...r,dossier:d}:r;})}};
}

// Report-derived review recovery is stored independently of the rotating upstream
// cache. Never downgrade a reviewed record to pending; a newer genuine review
// wins. The source marker is display context, not proof of new retrieval.
export function mergeRecoveredCreatorFeed(snapshot,recovered,dossiers,now=Date.now()){
 if(!recovered||!Array.isArray(recovered.records)||recovered.records.length>30||!Array.isArray(recovered.dossiers)||recovered.dossiers.length>30||!Number.isFinite(Date.parse(recovered.refreshed_at))||Date.parse(recovered.refreshed_at)>now+60000)return Array.isArray(dossiers)?mergeCreatorDossiers(snapshot,dossiers,now):{...snapshot,creatorDossierStatus:"UNAVAILABLE"};
 const validated=mergeCreatorFeed({...snapshot,intelligence:{...snapshot.intelligence,records:[]}},recovered,now).intelligence.records;
 const existing=new Map((snapshot.intelligence?.records??[]).map(r=>[r.id,r]));
 for(const r of validated){
  const old=existing.get(r.id),raw=recovered.records.find(x=>x.id===r.id);
  if(old&&old.transcriptStatus!=="UNAVAILABLE"&&(r.transcriptStatus==="UNAVAILABLE"||Date.parse(old.retrievedAt)>=Date.parse(r.retrievedAt)))continue;
  existing.set(r.id,{...r,sourceReportMarker:typeof raw?.sourceReportMarker==="string"&&/^CMI-[A-Za-z0-9_-]{1,90}$/.test(raw.sourceReportMarker)?raw.sourceReportMarker:null,recoveredReview:true});
 }
 const base={...snapshot,intelligence:{...snapshot.intelligence,records:[...existing.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))},creatorRecoveredAt:recovered.refreshed_at};
 // A current dossier from the ordinary pipeline takes precedence.
 const all=new Map(recovered.dossiers.map(d=>[d.video_id,d]));
 for(const d of Array.isArray(dossiers)?dossiers:[])all.set(d.video_id,d);
 return mergeCreatorDossiers(base,[...all.values()].slice(0,100),now);
}

// Independent reviewed-video projection. A pending discovery is never an upgrade.
// The rolling feed, older recovery records and individual cards remain distinct
// evidence receipts for the same video; the newest genuinely reviewed card wins.
export function mergeScheduledCreatorReviews(snapshot,rows,now=Date.now()){
 if(!Array.isArray(rows)||rows.length>150)return {...snapshot,creatorCardStatus:"UNAVAILABLE",creatorCardCount:0};
 const existing=new Map((snapshot.intelligence?.records??[]).map(r=>[r.id,r]));
 let admitted=0,rejected=0;
 for(const item of rows){
  const p=item?.payload,r=p?.record,d=p?.dossier,at=Date.parse(p?.reviewedAt);
  if(!r||!d||(r.publisher===supplement&&!manualMarker(p.sourceReportMarker))||item.key!=="creator-video:"+r.id?.slice(11)||!/^CMI-[A-Za-z0-9_-]{1,90}$/.test(p.sourceReportMarker??"")||!Number.isFinite(at)||at>now+60000||at<Date.parse(r.retrievedAt)||r.transcriptStatus!=="PARTIAL"||r.summaryBasis!=="TRANSCRIPT"||Date.parse(d.reviewed_at)!==at){rejected++;continue;}
  const checked=mergeCreatorFeed({intelligence:{records:[]}},{refreshed_at:p.reviewedAt,records:[r]},now,true).intelligence.records[0];
  if(!checked){rejected++;continue;}
  const enriched=mergeCreatorDossiers({intelligence:{records:[checked]}},[d],now).intelligence.records[0];
  if(!enriched.dossier||enriched.dossier.rows.length!==d.rows.length){rejected++;continue;}
  const old=existing.get(checked.id);
  if(old&&(old.publisher!==checked.publisher||Date.parse(old.publishedAt)!==Date.parse(checked.publishedAt))){rejected++;continue;}
  if(old&&old.transcriptStatus!=="UNAVAILABLE"&&Date.parse(old.reviewedAt??old.retrievedAt)>at)continue;
  if(old&&old.transcriptStatus!=="UNAVAILABLE"&&Date.parse(old.reviewedAt??old.retrievedAt)===at&&old.dossier)continue;
  existing.set(checked.id,{...enriched,sourceReportMarker:p.sourceReportMarker,reviewedAt:p.reviewedAt,scheduledReview:true});
  admitted++;
 }
 return {...snapshot,creatorCardStatus:rejected?"PARTIAL":"CONNECTED",creatorCardCount:admitted,creatorCardRejected:rejected,intelligence:{...snapshot.intelligence,records:[...existing.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))}};
}
