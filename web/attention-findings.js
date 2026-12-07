// Bounded analyst-qualified projections in already loaded report bodies.
// No network, provider access, model call or private packet serialization.
const MARK="\n\nPARETO_ATTENTION_V1\n";
const DAY=86400000;
const id=x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:|-]{0,159}$/.test(x);
const marker=x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(x);
const text=(x,n)=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)?Date.parse(x):NaN;
const sourceDay=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
const lenses=["CAPITAL_COMPETITION","ECONOMIC_TRANSMISSION","DEMAND_PROFITABILITY","TIMING_EXHAUSTION"];
const views=["DIVERGENCES","CHANGES","SCREENER"];
const kinds=["RECOVERY_TEST","BREAKDOWN_TEST","RELATIVE_STRENGTH","ROTATION_TEST","TIMEFRAME_CONFLICT","RESEARCH_LEAD"];
const uniq=(x,max,allowed)=>Array.isArray(x)&&x.length>0&&x.length<=max&&x.every(allowed)&&new Set(x).size===x.length;
function safeLink(x){if(!text(x,500))return false;try{const u=new URL(x);return u.protocol==="https:"&&!u.username&&!u.password&&!/^(docs\.google\.com|([^.]+\.)?notion\.(so|com))$/i.test(u.hostname)&&!Array.from(u.searchParams.keys()).some(k=>/token|api.?key|password|secret|signature|credential|auth/i.test(k));}catch{return false;}}
const sensitive=/([\w.%+-]+@[\w.-]+\.[a-z]{2,}|docs\.google\.com|notion\.(so|com)|password|secret[_ -]?key|api[_ -]?key|\b(my|our) (portfolio|account|holding|position))/i;
function parseFinding(x,now){
 if(!x||!id(x.eventKey)||!text(x.title,180)||!uniq(x.views,3,v=>views.includes(v))||!["CONTRADICTION","MATERIAL_CHANGE","EMERGING","OPEN"].includes(x.kind)||!["RETAINED_REVIEW","SOURCE_CHECKED","ATTRIBUTED"].includes(x.evidence)||!["HIGH","MEDIUM"].includes(x.materiality)||
 !uniq(x.lenses,4,v=>lenses.includes(v))||!uniq(x.assets,12,v=>text(v,40))||!uniq(x.sourceMarkers,4,marker)||!uniq(x.sourceLinks,6,safeLink)||
 !text(x.prior,500)||!text(x.observation,700)||!text(x.implication,500)||!text(x.countercase,500)||!text(x.nextTest,400)||!text(x.limitations,500)||!sourceDay(x.sourceDate)||
 !Number.isFinite(date(x.asOf))||date(x.asOf)>now||Date.parse(x.sourceDate)>date(x.asOf)||!Number.isFinite(date(x.reviewBy))||date(x.reviewBy)<=date(x.asOf)||date(x.reviewBy)-date(x.asOf)>7*DAY)return null;
 if(x.views.includes("CHANGES")&&!text(x.priorReference,160))return null;
 if(x.views.includes("DIVERGENCES")&&!id(x.relationshipId))return null;
 if(x.views.includes("SCREENER")&&(!kinds.includes(x.opportunityKind)||!text(x.symbol,40)))return null;
 // A technical candidate is only admitted when the producer actually ran the
 // qualification contract on entitled, matched observations; not a narrative guess.
 if(x.views.includes("SCREENER")&&x.opportunityKind!=="RESEARCH_LEAD"&&(x.qualification!=="RULES_EXECUTED"||x.evidence!=="SOURCE_CHECKED"||!sourceDay(x.session)||x.session!==x.sourceDate||!uniq(x.conditions,6,v=>text(v,250))))return null;
 const f={eventKey:x.eventKey,title:x.title,views:x.views,kind:x.kind,evidence:x.evidence,materiality:x.materiality,lenses:x.lenses,assets:x.assets,sourceMarkers:x.sourceMarkers,sourceLinks:x.sourceLinks,sourceDate:x.sourceDate,asOf:x.asOf,reviewBy:x.reviewBy,prior:x.prior,observation:x.observation,implication:x.implication,countercase:x.countercase,nextTest:x.nextTest,limitations:x.limitations,priorReference:x.views.includes("CHANGES")?x.priorReference:null,relationshipId:x.views.includes("DIVERGENCES")?x.relationshipId:null,opportunityKind:x.views.includes("SCREENER")?x.opportunityKind:null,symbol:x.views.includes("SCREENER")?x.symbol:null,qualification:x.views.includes("SCREENER")&&x.opportunityKind!=="RESEARCH_LEAD"?"RULES_EXECUTED":"RESEARCH_ONLY",session:x.views.includes("SCREENER")&&x.opportunityKind!=="RESEARCH_LEAD"?x.session:null,conditions:x.views.includes("SCREENER")&&x.opportunityKind!=="RESEARCH_LEAD"?x.conditions:[]};
 return sensitive.test(JSON.stringify(f))?null:f;
}
export function splitAttention(body,now=Date.now()){
 if(typeof body!=="string"||!body.includes(MARK))return {body,findings:[],validation:"ABSENT"};
 const parts=body.split(MARK),plain=parts[0];
 if(parts.length!==2||!plain.trim()||parts[1].length>22000)return {body:plain,findings:[],validation:"INVALID"};
 return {body:plain,...parseAttentionBlock(parts[1],now)};
}
function parseAttentionBlock(raw,now){
 try{if(typeof raw!=="string"||raw.length>22000)throw Error();const p=JSON.parse(raw);if(p?.version!==1||!Array.isArray(p.findings)||p.findings.length>4)throw Error();
 const findings=p.findings.map(x=>parseFinding(x,now));
 if(findings.some(x=>!x)||new Set(findings.map(x=>x.eventKey)).size!==findings.length)throw Error();
 return {findings,validation:"VALID"};
 }catch{return {findings:[],validation:"INVALID"};}
}
// Existing public context response includes only excerpts of real report
// handoffs. The original source body remains available on explicit click.
export function readAttentionArchive(input,now=Date.now()){
 if(input?.version!==1||!Array.isArray(input.reports)||input.reports.length>30)return [];
 const seen=new Set(),out=[];
 for(const r of input.reports){
  if(!r||!marker(r.marker)||r.key!=="report:"+r.marker||seen.has(r.marker)||!["INVESTIGATION","MACRO","AI16","EVENTS","CREATOR"].includes(r.lane)||!["PARTIAL","LIMITED","RECOVERED","COMPLETE"].includes(r.status)||!sourceDay(r.report_day))continue;
  seen.add(r.marker);const a=parseAttentionBlock(r.handoff,now);
  out.push({marker:r.marker,lane:r.lane,status:r.status,report_day:r.report_day,archivedAttention:true,attention_findings:a.findings,attention_validation:a.validation});
 }
 return out;
}
export function attentionDesk(reports,now=Date.now(),expectedSession=null){
 const groups=new Map(),invalid=reports.filter(r=>r.attention_validation==="INVALID").length;
 for(const r of reports.filter(r=>(r.body||r.archivedAttention)&&r.status!=="UNAVAILABLE"&&r.attention_validation==="VALID").slice(0,90)){
  for(const f of r.attention_findings??[]){const v=groups.get(f.eventKey)??[];v.push({...f,marker:r.marker});groups.set(f.eventKey,v);}
 }
 let conflicts=0;const all=[];
 for(const xs of groups.values()){
  xs.sort((a,b)=>date(b.asOf)-date(a.asOf)||a.marker.localeCompare(b.marker));const f=xs[0],sig=x=>{const {marker,...rest}=x;return JSON.stringify(rest);};
  if(xs.some(x=>date(x.asOf)===date(f.asOf)&&sig(x)!==sig(f))){conflicts++;continue;}
  const due=date(f.reviewBy)<=now,technical=f.qualification==="RULES_EXECUTED",technicalStale=technical&&f.session!==expectedSession;
  all.push({...f,state:due||technicalStale?"REVIEW_DUE":"DATED_RESEARCH"});
 }
 const rank=(a,b)=>Number(a.state==="REVIEW_DUE")-Number(b.state==="REVIEW_DUE")||Number(b.materiality==="HIGH")-Number(a.materiality==="HIGH")||date(b.asOf)-date(a.asOf)||a.eventKey.localeCompare(b.eventKey);
 all.sort(rank);
 const byView=Object.fromEntries(views.map(v=>[v,all.filter(f=>f.views.includes(v))]));
 return {status:all.length?"CONNECTED":"NO_QUALIFIED_HANDOFF",byView,invalid,conflicts,total:all.length};
}

