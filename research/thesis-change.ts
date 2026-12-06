// Read-only adaptation of Bluebelly thesis revision and existing Pareto review
// contracts. Compare retained records, never infer that a new timestamp is news.
import {readReportIndex} from "../web/research-report-index.js";
export const THESIS_CHANGE_VERSION="pareto-thesis-change/1";
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const text=(x:unknown,n=1200)=>typeof x==="string"&&x.length<=n?x.trim().replace(/\s+/g," "):"";
const clock=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(x)?Date.parse(x):NaN;
type Revision={id:string;storyId:string;version:number;asOf:string;title:string;thesis:string;status:string;question:string;confirmation:string;invalidation:string;nextCatalyst:string;changeReason:string};
const premiseFields=["thesis","question","confirmation","invalidation"] as const;
function parse(raw:unknown,now:Date):Revision|null{
 const r=raw as Revision,t=clock(r?.asOf);
 if(!r||!uuid(r.id)||!uuid(r.storyId)||!Number.isSafeInteger(r.version)||r.version<1||!Number.isFinite(t)||t>+now||!text(r.thesis)||!text(r.title,200)||!text(r.status,40)||!text(r.question,300))return null;
 return {id:r.id.toLowerCase(),storyId:r.storyId.toLowerCase(),version:r.version,asOf:new Date(t).toISOString(),title:text(r.title,200),thesis:text(r.thesis),status:text(r.status,40),question:text(r.question,300),confirmation:text(r.confirmation,300),invalidation:text(r.invalidation,300),nextCatalyst:text(r.nextCatalyst,300),changeReason:text(r.changeReason,500)};
}
function delta(a:Record<string,any>,b:Record<string,any>,fields:readonly string[]){return fields.filter(k=>a[k]!==b[k]);}
export function compareThesisLedger(input:unknown,now:Date){
 if(!Array.isArray(input)||input.length>300||!Number.isFinite(+now))return {version:THESIS_CHANGE_VERSION,status:"UNAVAILABLE",coverage:{stories:0,baselineOnly:0,conflicts:0,changed:0,unchanged:0,metadataOnly:0,rejected:0},candidates:[]};
 const groups=new Map<string,Revision[]>(),ids=new Map<string,Revision>(),conflicted=new Set<string>();let rejected=0;
 for(const raw of input){
  const r=parse(raw,now);if(!r){rejected++;continue;}
  const old=ids.get(r.id);
  if(old){if(JSON.stringify(old)!==JSON.stringify(r)){conflicted.add(old.storyId);conflicted.add(r.storyId);}continue;}
  ids.set(r.id,r);groups.set(r.storyId,[...(groups.get(r.storyId)??[]),r]);
 }
 const coverage={stories:groups.size,baselineOnly:0,conflicts:0,changed:0,unchanged:0,metadataOnly:0,rejected};
 const candidates:Record<string,any>[]=[];
 for(const [storyId,rows] of groups){
  const sorted=rows.sort((a,b)=>b.version-a.version||Date.parse(b.asOf)-Date.parse(a.asOf)||a.id.localeCompare(b.id));
  if(conflicted.has(storyId)||new Set(sorted.map(r=>r.version)).size!==sorted.length||sorted.some((r,i)=>i>0&&Date.parse(r.asOf)>=Date.parse(sorted[i-1].asOf))){coverage.conflicts++;continue;}
  const latest=sorted[0],prior=sorted[1];if(!prior||latest.version!==prior.version+1){coverage.baselineOnly++;continue;}
  const fields=delta(prior,latest,[...premiseFields,"status","nextCatalyst"]);
  if(!fields.length){if(delta(prior,latest,["title","changeReason"]).length)coverage.metadataOnly++;else coverage.unchanged++;continue;}
  coverage.changed++;
  candidates.push({hypothesisId:storyId,eventKey:"thesis:"+storyId+":"+latest.id,previousVersionId:prior.id,currentVersionId:latest.id,previousVersion:prior.version,currentVersion:latest.version,priorAsOf:prior.asOf,asOf:latest.asOf,title:latest.title,changedFields:fields,classification:fields.some(f=>premiseFields.includes(f as any))?"PREMISE_REVIEW":fields.includes("status")?"STATUS_REVIEW":"CATALYST_REVIEW",previousThesis:prior.thesis,currentThesis:latest.thesis,previousStatus:prior.status,currentStatus:latest.status,previousConfirmation:prior.confirmation,confirmation:latest.confirmation,previousInvalidation:prior.invalidation,invalidation:latest.invalidation,previousQuestion:prior.question,question:latest.question,previousCatalyst:prior.nextCatalyst,nextCatalyst:latest.nextCatalyst,reportedReason:latest.changeReason,evidenceState:"HISTORICAL_VERSION_DIFF_ONLY",nextAction:"VERIFY_ORIGINAL_EVIDENCE_BEFORE_MATERIAL_CLASSIFICATION"});
 }
 candidates.sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf)||a.eventKey.localeCompare(b.eventKey));
 return {version:THESIS_CHANGE_VERSION,status:"HISTORICAL_REVIEW_ONLY",coverage,candidates:candidates.slice(0,12)};
}
// Use existing report parser and original source reports, never compare across
// instruments or horizons. Latest review need not mean a material new premise.
export function compareReviewReports(input:unknown,now:Date){
 if(!Array.isArray(input)||input.length>120||!Number.isFinite(+now))return {status:"UNAVAILABLE",coverage:{slots:0,baselineOnly:0,conflicts:0,changed:0,unchanged:0,evidenceUpdate:0,rejected:0},candidates:[]};
 const groups=new Map<string,any[]>();let rejected=0;
 for(const raw of input){
  try{
   const r=readReportIndex([raw],+now,true)[0];
   if(!r.body||r.review_validation!=="VALID"||r.status==="UNAVAILABLE"){rejected++;continue;}
   for(const c of r.review_candidates??[]){
    const k=c.kind+"|"+c.instrument+"|"+c.horizon,items=groups.get(k)??[];
    items.push({...c,marker:r.marker});groups.set(k,items);
   }
  }catch{rejected++;}
 }
 const coverage={slots:groups.size,baselineOnly:0,conflicts:0,changed:0,unchanged:0,evidenceUpdate:0,rejected};const candidates:Record<string,any>[]=[];
 for(const [slot,rows] of groups){
  const sorted=rows.sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf)||a.marker.localeCompare(b.marker));
  const versions=new Map<number,any>();
  let conflict=false;
  for(const r of sorted){const at=Date.parse(r.asOf),old=versions.get(at);if(old){const {marker:_,...a}=old,{marker:__,...b}=r;if(JSON.stringify(a)!==JSON.stringify(b))conflict=true;}else versions.set(at,r);}
  if(conflict){coverage.conflicts++;continue;}
  const [latest,prior]=[...versions.values()];
  if(!prior){coverage.baselineOnly++;continue;}
  const fields=delta(prior,latest,["stance","thesis","countercase","trigger"]);
  if(!fields.length){
   if(delta(prior,latest,["observation","limitations","confidence"]).length)coverage.evidenceUpdate++;else coverage.unchanged++;
   continue;
  }
  coverage.changed++;
  candidates.push({slot,eventKey:"review:"+slot+":"+latest.asOf,priorMarker:prior.marker,marker:latest.marker,priorAsOf:prior.asOf,asOf:latest.asOf,reviewBy:latest.reviewBy,changedFields:fields,previousStance:prior.stance,stance:latest.stance,previousThesis:prior.thesis,thesis:latest.thesis,previousCountercase:prior.countercase,countercase:latest.countercase,previousTrigger:prior.trigger,trigger:latest.trigger,observation:latest.observation,limitations:latest.limitations,classification:"CANDIDATE_REVISION_REVIEW",evidenceState:"REPORT_DIFF_ONLY",nextAction:"VERIFY_DATED_EVIDENCE_AND_MATERIALITY",reviewDue:Date.parse(latest.reviewBy)<=+now});
 }
 candidates.sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf)||a.eventKey.localeCompare(b.eventKey));
 return {status:"DRAFT_REVIEW_ONLY",coverage,candidates:candidates.slice(0,12)};
}
