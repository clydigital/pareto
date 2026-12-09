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
// Optional outcome payload on an existing source-checked calendar finding.
// Producer must run compareReaction on lawfully usable matched observations;
// this projection validates the receipt, not market data or causal claims.
const reactionWindows=["5M","30M","4H","CLOSE","NEXT_SESSION"];
const fixedMs={"5M":300000,"30M":1800000,"4H":14400000};
function parseEventOutcome(x,f,now){
 if(!x||f.evidence!=="SOURCE_CHECKED"||!f.views.includes("CHANGES")||!f.eventKey.startsWith("calendar:")||x.eventId!==f.eventKey.slice(9)||!marker(x.preparationMarker)||!f.sourceMarkers.includes(x.preparationMarker))return null;
 const scheduled=date(x.scheduledAt),released=date(x.releasedAt),observed=date(x.observedAt),review=date(f.asOf);
 if(![scheduled,released,observed,review].every(Number.isFinite)||released<scheduled||observed<released||observed>review||review>now||f.sourceDate!==new Date(released).toISOString().slice(0,10)||x.releaseBasis!=="OFFICIAL_FIRST_PRINT"||!safeLink(x.releaseUrl)||!f.sourceLinks.includes(x.releaseUrl)||!text(x.actual,700)||!text(x.interpretation,500)||!["CONSISTENT","CHALLENGED","MIXED","UNRESOLVED"].includes(x.judgment)||!Array.isArray(x.reactions)||x.reactions.length>20)return null;
 const rows=[],keys=new Set();
 for(const r of x.reactions){
  const end=date(r?.windowEnd),start=date(r?.windowStart),key=r?.instrument+"|"+r?.window;
  if(!r||!reactionWindows.includes(r.window)||!text(r.instrument,100)||!text(r.source,100)||!text(r.basis,100)||!["price","yield","spread"].includes(r.kind)||r.unit!==(r.kind==="price"?"percent":"basis_points")||!Number.isFinite(r.change)||r.status!=="MATCHED"||r.qualification!=="COMPARE_REACTION_EXECUTED"||start!==released||!Number.isFinite(end)||end<=start||end>review||end>start+7*DAY||!safeLink(r.url)||!f.sourceLinks.includes(r.url)||keys.has(key))return null;
  if(Object.hasOwn(fixedMs,r.window)){if(end-start!==fixedMs[r.window])return null;}
  else if(r.boundaryBasis!=="VERIFIED_VENUE_SESSION"||!sourceDay(r.session)||!safeLink(r.calendarUrl)||!f.sourceLinks.includes(r.calendarUrl))return null;
  keys.add(key);
  rows.push({instrument:r.instrument,source:r.source,basis:r.basis,kind:r.kind,unit:r.unit,change:r.change,window:r.window,windowStart:r.windowStart,windowEnd:r.windowEnd,url:r.url,status:"MATCHED",qualification:r.qualification,...(Object.hasOwn(fixedMs,r.window)?{}:{boundaryBasis:r.boundaryBasis,session:r.session,calendarUrl:r.calendarUrl})});
 }
 if(!rows.length&&x.judgment!=="UNRESOLVED")return null;
 const out={eventId:x.eventId,preparationMarker:x.preparationMarker,scheduledAt:x.scheduledAt,releasedAt:x.releasedAt,observedAt:x.observedAt,releaseBasis:x.releaseBasis,releaseUrl:x.releaseUrl,actual:x.actual,interpretation:x.interpretation,judgment:x.judgment,reactions:rows};
 return sensitive.test(JSON.stringify(out))?null:out;
}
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
 if(x.eventOutcome!==undefined){const outcome=parseEventOutcome(x.eventOutcome,f,now);if(!outcome)return null;f.eventOutcome=outcome;}
 return sensitive.test(JSON.stringify(f))?null:f;
}
export function splitAttention(body,now=Date.now()){
 if(typeof body!=="string"||!body.includes(MARK))return {body,findings:[],validation:"ABSENT"};
 const parts=body.split(MARK),plain=parts[0];
 if(parts.length!==2||!plain.trim()||parts[1].length>22000)return {body:plain,findings:[],validation:"INVALID",...(parts.slice(1).some(p=>(p.includes('"hotpicksV2"')||p.includes('"hotpicksV3"')))?{hotpicks_validation:"INVALID"}:{})};
 const result=parseAttentionBlock(parts[1],now);
 return {body:plain,...result,...(!result.hotpicks_validation&&(parts[1].includes('"hotpicksV2"')||parts[1].includes('"hotpicksV3"'))?{hotpicks_validation:"INVALID"}:{})};
}
// Optional Ideas Today edition on the existing Investigation attention handoff.
// The browser validates and displays analyst selection; it never ranks raw tickers.
const ideaLanes=["MACRO","CREATOR","AI16","EVENTS"];
const ideaFamilies=["ISSUER","OFFICIAL_MACRO","MARKET_TAPE","TRANSCRIPT","EVENT","QUANT","OTHER_PRIMARY"];
const ideaDirections=["BULLISH","BEARISH","RELATIVE","TWO_WAY","WAIT"];
function parseIdeasEdition(x,now){
 if(!x||x.version!==1||!sourceDay(x.session)||!["COMPLETE","PARTIAL","NO_QUALIFIED_IDEAS"].includes(x.status)||!Array.isArray(x.inputs)||x.inputs.length!==4||!["CURRENT","RETAINED","UNAVAILABLE"].includes(x.marketState)||!Array.isArray(x.ideas)||x.ideas.length>6||(x.marketState==="UNAVAILABLE"?x.marketRevision!==null:!Number.isSafeInteger(x.marketRevision)||x.marketRevision<1))return null;
 const as=date(x.asOf),until=date(x.validUntil);
 if(!Number.isFinite(as)||as>now||Date.parse(x.session)>as||!Number.isFinite(until)||until<=as||until-as>DAY)return null;
 const inputs=[];
 for(const lane of ideaLanes){const m=x.inputs.filter(i=>i?.lane===lane);if(m.length!==1)return null;const i=m[0];if(!["VERIFIED","RETAINED","UNAVAILABLE"].includes(i.state)||((i.state==="UNAVAILABLE")?i.marker!==null:!marker(i.marker)))return null;inputs.push({lane,state:i.state,marker:i.marker});}
 const complete=inputs.every(i=>i.state==="VERIFIED")&&x.marketState==="CURRENT";
 if(x.status!=="PARTIAL"&&!complete||x.status==="NO_QUALIFIED_IDEAS"&&x.ideas.length||x.status==="COMPLETE"&&!x.ideas.length)return null;
 const ideas=[],ids=new Set(),assets=new Set(),clusters=new Set();let primary=0,secondary=0;
 for(const i of x.ideas){
  if(!i||!id(i.id)||ids.has(i.id)||!id(i.instrument)||assets.has(i.instrument)||!id(i.cluster)||!text(i.title,120)||!["PRIMARY","SECONDARY"].includes(i.tier)||!["STOCK","TRANSCRIPT","MOVER","DIVERGENCE","CATALYST","TECHNICAL"].includes(i.category)||!ideaDirections.includes(i.direction)||!["LOW","MEDIUM"].includes(i.confidence)||!uniq(i.lenses,4,v=>lenses.includes(v))||!text(i.whyNow,350)||!text(i.confirmation,250)||!text(i.invalidation,250)||!text(i.countercase,250)||!text(i.limitation,200)||!Array.isArray(i.evidence)||i.evidence.length<1||i.evidence.length>4)return null;
  const expiry=date(i.reviewBy);if(!Number.isFinite(expiry)||expiry<=as||expiry>until)return null;
  const evidence=[];
  for(const e of i.evidence){
   const observed=date(e?.observedAt);
   if(!e||!id(e.root)||!ideaFamilies.includes(e.family)||!["SOURCE_CHECKED","ATTRIBUTED","RETAINED","RULES_EXECUTED"].includes(e.basis)||!marker(e.marker)||!safeLink(e.url)||!text(e.claim,220)||!Number.isFinite(observed)||observed>as)return null;
   if(e.family==="MARKET_TAPE"&&(e.session!==x.session||x.marketState!=="CURRENT")&&e.basis!=="RETAINED")return null;
   if(e.family==="TRANSCRIPT"&&!["ATTRIBUTED","RETAINED"].includes(e.basis))return null;
   evidence.push({root:e.root,family:e.family,basis:e.basis,marker:e.marker,url:e.url,claim:e.claim,observedAt:e.observedAt,session:e.family==="MARKET_TAPE"?e.session:null});
  }
  if(i.tier==="PRIMARY"){
   if(++primary>3||secondary||clusters.has(i.cluster)||new Set(evidence.filter(e=>e.basis!=="RETAINED").map(e=>e.root)).size<2||new Set(evidence.filter(e=>e.basis!=="RETAINED").map(e=>e.family)).size<2||!evidence.some(e=>["SOURCE_CHECKED","RULES_EXECUTED"].includes(e.basis)&&e.family!=="TRANSCRIPT"))return null;
   if(["MOVER","DIVERGENCE","TECHNICAL"].includes(i.category)&&(x.marketState!=="CURRENT"||!evidence.some(e=>e.family==="MARKET_TAPE"&&["SOURCE_CHECKED","RULES_EXECUTED"].includes(e.basis)&&e.session===x.session)))return null;
   clusters.add(i.cluster);
  }else if(++secondary>3)return null;
  ids.add(i.id);assets.add(i.instrument);
  ideas.push({id:i.id,instrument:i.instrument,cluster:i.cluster,title:i.title,tier:i.tier,category:i.category,direction:i.direction,confidence:i.confidence,lenses:i.lenses,whyNow:i.whyNow,confirmation:i.confirmation,invalidation:i.invalidation,countercase:i.countercase,limitation:i.limitation,reviewBy:i.reviewBy,evidence});
 }
 const out={version:1,session:x.session,status:x.status,asOf:x.asOf,validUntil:x.validUntil,inputs,marketState:x.marketState,marketRevision:x.marketRevision,ideas};
 return sensitive.test(JSON.stringify(out))?null:out;
}
export function readIdeasToday(reports,expectedSession,now=Date.now(),readState="READABLE"){
 const list=(reports??[]).filter(r=>r.lane==="INVESTIGATION"&&r.ideas_validation&&r.ideas_validation!=="ABSENT").sort((a,b)=>(Date.parse(b.loggedAt)||0)-(Date.parse(a.loggedAt)||0)||b.report_day.localeCompare(a.report_day)||a.marker.localeCompare(b.marker));
 const latest=list[0];if(!latest)return {state:"NOT_PUBLISHED",edition:null};
 if(latest.ideas_validation!=="VALID"||latest.status==="UNAVAILABLE")return {state:"INVALID_OR_UNAVAILABLE",edition:null,marker:latest.marker};
 const e=latest.ideas_today;
 if(!e)return {state:"INVALID_OR_UNAVAILABLE",edition:null,marker:latest.marker};
 const conflict=list.some(r=>r!==latest&&r.ideas_today?.asOf===e.asOf&&JSON.stringify(r.ideas_today)!==JSON.stringify(e));
 if(conflict)return {state:"CONFLICT",edition:null,marker:latest.marker};
 if(list.some(r=>r.ideas_validation==="VALID"&&date(r.ideas_today?.asOf)>date(e.asOf)))return {state:"REVIEW_DUE",edition:e,marker:latest.marker,active:[]};
 const retained=readState!=="READABLE"||e.session!==expectedSession||date(e.validUntil)<=now;
 return {state:retained?"REVIEW_DUE":e.status,edition:e,marker:latest.marker,active:retained?[]:e.ideas.filter(i=>date(i.reviewBy)>now)};
}
// Hotpicks v2: separate optional trading and editorial sections. This is an
// admission/ranking reader, not a source acquisition or trading engine.
const hpWeights={catalyst:25,technical:25,mechanism:20,relative:15,attention:10,tradability:5};
const hpClasses=["STOCK","FX","INDEX","COMMODITY","CRYPTO"];
const hpReadiness=["DISCOVERED","RESEARCH_WATCH","CONDITIONAL_SETUP","INVALIDATED","EXPIRED"];
const hpSetups=["LONG_WATCH","SHORT_WATCH","BREAKOUT_WATCH","REVERSAL_WATCH","EVENT_WATCH","RELATIVE_WATCH"];
function hpEvidence(raw,as){
 if(!Array.isArray(raw)||!raw.length||raw.length>4)return null;
 const out=[];
 for(const e of raw){
  const t=date(e?.observedAt);
  if(!e||!id(e.root)||![...ideaFamilies,"ATTENTION"].includes(e.family)||!["SOURCE_CHECKED","ATTRIBUTED","RETAINED","RULES_EXECUTED"].includes(e.basis)||!marker(e.marker)||!safeLink(e.url)||!text(e.claim,220)||!Number.isFinite(t)||t>as)return null;
  if(["TRANSCRIPT","ATTENTION"].includes(e.family)&&!["ATTRIBUTED","RETAINED"].includes(e.basis))return null;
  if(e.family==="MARKET_TAPE"&&(!sourceDay(e.session)||Date.parse(e.session)>t))return null;
  out.push({root:e.root,family:e.family,basis:e.basis,marker:e.marker,url:e.url,claim:e.claim,observedAt:e.observedAt,...(e.family==="MARKET_TAPE"?{session:e.session}:{})});
 }
 return out;
}
function hpIdentity(i){
 if(!hpClasses.includes(i.assetClass)||!text(i.venue,48)||!/^([A-Z]{3}|USDT|USDC)$/.test(i.currency??"")||!id(i.instrument)||!safeLink(i.identityUrl))return false;
 const formats={STOCK:/^[A-Z][A-Z0-9]{1,11}:[A-Z0-9][A-Z0-9.-]{0,14}$/,FX:/^FX:[A-Z]{6}$/,INDEX:/^INDEX:[A-Z0-9][A-Z0-9.-]{0,20}$/,COMMODITY:/^COMMODITY:[A-Z0-9][A-Z0-9.-]{0,20}$/,CRYPTO:/^CRYPTO:[A-Z0-9]{2,15}-[A-Z0-9]{3,5}$/};
 return formats[i.assetClass].test(i.instrument)&&!(i.assetClass==="STOCK"&&/^(FX|INDEX|COMMODITY|CRYPTO):/.test(i.instrument))&&!(i.assetClass==="FX"&&i.instrument.slice(-3)!==i.currency)&&!(i.assetClass==="CRYPTO"&&i.instrument.split("-").at(-1)!==i.currency);
}
function hpChart(u){
 if(u==null)return null;
 if(!safeLink(u))return null;
 try{const x=new URL(u);return x.hostname==="www.tradingview.com"&&/^\/symbols\/[A-Za-z0-9_.-]{2,80}\/?$/.test(x.pathname)&&!x.search&&!x.hash?x.href:null;}catch{return null;}
}
function hpWatch(i,as,until,session){
 if(!i||!id(i.id)||!id(i.cluster)||!hpIdentity(i)||!text(i.title,100)||!hpReadiness.includes(i.readiness)||!hpSetups.includes(i.setup)||!ideaDirections.includes(i.direction)||!["LOW","MEDIUM"].includes(i.confidence)||!text(i.horizon,80)||!text(i.whyNow,320)||!text(i.confirmation,220)||!text(i.invalidation,220)||!text(i.countercase,220)||!text(i.limitation,180))return null;
 const review=date(i.reviewBy);
 if(!Number.isFinite(review)||review<=as||review>until)return null;
 const evidence=hpEvidence(i.evidence,as);
 if(!evidence)return null;
 const components={};
 if(!i.components||Object.keys(i.components).length!==6)return null;
 for(const k of Object.keys(hpWeights)){const v=i.components[k];if(v!==null&&![0,0.5,1].includes(v))return null;components[k]=v;}
 const nonRetained=evidence.filter(e=>e.basis!=="RETAINED");
 const independent=new Set(nonRetained.map(e=>e.root)).size>=2&&new Set(nonRetained.map(e=>e.family)).size>=2;
 const fact=nonRetained.some(e=>["SOURCE_CHECKED","RULES_EXECUTED"].includes(e.basis)&&!["TRANSCRIPT","ATTENTION"].includes(e.family));
 const tape=nonRetained.some(e=>e.family==="MARKET_TAPE"&&["SOURCE_CHECKED","RULES_EXECUTED"].includes(e.basis)&&e.session===session&&as-date(e.observedAt)<=4*DAY);
 // Unknown or unqualified evidence cannot earn technical/relative points.
 if(!tape){components.technical=null;components.relative=null;}
 if(!nonRetained.some(e=>e.family==="ATTENTION"))components.attention=null;
 if(!fact)components.mechanism=null;
 const chartUrl=hpChart(i.chartUrl);
 if(i.chartUrl!=null&&!chartUrl)return null;
 let readiness=i.readiness;
 if(readiness==="RESEARCH_WATCH"&&!fact&&!nonRetained.some(e=>e.family==="TRANSCRIPT"))readiness="DISCOVERED";
 // No automated trigger-observed state until a qualified live evaluator exists.
 if(readiness==="CONDITIONAL_SETUP"&&(!independent||!fact||!tape||i.assetClass!=="STOCK"||!i.instrument.startsWith("US:")||!["BULLISH","BEARISH","RELATIVE"].includes(i.direction)||!Number.isFinite(components.technical)||components.technical<0.5||!Number.isFinite(components.tradability)||components.tradability<0.5))readiness="RESEARCH_WATCH";
 const points=Object.keys(hpWeights).reduce((n,k)=>n+(components[k]??0)*hpWeights[k],0);
 const out={id:i.id,cluster:i.cluster,instrument:i.instrument,assetClass:i.assetClass,venue:i.venue,currency:i.currency,identityUrl:i.identityUrl,title:i.title,readiness,setup:i.setup,direction:i.direction,confidence:i.confidence,horizon:i.horizon,whyNow:i.whyNow,confirmation:i.confirmation,invalidation:i.invalidation,countercase:i.countercase,limitation:i.limitation,reviewBy:i.reviewBy,chartUrl,evidence,components,points,coverage:Object.values(components).filter(v=>v!==null).length};
 return sensitive.test(JSON.stringify(out))?null:out;
}
function hpStory(i,as){
 if(!i||!id(i.id)||!["COTD","OB","LIVESTREAM"].includes(i.format)||!text(i.headline,140)||!text(i.whyNow,300)||!text(i.angle,250)||!text(i.check,250))return null;
 const evidence=hpEvidence(i.evidence,as);
 if(!evidence||!evidence.some(e=>e.basis==="SOURCE_CHECKED"&&!["TRANSCRIPT","ATTENTION"].includes(e.family)))return null;
 const out={id:i.id,format:i.format,headline:i.headline,whyNow:i.whyNow,angle:i.angle,check:i.check,evidence};
 return sensitive.test(JSON.stringify(out))?null:out;
}
function hpSection(raw,max,parse,key){
 if(!Array.isArray(raw)||raw.length>max)return {state:"INVALID",rows:[],rejected:0};
 const parsed=raw.map(parse),counts=new Map();
 for(const x of parsed.filter(Boolean))for(const k of key(x))counts.set(k,(counts.get(k)??0)+1);
 const rows=parsed.filter(x=>x&&key(x).every(k=>counts.get(k)===1));
 return {state:rows.length===raw.length?"VALID":rows.length?"PARTIAL":"INVALID",rows,rejected:raw.length-rows.length};
}
function parseHotpicksV2(x,now){
 if(!x||x.version!==2||!sourceDay(x.session)||!["COMPLETE","PARTIAL"].includes(x.status))return null;
 const as=date(x.asOf),until=date(x.validUntil);
 if(!Number.isFinite(as)||as>now||Date.parse(x.session)>as||!Number.isFinite(until)||until<=as||until-as>DAY)return null;
 if(!Array.isArray(x.inputs)||x.inputs.length!==4)return null;
 const inputs=[];
 for(const lane of ideaLanes){const a=x.inputs.filter(i=>i?.lane===lane);if(a.length!==1)return null;const i=a[0];if(!["VERIFIED","RETAINED","UNAVAILABLE"].includes(i.state)||(i.state==="UNAVAILABLE"?i.marker!==null:!marker(i.marker)))return null;inputs.push({lane,state:i.state,marker:i.marker});}
 if(x.status==="COMPLETE"&&inputs.some(i=>i.state!=="VERIFIED"))return null;
 const watches=hpSection(x.watches,8,i=>hpWatch(i,as,until,x.session),i=>["id:"+i.id,"asset:"+i.instrument]);
 watches.rows.sort((a,b)=>b.points-a.points||a.instrument.localeCompare(b.instrument));
 const stories=hpSection(x.stories,3,i=>hpStory(i,as),i=>[i.id]);
 return {version:2,session:x.session,asOf:x.asOf,validUntil:x.validUntil,status:x.status,inputs,watches,stories};
}
// V3 shares source metadata across up to eight detailed watches and twelve
// compact discovery rows. No change to the outer report size or permissions.
const hpTypes=["COMMON","ADR","ETF","INDEX","FX","SPOT_COMMODITY","CRYPTO"];
function hpType(i){return hpTypes.includes(i.instrumentType)&&({COMMON:"STOCK",ADR:"STOCK",ETF:"STOCK",INDEX:"INDEX",FX:"FX",SPOT_COMMODITY:"COMMODITY",CRYPTO:"CRYPTO"})[i.instrumentType]===i.assetClass;}
function hpCatalog(raw,as){
 const map=new Map(),duplicates=new Set();
 if(!Array.isArray(raw)||raw.length>40)return map;
 for(const e of raw){if(!e||!id(e.id))continue;if(map.has(e.id)||duplicates.has(e.id)){map.delete(e.id);duplicates.add(e.id);continue;}const v=hpEvidence([{...e,claim:"Source reference"}],as)?.[0];if(v)map.set(e.id,v);}
 return map;
}
function hpRefs(raw,catalog){
 if(!Array.isArray(raw)||!raw.length||raw.length>4||new Set(raw.map(r=>r?.ref)).size!==raw.length)return null;
 const out=[];for(const r of raw){if(!r||!catalog.has(r.ref)||!text(r.claim,220))return null;out.push({...catalog.get(r.ref),claim:r.claim});}return out;
}
function hpCompact(i,as,until,catalog){
 if(!i||!id(i.id)||!id(i.cluster)||!hpIdentity(i)||!hpType(i)||!hpSetups.includes(i.setup)||!ideaDirections.includes(i.direction)||!text(i.title,100)||!text(i.whyNow,240)||!text(i.confirmation,180))return null;
 const review=date(i.reviewBy),evidence=hpRefs(i.refs,catalog);if(!Number.isFinite(review)||review<=as||review>until||!evidence)return null;
 const out={id:i.id,cluster:i.cluster,instrument:i.instrument,assetClass:i.assetClass,instrumentType:i.instrumentType,venue:i.venue,currency:i.currency,identityUrl:i.identityUrl,title:i.title,setup:i.setup,direction:i.direction,whyNow:i.whyNow,confirmation:i.confirmation,reviewBy:i.reviewBy,evidence,readiness:"DISCOVERED",compact:true};
 return sensitive.test(JSON.stringify(out))?null:out;
}
function parseHotpicksV3(x,now){
 if(!x||x.version!==3)return null;
 const as=date(x.asOf),until=date(x.validUntil);
 if(!Number.isFinite(as)||!Number.isFinite(until))return null;
 const catalog=hpCatalog(x.sources,as);
 // Validate the same edition metadata with the legacy parser; independently
 // admit each section so one bad source reference cannot blank other ideas.
 const e=parseHotpicksV2({...x,version:2,watches:[],stories:[]},now);if(!e)return null;
 const keys=i=>["id:"+i.id,"asset:"+i.instrument];
 e.watches=hpSection(x.watches,8,i=>{
  if(!i||!hpType(i))return null;const evidence=hpRefs(i.refs,catalog);if(!evidence)return null;
  const w=hpWatch({...i,evidence},as,until,x.session);
  if(!w)return null;
  // The first V3 release has no separately qualified ETF liquidity/market contract.
  if(w.readiness==="CONDITIONAL_SETUP"&&i.instrumentType==="ETF")w.readiness="RESEARCH_WATCH";
  return {...w,instrumentType:i.instrumentType};
 },keys);
 const detailKeys=new Set(e.watches.rows.flatMap(keys));
 e.leads=hpSection(x.leads,12,i=>{const v=hpCompact(i,as,until,catalog);return v&&!keys(v).some(k=>detailKeys.has(k))?v:null;},keys);
 e.stories=hpSection(x.stories,3,i=>i?hpStory({...i,evidence:hpRefs(i.refs,catalog)},as):null,i=>[i.id]);
 const readiness={CONDITIONAL_SETUP:0,RESEARCH_WATCH:1,DISCOVERED:2,INVALIDATED:3,EXPIRED:4};
 e.watches.rows.sort((a,b)=>readiness[a.readiness]-readiness[b.readiness]||b.points-a.points||a.instrument.localeCompare(b.instrument));
 e.version=3;
 return e;
}
export function readHotpicksV2(reports,expectedSession,now=Date.now(),readState="READABLE"){
 const list=(reports??[]).filter(r=>r.lane==="INVESTIGATION"&&r.hotpicks_validation&&r.hotpicks_validation!=="ABSENT").sort((a,b)=>(Date.parse(b.loggedAt)||0)-(Date.parse(a.loggedAt)||0)||b.report_day.localeCompare(a.report_day)||a.marker.localeCompare(b.marker));
 if(!list.length)return {state:"NOT_PUBLISHED",watches:null,stories:null};
 const latest=list[0],valid=list.filter(r=>r.hotpicks_validation==="VALID"&&r.status!=="UNAVAILABLE"&&r.hotpicks_v2);
 const resolve=section=>{
  const candidates=valid.filter(r=>r.hotpicks_v2[section]&&r.hotpicks_v2[section].state!=="INVALID");
  if(!candidates.length)return null;
  const chosen=candidates[0],e=chosen.hotpicks_v2;
  const conflict=candidates.some(r=>r!==chosen&&r.hotpicks_v2.asOf===e.asOf&&JSON.stringify(r.hotpicks_v2[section])!==JSON.stringify(e[section]));
  if(conflict)return {state:"CONFLICT",rows:[],marker:chosen.marker};
  const retained=readState!=="READABLE"||chosen!==latest||date(e.validUntil)<=now||candidates.some(r=>date(r.hotpicks_v2.asOf)>date(e.asOf));
  const rows=e[section].rows.map(i=>{
   if(section==="stories")return i;
   const due=retained||date(i.reviewBy)<=now;
   const tapeDue=i.readiness==="CONDITIONAL_SETUP"&&e.session!==expectedSession;
   return {...i,displayState:due?"REVIEW_DUE":tapeDue?"RESEARCH_WATCH":i.readiness};
  });
  return {state:retained?"REVIEW_DUE":e[section].state==="PARTIAL"||e.status==="PARTIAL"?"PARTIAL":"CURRENT",rows,marker:chosen.marker,asOf:e.asOf,validUntil:e.validUntil,rejected:e[section].rejected,inputs:e.inputs};
 };
 return {state:latest.hotpicks_validation==="VALID"?"PUBLISHED":"LATEST_INVALID",watches:resolve("watches"),leads:resolve("leads"),stories:resolve("stories")};
}