// Story Journey: a bounded read-only projection of the same report handoffs
// and retained canonical version IDs. No fuzzy matching, new thesis writer,
// or automatic regime admission. Different review clocks remain historical.
const versionUuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export function storyJourneys(versions,reports,now=Date.now()){
 const result={status:"NO_QUALIFIED_LINKS",stories:[],unresolved:0,conflicts:0,linked:0};
 if(!Array.isArray(versions)||versions.length>300||!Array.isArray(reports)||reports.length>250||!Number.isFinite(now))return result;
 const byId=new Map(),bad=new Set(),versionNumbers=new Map();
 for(const v of versions){
  if(!v||!versionUuid(v.id)||!versionUuid(v.storyId)||!Number.isSafeInteger(v.version)||v.version<1||!text(v.title,200)||!text(v.thesis,1200)||!Number.isFinite(Date.parse(v.asOf))||Date.parse(v.asOf)>now)continue;
  const k=v.id.toLowerCase(),sid=v.storyId.toLowerCase(),numberKey=sid+"|"+v.version;
  const safe={id:k,storyId:sid,version:v.version,title:v.title,thesis:v.thesis,asOf:v.asOf,status:text(v.status,40)?v.status:"unknown"};
  if(sensitive.test(JSON.stringify(safe)))continue;
  if(byId.has(k)&&JSON.stringify(byId.get(k))!==JSON.stringify(safe))bad.add(k);
  if(versionNumbers.has(numberKey)&&versionNumbers.get(numberKey)!==k){bad.add(k);bad.add(versionNumbers.get(numberKey));}
  versionNumbers.set(numberKey,k);byId.set(k,safe);
 }
 const grouped=new Map();
 for(const r of reports){
  if(!r||!marker(r.marker)||(!r.body&&!r.archivedAttention)||r.attention_validation!=="VALID"||r.status==="UNAVAILABLE")continue;
  for(const f of r.attention_findings??[]){
   if(!versionUuid(f.priorReference))continue;
   const v=byId.get(f.priorReference.toLowerCase());
   if(!v||bad.has(v.id)||Date.parse(v.asOf)>date(f.asOf)||Date.parse(f.sourceDate)<Date.parse(v.asOf.slice(0,10))){result.unresolved++;continue;}
   const k=f.eventKey+"|"+date(f.asOf);
   const g=grouped.get(k)??[];g.push({f,v,marker:r.marker});grouped.set(k,g);
  }
 }
 const stories=new Map();
 for(const list of grouped.values()){
  const first=list[0],sig=x=>JSON.stringify([x.v.id,x.f]);
  if(list.some(x=>sig(x)!==sig(first))){result.conflicts++;continue;}
  const {f,v}=first,markers=[...new Set(list.map(x=>x.marker))].sort();
  const item={...f,marker:markers[0],reportMarkers:markers,baseline:v,state:date(f.reviewBy)<=now?"REVIEW_DUE":"DATED_RESEARCH"};
  const s=stories.get(v.storyId)??{storyId:v.storyId,title:v.title,entries:[]};
  s.entries.push(item);stories.set(v.storyId,s);result.linked++;
 }
 result.stories=[...stories.values()].map(s=>{s.entries.sort((a,b)=>date(b.asOf)-date(a.asOf)||b.sourceDate.localeCompare(a.sourceDate)||a.eventKey.localeCompare(b.eventKey));return {...s,title:s.entries[0].baseline.title,retainedEntries:s.entries.length,entries:s.entries.slice(0,8)};}).sort((a,b)=>date(b.entries[0].asOf)-date(a.entries[0].asOf)||a.storyId.localeCompare(b.storyId)).slice(0,8);
 if(result.stories.length)result.status="CONNECTED_REVIEW_ONLY";
 return result;
}

