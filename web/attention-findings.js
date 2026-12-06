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