// Gap dispositions reuse the delivered research packet, not a second writer.
// Only an explicit, source-dated transition can count as a reported closure.
const gapCauses=["ACQUISITION","FRESHNESS","CALCULATION","QUALIFICATION","PUBLICATION","ACCESS","GENUINE_UNCERTAINTY"];
const gapStates=["OPEN","IN_PROGRESS","RESOLVED","DEFERRED","NOT_DUE","ACCESS_REQUIRED","UNVERIFIED"];
const gapOwners=["MACRO","COLLECTOR","AI16","EVENTS","CREATOR","INVESTIGATION","POWERSTACK","PUBLICATION","OWNER"];
const gapChecks=["NOT_VERIFIED","SOURCE_CHECKED","QUALIFICATION_CHECKED","READBACK_CHECKED"];
const gapKey=x=>typeof x==="string"&&/^[a-z0-9][a-z0-9_.:-]{0,79}$/.test(x);
function parseGapReview(p,now){
 if(!p||p.version!==1||!Number.isFinite(date(p.asOf))||date(p.asOf)>now||!Array.isArray(p.rows)||p.rows.length>3)return null;
 const keys=new Set(),rows=[];
 for(const x of p.rows){
  if(!x||!gapKey(x.key)||keys.has(x.key)||!["PARETO","POWERSTACK","SHARED"].includes(x.product)||!["P0","P1","P2","P3"].includes(x.priority)||!gapCauses.includes(x.cause)||!gapStates.includes(x.status)||!gapOwners.includes(x.owner)||!gapChecks.includes(x.verification)||!text(x.area,100)||!text(x.impact,220)||!text(x.closureTest,220)||!text(x.evidence,300)||!(x.sourceDate===null||sourceDay(x.sourceDate)&&Date.parse(x.sourceDate)<=date(p.asOf))||!(x.priorMarker===null||marker(x.priorMarker))||!Array.isArray(x.sourceLinks)||x.sourceLinks.length>3||!x.sourceLinks.every(safeLink)||new Set(x.sourceLinks).size!==x.sourceLinks.length)return null;
  if(x.status==="RESOLVED"){
   if(!x.priorMarker||!x.sourceDate||x.verification==="NOT_VERIFIED"||x.reviewBy!==null||x.verification==="SOURCE_CHECKED"&&!x.sourceLinks.length)return null;
   if(["PUBLICATION","ACCESS"].includes(x.cause)&&x.verification!=="READBACK_CHECKED"||["QUALIFICATION","CALCULATION"].includes(x.cause)&&x.verification!=="QUALIFICATION_CHECKED")return null;
  }else if(!Number.isFinite(date(x.reviewBy))||date(x.reviewBy)<=date(p.asOf)||date(x.reviewBy)-date(p.asOf)>7*DAY)return null;
  const r={key:x.key,product:x.product,area:x.area,priority:x.priority,cause:x.cause,owner:x.owner,status:x.status,impact:x.impact,closureTest:x.closureTest,evidence:x.evidence,sourceDate:x.sourceDate,priorMarker:x.priorMarker,reviewBy:x.reviewBy,verification:x.verification,sourceLinks:x.sourceLinks};
  if(sensitive.test(JSON.stringify(r)))return null;
  keys.add(r.key);rows.push(r);
 }
 return {version:1,asOf:p.asOf,rows};
}
export function gapHistory(reports,now=Date.now()){
 const result={status:"NO_REVIEW_RECEIPTS",rows:[],receipts:0,invalid:0,conflicts:0,reportedResolved:0,unlinked:0,open:0,reviewDue:0};
 const byKey=new Map(),seen=new Map(),bad=new Set();
 for(const r of (Array.isArray(reports)?reports:[]).slice(0,150)){
  if(!r||r.lane!=="INVESTIGATION"||!marker(r.marker)||r.status==="UNAVAILABLE")continue;
  if(r.gap_validation==="INVALID"){result.invalid++;continue;}
  if(r.gap_validation!=="VALID")continue;
  const p=parseGapReview(r.gap_review,now);
  if(!p){result.invalid++;continue;}
  const sig=JSON.stringify(p);
  if(seen.has(r.marker)){if(seen.get(r.marker).sig!==sig)bad.add(r.marker);continue;}
  seen.set(r.marker,{sig,p});
 }
 for(const [m,{p}] of seen){if(bad.has(m)){result.conflicts++;continue;}result.receipts++;
  for(const row of p.rows){const g=byKey.get(row.key)??[];g.push({...row,marker:m,asOf:p.asOf});byKey.set(row.key,g);}
 }
 for(const rows of byKey.values()){
  rows.sort((a,b)=>date(b.asOf)-date(a.asOf)||a.marker.localeCompare(b.marker));
  const latest=rows[0],sig=x=>{const {marker,...rest}=x;return JSON.stringify(rest);};
  if(rows.some(x=>date(x.asOf)===date(latest.asOf)&&sig(x)!==sig(latest))){result.conflicts++;continue;}
  const prior=rows.find(x=>x.marker===latest.priorMarker&&date(x.asOf)<date(latest.asOf)&&x.product===latest.product&&x.cause===latest.cause);
  const linked=!!prior,closure=latest.status==="RESOLVED"&&linked&&prior.status!=="RESOLVED"&&prior.status!=="NOT_DUE";
  const state=latest.status==="RESOLVED"?(closure?"REPORTED_RESOLVED":"UNLINKED_CLOSURE"):latest.status;
  if(closure)result.reportedResolved++;else if(state==="UNLINKED_CLOSURE")result.unlinked++;else if(!["NOT_DUE","ACCESS_REQUIRED"].includes(state))result.open++;
  const due=state!=="REPORTED_RESOLVED"&&Number.isFinite(date(latest.reviewBy))&&date(latest.reviewBy)<=now;if(due)result.reviewDue++;
  result.rows.push({...latest,state,linked,due,history:rows.slice(0,8).map(x=>({marker:x.marker,asOf:x.asOf,status:x.status,verification:x.verification}))});
 }
 result.rows.sort((a,b)=>a.priority.localeCompare(b.priority)||date(b.asOf)-date(a.asOf)||a.key.localeCompare(b.key));
 if(result.receipts)result.status="BOUNDED_REPORT_HISTORY";
 return result;
}