// Calendar preparation uses only already qualified, source-dated review
// records. It is not an event forecast, private presenter studio, or actual
// reaction. Exact calendar ID and pre-event clock are required; a later
// review must not rewrite the frozen pre-event record.
export function calendarPreparation(journey,events,now=Date.now()){
 if(!Array.isArray(journey?.stories)||!Array.isArray(events)||events.length>500||!Number.isFinite(now))return [];
 const byId=new Map(),conflicts=new Set();
 for(const e of events){
  const t=date(e?.scheduledAt);
  if(!id(e?.id)||!text(e?.title,200)||!Number.isFinite(t)||e.timeMode==="date_only"||!safeLink(e.scheduleUrl))continue;
  if(byId.has(e.id)&&byId.get(e.id).scheduledAt!==e.scheduledAt)conflicts.add(e.id);
  byId.set(e.id,e);
 }
 const groups=new Map();
 for(const s of journey.stories.slice(0,8))for(const f of (s.entries??[]).slice(0,8)){
  if(!f.eventKey?.startsWith("calendar:")||!marker(f.marker))continue;
  const k=f.eventKey.slice(9),e=byId.get(k),t=date(f.asOf);
  if(!e||conflicts.has(k)||!Number.isFinite(t)||t>=date(e.scheduledAt)||t>now||!f.sourceLinks?.includes(e.scheduleUrl))continue;
  const g=groups.get(k)??[];g.push({f,e});groups.set(k,g);
 }
 const result=[];
 for(const g of groups.values()){
  g.sort((a,b)=>date(b.f.asOf)-date(a.f.asOf)||a.f.marker.localeCompare(b.f.marker));
  const {f,e}=g[0];
  // Conflicting same-clock preparation is not a valid frozen expectation.
  const sig=x=>JSON.stringify([x.f.prior,x.f.observation,x.f.implication,x.f.countercase,x.f.nextTest,x.f.limitations]);
  if(g.some(x=>date(x.f.asOf)===date(f.asOf)&&sig(x)!==sig(g[0])))continue;
  result.push({eventId:e.id,title:e.title,scheduledAt:e.scheduledAt,scheduleUrl:e.scheduleUrl,
   preparedAt:f.asOf,sourceDate:f.sourceDate,marker:f.marker,storyTitle:f.baseline.title,
   state:now<date(e.scheduledAt)?"PRE_EVENT_RESEARCH":"OUTCOME_REVIEW_REQUIRED",
   leadHours:(date(e.scheduledAt)-date(f.asOf))/3600000,
   expectation:f.prior,setup:f.observation,conditionalView:f.implication,countercase:f.countercase,nextTest:f.nextTest,limitations:f.limitations,
   actualReaction:"NOT_EVALUATED",earlierMarkers:[...new Set(g.slice(1).map(x=>x.f.marker))].filter(x=>x!==f.marker).slice(0,5)});
 }
 return result.sort((a,b)=>date(a.scheduledAt)-date(b.scheduledAt)).slice(0,8);
}