// Industry reviews are analyst-authored, not inferred from headline counts.
// Fixed hypotheses are research questions, never seeded market judgments.
export const industryThemes=[
 {id:"nuclear",label:"Nuclear & uranium",test:"Licensing, funded capacity, fuel contracts and actual delivery",watch:"SMR · CCJ · LEU · BWXT · CEG"},
 {id:"grid",label:"Power & grid",test:"Transformer lead times, orders, backlog conversion, power contracts",watch:"GEV · PWR · ETN · VST · NVT"},
 {id:"water",label:"Water & cooling",test:"Treatment orders, cooling adoption, margins and capacity",watch:"XYL · VRT · VMI · PNR"},
 {id:"ai-infrastructure",label:"AI infrastructure",test:"Utilization, customer commitments, financing and cancellations",watch:"CRWV · CRDO · AVGO · ANET"},
 {id:"semiconductors",label:"Semiconductors & memory",test:"HBM/DRAM/NAND prices, orders, inventory and export policy",watch:"MU · SNDK · TSM · NVDA"},
 {id:"robotics",label:"Robotics & automation",test:"Paid deployments, repeat orders and unit economics",watch:"SYM · TSLA · TER · ROK"},
 {id:"minerals",label:"Critical minerals",test:"Supply deficits, project funding, production and realized prices",watch:"FCX · SCCO · MP · UUUU"},
 {id:"energy",label:"Oil, LNG & offshore",test:"Physical flows, service contracts, freight and production",watch:"XOM · LNG · SLB · BKR · STNG"},
 {id:"malaysia",label:"Malaysia & infrastructure",test:"Awarded contracts, regulated tariffs and project cash conversion",watch:"Dayang · Tenaga · YTL Power"},
 {id:"agriculture",label:"Agriculture & fertilisers",test:"Crop/fertiliser supply, realized prices, inventory and margins",watch:"CF · NTR · BG · CTVA"},
 {id:"cybersecurity",label:"Cybersecurity",test:"Contract growth, retention, billings and margin conversion",watch:"CRWD · PANW · FTNT · ZS"}
];
const industryIds=new Set(industryThemes.map(x=>x.id));
function parseIndustryReview(p,now){
 if(!p||p.version!==1||!Number.isFinite(date(p.asOf))||date(p.asOf)>now||!Array.isArray(p.rows)||p.rows.length>3)return null;
 const keys=new Set(),rows=[];
 for(const x of p.rows){
  if(!x||!industryIds.has(x.theme)||keys.has(x.theme)||!["BASELINE","STRENGTHENED","WEAKENED","UNCHANGED","UNRESOLVED"].includes(x.state)||!text(x.prior,220)||!text(x.thesis,260)||!text(x.tailwind,220)||!text(x.headwind,220)||!text(x.valuation,180)||!text(x.nextTest,220)||!text(x.limitations,180)||!sourceDay(x.sourceDate)||Date.parse(x.sourceDate)>date(p.asOf)||!Number.isFinite(date(x.reviewBy))||date(x.reviewBy)<=date(p.asOf)||date(x.reviewBy)-date(p.asOf)>7*DAY||!uniq(x.sourceLinks,3,safeLink)||!["SOURCE_CHECKED","UNRESOLVED"].includes(x.verification)||!Array.isArray(x.beneficiaries)||x.beneficiaries.length>4)return null;
  if(!(x.priorMarker===null||marker(x.priorMarker))||x.state==="BASELINE"&&x.priorMarker!==null||["STRENGTHENED","WEAKENED","UNCHANGED"].includes(x.state)&&(!x.priorMarker||x.verification!=="SOURCE_CHECKED")||x.state==="BASELINE"&&x.verification!=="SOURCE_CHECKED")return null;
  // Aggregator wrappers are discovery links, not original evidence.
  if(x.sourceLinks.some(u=>new URL(u).hostname==="news.google.com"))return null;
  const candidates=[],seen=new Set();
  for(const c of x.beneficiaries){
   if(!c||typeof c.instrument!=="string"||!/^(US|MY):[A-Z0-9][A-Z0-9.-]{0,15}$/.test(c.instrument)||seen.has(c.instrument)||!text(c.exposure,150)||!["VERIFIED","TO_VERIFY"].includes(c.status))return null;
   if(c.status==="VERIFIED"&&x.verification!=="SOURCE_CHECKED")return null;
   seen.add(c.instrument);candidates.push({instrument:c.instrument,exposure:c.exposure,status:c.status});
  }
  const r={theme:x.theme,state:x.state,priorMarker:x.priorMarker,prior:x.prior,thesis:x.thesis,tailwind:x.tailwind,headwind:x.headwind,valuation:x.valuation,beneficiaries:candidates,nextTest:x.nextTest,limitations:x.limitations,sourceDate:x.sourceDate,reviewBy:x.reviewBy,verification:x.verification,sourceLinks:x.sourceLinks};
  if(sensitive.test(JSON.stringify(r)))return null;
  keys.add(x.theme);rows.push(r);
 }
 return {version:1,asOf:p.asOf,rows};
}
export function industryThesisHistory(reports,now=Date.now()){
 const seen=new Map(),bad=new Set(),group=new Map();let invalid=0,conflicts=0,receipts=0;
 for(const r of (Array.isArray(reports)?reports:[]).slice(0,150)){
  if(r?.lane!=="INVESTIGATION"||r.status==="UNAVAILABLE"||!marker(r.marker))continue;
  if(r.industry_validation==="INVALID"){invalid++;continue;}
  if(r.industry_validation!=="VALID")continue;
  const p=parseIndustryReview(r.industry_review,now);if(!p){invalid++;continue;}
  const sig=JSON.stringify(p);if(seen.has(r.marker)){if(seen.get(r.marker).sig!==sig)bad.add(r.marker);continue;}
  seen.set(r.marker,{p,sig});
 }
 for(const [m,{p}] of seen){if(bad.has(m)){conflicts++;continue;}receipts++;for(const r of p.rows){const a=group.get(r.theme)??[];a.push({...r,marker:m,asOf:p.asOf});group.set(r.theme,a);}}
 const rows=industryThemes.map(theme=>{
  const a=(group.get(theme.id)??[]).sort((x,y)=>date(y.asOf)-date(x.asOf)||x.marker.localeCompare(y.marker));
  if(!a.length)return {...theme,review:null,status:"UNASSESSED",history:[]};
  const r=a[0],sig=x=>{const {marker,...rest}=x;return JSON.stringify(rest);};
  if(a.some(x=>date(x.asOf)===date(r.asOf)&&sig(x)!==sig(r))){conflicts++;return {...theme,review:null,status:"CONFLICT",history:[]};}
  const prior=a.find(x=>x.marker===r.priorMarker&&date(x.asOf)<date(r.asOf));
  const linked=!!prior,requiresPrior=["STRENGTHENED","WEAKENED","UNCHANGED"].includes(r.state);
  const status=requiresPrior&&!linked?"UNLINKED_REVIEW":date(r.reviewBy)<=now?"REVIEW_DUE":r.state;
  return {...theme,status,review:{...r,linked},history:a.slice(0,8).map(x=>({marker:x.marker,asOf:x.asOf,state:x.state}))};
 });
 return {version:1,receipts,invalid,conflicts,rows,assessed:rows.filter(x=>x.review!==null).length};
}

function parseAttentionBlock(raw,now){
 try{if(typeof raw!=="string"||raw.length>22000)throw Error();const p=JSON.parse(raw);if(p?.version!==1||!Array.isArray(p.findings)||p.findings.length>4)throw Error();
 const findings=p.findings.map(x=>parseFinding(x,now));
 if(findings.some(x=>!x)||new Set(findings.map(x=>x.eventKey)).size!==findings.length)throw Error();
 const ideas=p.ideasToday===undefined?null:parseIdeasEdition(p.ideasToday,now);
 const hotpicks=p.hotpicksV3!==undefined?parseHotpicksV3(p.hotpicksV3,now):p.hotpicksV2===undefined?null:parseHotpicksV2(p.hotpicksV2,now);
 const gaps=p.gapReview===undefined?null:parseGapReview(p.gapReview,now);
 const industry=p.industryReview===undefined?null:parseIndustryReview(p.industryReview,now);
 return {findings,validation:"VALID",industry_review:industry,industry_validation:p.industryReview===undefined?"ABSENT":industry?"VALID":"INVALID",gap_review:gaps,gap_validation:p.gapReview===undefined?"ABSENT":gaps?"VALID":"INVALID",ideas_today:ideas,ideas_validation:p.ideasToday===undefined?"ABSENT":ideas?"VALID":"INVALID",hotpicks_v2:hotpicks,hotpicks_validation:p.hotpicksV3===undefined&&p.hotpicksV2===undefined?"ABSENT":hotpicks?"VALID":"INVALID"};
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
  out.push({marker:r.marker,lane:r.lane,status:r.status,report_day:r.report_day,archivedAttention:true,attention_findings:a.findings,attention_validation:a.validation,gap_review:a.gap_review??null,gap_validation:a.gap_validation??"ABSENT",industry_review:a.industry_review??null,industry_validation:a.industry_validation??"ABSENT"});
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
  if(byId.has(e.id)&&(date(byId.get(e.id).scheduledAt)!==t||byId.get(e.id).scheduleUrl!==e.scheduleUrl))conflicts.add(e.id);
  byId.set(e.id,e);
 }
 const groups=new Map(),outcomes=new Map();
 for(const s of journey.stories.slice(0,8))for(const f of (s.entries??[]).slice(0,8)){
  if(!f.eventKey?.startsWith("calendar:")||!marker(f.marker))continue;
  const k=f.eventKey.slice(9),e=byId.get(k),t=date(f.asOf);
  if(!e||conflicts.has(k)||!Number.isFinite(t)||t>now)continue;
  if(f.eventOutcome){
   if(date(f.eventOutcome.scheduledAt)!==date(e.scheduledAt)||t<date(e.scheduledAt))continue;
   const g=outcomes.get(k)??[];g.push(f);outcomes.set(k,g);continue;
  }
  if(t>=date(e.scheduledAt)||!f.sourceLinks?.includes(e.scheduleUrl))continue;
  const g=groups.get(k)??[];g.push({f,e});groups.set(k,g);
 }
 const result=[];
 for(const [key,g] of groups){
  g.sort((a,b)=>date(b.f.asOf)-date(a.f.asOf)||a.f.marker.localeCompare(b.f.marker));
  const sig=x=>JSON.stringify([x.f.prior,x.f.observation,x.f.implication,x.f.countercase,x.f.nextTest,x.f.limitations,x.f.baseline.id]);
  const valid=g.filter(x=>!g.some(y=>date(y.f.asOf)===date(x.f.asOf)&&sig(x)!==sig(y)));
  if(!valid.length)continue;
  const os=(outcomes.get(key)??[]).flatMap(f=>{
   const p=valid.find(x=>(x.f.reportMarkers??[x.f.marker]).includes(f.eventOutcome.preparationMarker)&&x.f.baseline.id===f.baseline.id&&date(x.f.asOf)<date(f.eventOutcome.releasedAt));
   return p?[{f,p}]:[];
  }).sort((a,b)=>date(b.f.asOf)-date(a.f.asOf)||a.f.marker.localeCompare(b.f.marker));
  const latest=os[0],conflict=latest&&os.some(x=>date(x.f.asOf)===date(latest.f.asOf)&&JSON.stringify(x.f.eventOutcome)!==JSON.stringify(latest.f.eventOutcome));
  const linked=latest&&!conflict?latest:null,{f,e}=linked?.p??valid[0],outcome=linked?.f.eventOutcome??null;
  const measured=outcome?[...new Set(outcome.reactions.map(r=>r.window))]:[];
  result.push({eventId:e.id,title:e.title,scheduledAt:e.scheduledAt,scheduleUrl:e.scheduleUrl,
   preparedAt:f.asOf,sourceDate:f.sourceDate,marker:outcome?.preparationMarker??f.marker,storyTitle:f.baseline.title,
   state:now<date(e.scheduledAt)?"PRE_EVENT_RESEARCH":outcome?"OUTCOME_REVIEWED":"OUTCOME_REVIEW_REQUIRED",
   leadHours:(date(e.scheduledAt)-date(f.asOf))/3600000,
   expectation:f.prior,setup:f.observation,conditionalView:f.implication,countercase:f.countercase,nextTest:f.nextTest,limitations:f.limitations,
   actualReaction:!outcome?"NOT_EVALUATED":outcome.reactions.length?"MATCHED_OBSERVATIONS":"UNAVAILABLE",
   outcome:outcome?{...outcome,marker:linked.f.marker,asOf:linked.f.asOf,limitations:linked.f.limitations,countercase:linked.f.countercase,nextTest:linked.f.nextTest,missingWindows:reactionWindows.filter(w=>!measured.includes(w))}:null,
   earlierMarkers:[...new Set(valid.map(x=>x.f.marker))].filter(x=>x!==(outcome?.preparationMarker??f.marker)).slice(0,5)});
 }
 return result.sort((a,b)=>date(a.scheduledAt)-date(b.scheduledAt)).slice(0,8);
}
