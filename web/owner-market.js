// Unified desk session. Public research requires no account; an authorized
// owner session automatically adds market observations without a mode switch.
// Existing Supabase RLS/Google PKCE remain the authorization boundary.
import {PROJECT,PUBLIC_KEY} from "./hosted-config.js";
import {expectedCollectionSlot,isCollectionSlot} from "./collection-schedule.js";
import {sharedMarket} from "./shared-market.js";
import {CALLBACK,STORAGE_KEY,createFlow,consumeCallback,isDeskEntry,safeDeskHash} from "./hosted-pkce.js";
const marketKeys=["rows","bulkMarket","coverage","priceCoverage","quoteCoverage","compassQuotes","compassQuoteCoverage","technicalChanges","quantReadiness","quantRetrospective","radar","bulkReceipt","marketReceipt","sharedMarket","sharedHistoryRows","sharedBridgeRows","universeDaily","ecbReference","publicOpportunities","officialExtensions"];
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x));
// Recompute scheduled-slot health at read time, even if the market snapshot
// is from a prior session. Never certify a manual import as a schedule.
export function refreshCollectionWatchdog(receipt,now=Date.now()){
 if(!receipt||typeof receipt!=="object"||Array.isArray(receipt))return null;
 const due=expectedCollectionSlot(now);
 const stamp=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=now?new Date(x).toISOString():null;
 const last=stamp(receipt.lastScheduledCommitAt),slot=stamp(receipt.lastScheduledSlot),allowed=new Set(["ACQUIRED","UPDATED","UNCHANGED","CACHED","NOT_DUE","NO_NEW_DATA","FAILED","SIZE_LIMIT_RETAINED","NOT_APPROVED","NO_CREDENTIAL","UNAVAILABLE","NOT_RUN","CONFIGURED","UNVERIFIED"]);
 return {status:!last?"UNVERIFIED":!slot||!isCollectionSlot(Date.parse(slot))||Date.parse(slot)<due||Date.parse(slot)>Date.parse(last)?"MISSED_OR_DELAYED":"SCHEDULE_COMMIT_VERIFIED",lastScheduledSlot:slot,lastSlotDelayMinutes:Number.isSafeInteger(receipt.lastSlotDelayMinutes)&&receipt.lastSlotDelayMinutes>=0&&receipt.lastSlotDelayMinutes<=360?receipt.lastSlotDelayMinutes:null,lastRunStartedAt:stamp(receipt.lastRunStartedAt),lastRunId:typeof receipt.lastRunId==="string"&&/^\d{1,20}$/.test(receipt.lastRunId)?receipt.lastRunId:null,expectedSlot:new Date(due).toISOString(),lastScheduledCommitAt:last,lastAcquiredMarketAt:stamp(receipt.lastAcquiredMarketAt),lastUsableOfficialAt:stamp(receipt.lastUsableOfficialAt),marketOutcome:allowed.has(receipt.marketOutcome)?receipt.marketOutcome:"UNVERIFIED",bulkOutcome:allowed.has(receipt.bulkOutcome)?receipt.bulkOutcome:"UNVERIFIED"};
}
// News is private, but independent of the cash-market session. Project only
// bounded metadata, never the raw provider payload or any credentials.
export function ownerStocktwitsNews(value,now=Date.now()){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const stamp=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=now+60000?new Date(x).toISOString():null;
 const allowed=new Set(["UNAVAILABLE","UPDATED","EMPTY","STALE","FAILED","HTTP_FAILED","ACCESS_DENIED","RATE_LIMITED","SIZE_LIMIT","ACCESS_REQUIRED","NOT_APPROVED","COOLDOWN"]);
 const successAt=stamp(value.successAt),attemptedAt=stamp(value.attemptedAt),status=successAt&&now-Date.parse(successAt)>86400000?"STALE":allowed.has(value.status)?value.status:"UNAVAILABLE";
 const rows=[],seen=new Set();
 for(const r of (Array.isArray(value.rows)?value.rows:[]).slice(0,40)){
  if(!r||typeof r.id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(r.id)||seen.has(r.id)||typeof r.title!=="string"||!r.title.trim()||r.title.length>500||typeof r.url!=="string"||r.url.length>600)continue;
  const retrievedAt=stamp(r.retrievedAt);if(!retrievedAt||now-Date.parse(retrievedAt)>72*3600000)continue;
  try{const u=new URL(r.url);if(u.protocol!=="https:"||u.username||u.password||!["stocktwits.com","www.stocktwits.com"].includes(u.hostname)||!u.pathname.startsWith("/news-articles/"))continue;seen.add(r.id);rows.push({id:r.id,title:r.title,url:u.origin+u.pathname,publishedAt:stamp(r.publishedAt),retrievedAt});}catch{}
 }
 return {status,successAt,attemptedAt,rows};
}
// Private discovery only. Retain no raw XML or article body.
export function ownerIndustryRss(value,now=Date.now()){
 if(value?.version!==1||value.scope!=="PRIVATE_DISCOVERY_ONLY"||!Array.isArray(value.rows)||!Array.isArray(value.sources))return null;
 const stamp=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=now?new Date(x).toISOString():null;
 const sources=value.sources.slice(0,24).filter(s=>s&&typeof s.id==="string"&&/^[a-z-]{1,40}$/.test(s.id)&&typeof s.publisher==="string"&&typeof s.theme==="string").map(s=>{const at=stamp(s.successAt);return {id:s.id,publisher:s.publisher.slice(0,120),theme:s.theme.slice(0,100),kind:s.kind==="SEARCH"?"SEARCH":"DIRECT",region:typeof s.region==="string"?s.region.slice(0,5):null,successAt:at,attemptedAt:stamp(s.attemptedAt),status:at&&now-Date.parse(at)>48*3600000?"STALE":String(s.status??"NOT_RUN").slice(0,40)};});
 const map=new Map(sources.map(s=>[s.id,s])),seen=new Set(),rows=[];
 const hosts={nuclear:"world-nuclear-news.org",utilities:"utilitydive.com",memory:"trendforce.com",robotics:"therobotreport.com"};
 for(const r of value.rows.slice(0,72)){
  const s=map.get(r?.feedId),p=stamp(r?.publishedAt),t=stamp(r?.retrievedAt);if(!s||!p||!t||p>t||now-Date.parse(p)>72*3600000||now-Date.parse(t)>72*3600000||typeof r.id!=="string"||!/^[a-f0-9]{32}$/.test(r.id)||seen.has(r.id)||typeof r.title!=="string"||!r.title.trim()||r.title.length>500||typeof r.publisher!=="string"||r.publisher.length>120||typeof r.url!=="string"||r.url.length>900)continue;
  try{const u=new URL(r.url);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hostname.replace(/^www\./,"")!==(s.kind==="SEARCH"?"news.google.com":hosts[s.id])||s.kind==="SEARCH"&&!/^\/rss\/articles\/|^\/articles\//.test(u.pathname))continue;seen.add(r.id);rows.push({id:r.id,feedId:s.id,theme:s.theme,publisher:s.kind==="DIRECT"?s.publisher:r.publisher,title:r.title,url:u.toString(),publishedAt:p,retrievedAt:t,kind:s.kind});}catch{}
 }
 return {version:1,scope:"PRIVATE_DISCOVERY_ONLY",sources,rows};
}
// Adanos is a private supplemental sentiment source, not a price/position feed.
export function ownerAdanos(value,now=Date.now()){
 if(value?.version!==1||value?.licensedForPrivateDisplay!==true||!Array.isArray(value.rows)||value.rows.length>50||!Number.isFinite(now))return null;
 const stamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===(x.includes(".")?x:x.slice(0,-1)+".000Z");
 const day=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
 const num=(x,min,max)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max;
 const seen=new Set(),rows=[];
 for(const x of value.rows){
  if(!x||typeof x.symbol!=="string"||!/^[A-Z][A-Z0-9.\-]{0,14}$/.test(x.symbol)||!["reddit","x","news"].includes(x.source)||!day(x.from)||!day(x.to)||x.from>x.to||Date.parse(x.to)-Date.parse(x.from)>29*86400000||!stamp(x.retrievedAt)||Date.parse(x.retrievedAt)>now||x.to>x.retrievedAt.slice(0,10)||!Number.isSafeInteger(x.mentions)||x.mentions<0||!num(x.buzz,0,100)||!num(x.sentiment,-1,1)||!num(x.bullishPct,0,100)||!num(x.bearishPct,0,100)||x.bullishPct+x.bearishPct>100||!["rising","falling","stable"].includes(x.trend))return null;
  const key=[x.symbol,x.source,x.from,x.to].join("|");if(seen.has(key))return null;seen.add(key);
  const expiresAt=Math.min(Date.parse(x.retrievedAt)+72*3600000,Date.parse(x.to)+5*86400000);
  if(now>=expiresAt)continue;
  rows.push({symbol:x.symbol,source:x.source,from:x.from,to:x.to,retrievedAt:x.retrievedAt,mentions:x.mentions,buzz:x.buzz,sentiment:x.sentiment,bullishPct:x.bullishPct,bearishPct:x.bearishPct,trend:x.trend,expiresAt});
 }
 return {rows,state:rows.length?"DATED":"NO_RECENT_OBSERVATIONS"};
}
// Weekly stress is independent of the cash-market session. Copy only validated
// observations from an authorized owner snapshot; never the full keyless feed.
export function ownerFinancialStress(value,now=Date.now()){
 const day=86400000,at=Date.parse(value?.successAt??"");
 if(value?.status!=="UPDATED"||!Number.isFinite(now)||!Number.isFinite(at)||at>now||now-at>10*day||value?.value?.basis!=="WEEKLY_CURRENT_VINTAGE"||!Array.isArray(value.value.series)||value.value.series.length>3)return null;
 const valid=p=>{const t=Date.parse(p?.date??"");return date(p?.date)&&new Date(t).toISOString().slice(0,10)===p.date&&new Date(t).getUTCDay()===5&&t<=at&&Number.isFinite(p.value)&&Math.abs(p.value)<=100;};
 const series=[];
 for(const id of ["STLFSI4","NFCI","ANFCI"]){
  const matches=value.value.series.filter(x=>x?.id===id),r=matches.length===1?matches[0]:null,p=r?.latest;
  if(!valid(p)||now-Date.parse(p.date)>14*day)continue;
  const seen=new Set(),observations=[];
  for(const x of (Array.isArray(r.observations)?r.observations:[]).slice(0,53)){
   if(!valid(x)||x.date>p.date||seen.has(x.date))continue;
   seen.add(x.date);observations.push({date:x.date,value:x.value});
  }
  series.push({id,latest:{date:p.date,value:p.value},observations});
 }
 return {status:"UPDATED",successAt:new Date(at).toISOString(),value:{basis:"WEEKLY_CURRENT_VINTAGE",series}};
}
// Dated official liquidity is independent of the cash-market session. Never
// copy the complete private macro model into the public research snapshot.
export function ownerSystemLiquidity(value,now=Date.now()){
 if(value?.version!==1||value.basis!=="WEDNESDAY_MIXED_BASIS_USD_BN"||!Array.isArray(value.history)||value.history.length>52||!Array.isArray(value.sources)||value.sources.length!==4)return null;
 const valid=d=>date(d)&&new Date(Date.parse(d)).toISOString().slice(0,10)===d&&Date.parse(d)<=now;
 const number=n=>Number.isFinite(n)&&Math.abs(n)<1e7;
 const seen=new Set();
 const history=value.history.filter(r=>{if(!valid(r?.date)||new Date(r.date).getUTCDay()!==3||seen.has(r.date)||![r.assets,r.tga,r.rrp,r.net].every(number)||[r.assets,r.tga,r.rrp].some(n=>n<0)||Math.abs(r.net-(r.assets-r.tga-r.rrp))>.002||r.reserves!==null&&(!number(r.reserves)||r.reserves<0))return false;seen.add(r.date);return true;}).sort((a,b)=>a.date.localeCompare(b.date)).map(({date,assets,tga,rrp,net,reserves})=>({date,assets,tga,rrp,net,reserves}));
 if(history.length!==value.history.length)return null;
 const latest=history.at(-1)??null,change=w=>{if(!latest)return null;const from=new Date(Date.parse(latest.date)-w*7*86400000).toISOString().slice(0,10),old=history.find(r=>r.date===from);if(!old)return null;const a=latest.assets-old.assets,t=old.tga-latest.tga,r=old.rrp-latest.rrp;return {from,net:a+t+r,assets:a,tga:t,rrp:r,reserves:latest.reserves===null||old.reserves===null?null:latest.reserves-old.reserves};};
 const sources=[["FED_ASSETS","WALCL"],["US_TGA","WTREGEN"],["US_RRP","RRPONTSYD"],["US_RESERVES","WRESBAL"]].map(([id,ticker])=>{const matches=value.sources.filter(x=>x?.id===id&&x.ticker===ticker),r=matches.length===1?matches[0]:null,at=Date.parse(r?.observedAt??"");return r&&valid(r.date)&&Number.isFinite(at)&&at<=now&&at>=Date.parse(r.date)&&number(r.value)&&r.value>=0?{id,ticker,date:r.date,value:r.value,observedAt:r.observedAt}:{id,ticker,date:null,value:null,observedAt:null};});
 return {version:1,basis:value.basis,asOf:latest?.date??null,status:!latest?"UNAVAILABLE":now-Date.parse(latest.date)>9*86400000?"STALE_OR_LAGGED":"LATEST_STORED_WEEK",latest,changes:{w1:change(1),w4:change(4),w13:change(13)},history,sources};
}
export function overlayOwnerMarket(base,row,now=Date.now()){
 const s=row?.snapshot;
 if(!s||s.version!==1||s.hostedScope!=="MARKET_AND_OFFICIAL"||!Number.isSafeInteger(row.revision)||row.revision<1||!Number.isFinite(Date.parse(s.generatedAt))||Date.parse(s.generatedAt)>now+60000||!date(s.expectedSession)||!Array.isArray(s.rows)||s.rows.length>100||s.rows.some(r=>!r||typeof r.symbol!=="string"||!Array.isArray(r.momentum)))return base;
 const watchdog=refreshCollectionWatchdog(s.collectionWatchdog,now),news=ownerStocktwitsNews(s.stocktwitsNews,now),industry=ownerIndustryRss(s.industryRss,now),stress=ownerFinancialStress(s.keylessMacro?.financialStress,now),liquidity=ownerSystemLiquidity(s.macro?.liquidity,now),extra={...(watchdog?{collectionWatchdog:watchdog}:{}),...(news?{stocktwitsNews:news}:{}),...(industry?{industryRss:industry}:{}),...(stress?{ownerFinancialStress:stress}:{}),...(liquidity?{ownerSystemLiquidity:liquidity}:{})};
 if(s.expectedSession!==base.expectedSession)return watchdog||news||industry||stress||liquidity?{...base,...extra}:base;
 // Never copy private account state, full snapshot, raw feeds or auth tokens
 // into the public research model or persist it in public caches.
 const market=Object.fromEntries(marketKeys.filter(k=>Object.hasOwn(s,k)).map(k=>[k,s[k]]));
 const adanos=ownerAdanos(s.adanosSentiment,now);
 if(adanos)market.adanosSentiment=adanos;
 // Age individual live quotes as well as Compass; keep completed closes separate.
 market.rows=market.rows.map(r=>{const q=r.quote;if(!q)return r;const at=Date.parse(q.observedAt);if(!Number.isFinite(at)||at>now||!Number.isFinite(q.price)||q.price<=0)return {...r,quote:null};return q.status==="RECENT"&&now-at>15*60000?{...r,quote:{...q,status:"STALE",changePct:null}}:r;});
 market.quoteCoverage={available:market.rows.filter(r=>["RECENT","LAST_SESSION"].includes(r.quote?.status)).length,total:market.rows.length};
 // Snapshot freshness is not quote freshness. Re-evaluate recent provider
 // quotes at every owner read, without changing stored observations or
 // promoting any proxy/broker quote into the exact direct-price count.
 if(Array.isArray(market.compassQuotes)){
  market.compassQuotes=market.compassQuotes.map(q=>{
   const at=Date.parse(q?.observedAt),valid=Number.isFinite(q?.price)&&q.price>0&&Number.isFinite(at)&&at<=now;
   if(!valid)return {...q,price:null,changePct:null,status:"UNAVAILABLE",observedAt:null};
   if(q.status==="RECENT"&&now-at>15*60000)return {...q,status:"STALE",changePct:null};
   if(q.status==="LAST_SESSION"&&at>Date.parse(s.generatedAt))return {...q,status:"STALE",changePct:null};
   return q;
  });
  market.compassQuoteCoverage={available:market.compassQuotes.filter(q=>["RECENT","LAST_SESSION"].includes(q.status)).length,total:6};
 }
 return {...base,...market,...extra,fourHour:[],technicalChanges:{...(market.technicalChanges??base.technicalChanges),items:(market.technicalChanges??base.technicalChanges)?.items?.filter(e=>!/(^|\s)4H(\s|$)/i.test(e.frame??""))??[]},privateMarket:{revision:row.revision,asOf:s.generatedAt,session:s.expectedSession,stale:now-Date.parse(s.generatedAt)>24*3600000},hostedNotice:base.hostedNotice+" Market snapshot · "+s.generatedAt+" · revision "+row.revision+"."};
}
export const REMEMBER_KEY="pareto-owner-refresh-v1";
const REMEMBER_MS=30*86400000,LOCK_NAME="pareto-owner-session-v1";
let token=null,expires=0,epoch=0,timer=null,accessState="SIGNED_OUT",sessionId=null,volatileRecord=null,renewal=null,storageFailed=false;
const persistent=()=>typeof navigator!=="undefined"&&!!navigator.locks?.request;
function locked(fn){return persistent()?navigator.locks.request(LOCK_NAME,fn):fn();}
export function validRemembered(r,now=Date.now()){
 return !!r&&typeof r.id==="string"&&/^[0-9a-f-]{36}$/.test(r.id)&&typeof r.refreshToken==="string"&&r.refreshToken.length>0&&r.refreshToken.length<=16000&&Number.isFinite(r.until)&&r.until>now&&r.until<=now+REMEMBER_MS+60000;
}
function saved(){
 if(!persistent()||storageFailed)return validRemembered(volatileRecord)?volatileRecord:null;
 try{const r=JSON.parse(localStorage.getItem(REMEMBER_KEY)||"null");return validRemembered(r)?r:null;}catch{return validRemembered(volatileRecord)?volatileRecord:null;}
}
function save(r){volatileRecord=r;if(persistent())try{localStorage.setItem(REMEMBER_KEY,JSON.stringify(r));}catch{storageFailed=true;}}
function forget(){volatileRecord=null;try{localStorage.removeItem(REMEMBER_KEY);}catch{}}
function sessionResponse(auth){
 if(typeof auth?.access_token!=="string"||!auth.access_token.length||auth.access_token.length>16000||typeof auth.refresh_token!=="string"||!auth.refresh_token.length||auth.refresh_token.length>16000||!Number.isFinite(auth.expires_in)||auth.expires_in<=0)throw Error("Invalid auth");
 return {access:auth.access_token,refresh:auth.refresh_token,expires:Date.now()+Math.min(3600,auth.expires_in)*1000};
}
const $=id=>document.getElementById(id);
function status(label,tip=""){const b=$("auth-open");if(b){b.textContent=label;b.title=tip;}}
function changed(){window.dispatchEvent(new Event("pareto-auth-change"));}
async function request(path,t=null,body=null){
 const headers={apikey:PUBLIC_KEY,...(t?{Authorization:"Bearer "+t}:{}),...(body?{"Content-Type":"application/json"}:{})};
 const r=await fetch(PROJECT+path,{headers,method:body?"POST":"GET",...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok){const err=Error("Owner read rejected");err.status=r.status;throw err;}const reader=r.body?.getReader();if(!reader)throw Error("Missing owner response");
 let size=0,bodyText="";const decoder=new TextDecoder();try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>3000000)throw Error("Owner response too large");bodyText+=decoder.decode(v.value,{stream:true});}return JSON.parse(bodyText+decoder.decode());}
 finally{await reader.cancel().catch(()=>{});}
}
async function ownerRow(t){
 const rows=await request("/rest/v1/pareto_dashboard_snapshot?select=revision,snapshot,committed_at&singleton=eq.true",t);
 if(!Array.isArray(rows)||rows.length!==1||!Number.isSafeInteger(rows[0].revision)||!rows[0].snapshot){const err=Error("Account not authorized for market snapshot");err.status=403;throw err;}
 return rows[0];
}
function clear(message="Sign in",state="SIGNED_OUT"){
 epoch++;token=null;expires=0;sessionId=null;accessState=state;if(timer!==null)clearTimeout(timer);timer=null;status(message,"Public research remains open.");changed();
}
function scheduleRenewal(delay){
 if(timer!==null)clearTimeout(timer);
 timer=setTimeout(()=>{void renew();},Math.max(1000,delay));
}
function activate(auth,id){
 token=auth.access;expires=auth.expires;sessionId=id;accessState="CONNECTED";
 status("Sign out",persistent()&&!storageFailed?"Signed in · this browser remembers your session for 30 days of inactivity.":"Signed in · browser storage unavailable; this session lasts until the tab closes.");
 scheduleRenewal(expires-Date.now()-60000);changed();
}
function renew(){
 if(renewal)return renewal;
 const e=epoch;
 renewal=Promise.resolve(locked(async()=>{
  if(e!==epoch)return;
  const record=saved();
  if(!record){forget();clear();return;}
  if(sessionId&&sessionId!==record.id){clear();return;}
  sessionId=record.id;
  try{
   const auth=sessionResponse(await request("/auth/v1/token?grant_type=refresh_token",null,{refresh_token:record.refreshToken}));
   if(e!==epoch)return;
   // Save the rotated refresh token before another network request. Never
   // retain an access token in persistent browser storage.
   save({id:record.id,refreshToken:auth.refresh,until:Date.now()+REMEMBER_MS});
   await ownerRow(auth.access);
   if(e===epoch)activate(auth,record.id);
  }catch(err){
   if(e!==epoch)return;
   if([400,401,403].includes(err?.status)){forget();clear("Sign in","AUTH_FAILED");return;}
   // Transient network failures must not erase a valid remembered session.
   if(Date.now()>=expires){token=null;accessState="CONNECTING";status("Reconnect","Saved session · retrying connection");changed();}
   scheduleRenewal(60000);
  }
 })).finally(()=>{renewal=null;});
 return renewal;
}
// Same authenticated refresh, no provider or public research request.
async function readPersonalAdanos(t){
 try{
  const rows=await request("/rest/v1/pareto_adanos_personal?select=payload",t);
  return Array.isArray(rows)&&rows.length===1?ownerAdanos(rows[0]?.payload):null;
 }catch{return null;}
}
// Independent of market snapshot freshness. No client writes or public cache.
async function readManualQuantVault(t){
 try {
  const rows=await request("/rest/v1/pareto_quant_review_vault?select=study_id,review_key,title,stage,recorded_at,evidence_date,protocol_version,sample_min,gates,summary,blockers,receipt_url&order=recorded_at.desc,study_id.asc,review_key.asc&limit=100",t);
  if(!Array.isArray(rows)||rows.length>100)return null;
  return rows;
 }catch{return null;}
}
// Personal EODHD data is admitted only in the authenticated owner reader.
// Return display fields only; raw bars never enter the assembled desk model.
export function readBursaPersonal(rows,now=Date.now()){
 const empty={status:"UNAVAILABLE",rows:[]};
 if(!Array.isArray(rows)||rows.length>3||!Number.isFinite(now))return empty;
 const validDay=x=>date(x)&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
 const today=new Date(now+8*3600000).toISOString().slice(0,10),positive=x=>typeof x==="number"&&Number.isFinite(x)&&x>0;
 const seen=new Set(),out=[];
 for(const record of rows){
  const p=record?.payload,id=p?.instrumentId,t=Date.parse(p?.retrievedAt);
  if(p?.version!==1||p.scope!=="PERSONAL_ONLY"||p.source!=="EODHD"||p.currency!=="MYR"||p.adjustment!=="PROVIDER_ADJUSTED_CLOSE"||p.calendar!=="UNVERIFIED"||!/^MY:(5347|6742|5141)$/.test(id??"")||p.symbol!==id.slice(3)+".KLSE"||seen.has(id)||!validDay(p.asOf)||!Number.isFinite(t)||t>now||p.asOf>=new Date(t+8*3600000).toISOString().slice(0,10)||!positive(p.rawClose)||!positive(p.adjustedClose)||!Array.isArray(p.bars)||p.bars.length<1||p.bars.length>370||!Array.isArray(p.frames)||p.frames.length!==2)return empty;
  const last=p.bars.at(-1);
  if(last?.date!==p.asOf||last.close!==p.rawClose||last.adjusted_close!==p.adjustedClose)return empty;
  const frames=[];
  for(const name of ["D","W"]){
   const matches=p.frames.filter(f=>f?.frame===name),f=matches.length===1?matches[0]:null;
   if(!f||f.qualification!=="CALENDAR_UNVERIFIED"||!Number.isSafeInteger(f.sampleCount)||f.sampleCount<0||f.sampleCount>p.bars.length||!Array.isArray(f.bands)||f.bands.length!==4||f.stochRsiD!==null&&(!Number.isFinite(f.stochRsiD)||f.stochRsiD<0||f.stochRsiD>100))return empty;
   if(name==="D"&&(f.sampleCount!==p.bars.length||f.asOf!==p.asOf||f.adjustedClose!==p.adjustedClose))return empty;
   if(f.sampleCount===0?(f.asOf!==null||f.adjustedClose!==null):(!validDay(f.asOf)||f.asOf>p.asOf||!positive(f.adjustedClose)))return empty;
   const bands=[];
   for(const [period,multiplier] of [[20,1],[50,1],[100,.5],[200,.25]]){
    const bs=f.bands.filter(b=>b?.period===period),b=bs.length===1?bs[0]:null;
    const warmup=f.sampleCount>=5*period?"READY":f.sampleCount>=period?"SHORT_WARMUP":"INSUFFICIENT";
    if(!b||b.multiplier!==multiplier||b.sampleCount!==f.sampleCount||b.requiredReadySamples!==5*period||b.warmup!==warmup)return empty;
    if(warmup==="INSUFFICIENT"?![b.ema,b.lower,b.upper].every(x=>x===null):(![b.ema,b.lower,b.upper].every(positive)||b.lower>b.ema||b.upper<b.ema))return empty;
    bands.push({period,multiplier,warmup,ema:b.ema,lower:b.lower,upper:b.upper,requiredReadySamples:5*period});
   }
   frames.push({frame:name,asOf:f.asOf,adjustedClose:f.adjustedClose,sampleCount:f.sampleCount,bands,stochRsiD:f.stochRsiD,qualification:"CALENDAR_UNVERIFIED"});
  }
  seen.add(id);out.push({instrumentId:id,source:"EODHD",currency:"MYR",asOf:p.asOf,retrievedAt:p.retrievedAt,rawClose:p.rawClose,adjustedClose:p.adjustedClose,ageDays:(Date.parse(today)-Date.parse(p.asOf))/86400000,frames});
 }
 return {status:out.length?"CONNECTED":"NO_DATA",rows:out};
}
// Only already-admitted valuation assumptions; never copy holdings or cash.
export function ownerBursaValuations(portfolio,now=Date.now()){
 if(portfolio?.status!=="READY"||!Array.isArray(portfolio.items)||portfolio.items.length>200)return [];
 const result=[];
 for(const id of ["MY:5347","MY:6742","MY:5141"]){
  const matches=portfolio.items.filter(i=>i?.id===id&&i.market==="MY"&&i.currency==="MYR");
  const v=matches.length===1?matches[0].valuation:null,a=Date.parse(v?.asOf),b=Date.parse(v?.reviewBy);
  if(!v||v.instrumentId!==id||v.currency!=="MYR"||![v.low,v.base,v.high].every(x=>Number.isFinite(x)&&x>0&&x<=1e12)||v.low>v.base||v.base>v.high||!Number.isFinite(a)||a>now||!Number.isFinite(b)||b<=a||!["CURRENT","REVIEW_DUE"].includes(v.status)||typeof v.method!=="string"||!v.method.trim()||v.method.length>200||typeof v.assumptions!=="string"||!v.assumptions.trim()||v.assumptions.length>400)continue;
  try{const u=new URL(v.sourceUrl);if(u.protocol!=="https:"||u.username||u.password||u.href.length>1000)continue;}catch{continue;}
  result.push({instrumentId:id,currency:"MYR",low:v.low,base:v.base,high:v.high,asOf:v.asOf,reviewBy:v.reviewBy,status:v.status==="CURRENT"&&b>now?"CURRENT":"REVIEW_DUE",method:v.method,assumptions:v.assumptions,sourceUrl:v.sourceUrl});
 }
 return result;
}
async function readPersonalBursa(t){
 try{return readBursaPersonal(await request("/rest/v1/pareto_bursa_personal?select=payload&limit=4",t));}
 catch{return {status:"UNAVAILABLE",rows:[]};}
}
export async function readOptionalOwnerMarket(base){
 if(token&&expires-Date.now()<=60000)await renew();
 const t=token,e=epoch;if(!t||Date.now()>=expires)return {...base,marketAccess:accessState};
 try{const [row,personalAdanos,quantVault,bursaPersonal]=await Promise.all([ownerRow(t),readPersonalAdanos(t),readManualQuantVault(t),readPersonalBursa(t)]);if(e!==epoch||t!==token||Date.now()>=expires)return base;
 let next=overlayOwnerMarket(base,row);accessState=next.privateMarket?"CONNECTED":"SESSION_MISMATCH";
 if(next.privateMarket){next={...next,sharedMarket:sharedMarket(next)};if(personalAdanos)next.adanosSentiment=personalAdanos;}
 status("Sign out",next.privateMarket?"Owner-only snapshot "+next.privateMarket.asOf:"Owner snapshot session mismatch; awaiting refreshed data");
 return {...next,marketAccess:accessState,quantVaultAccess:"OWNER",quantVault,bursaPersonalAccess:"OWNER",bursaPersonal,bursaValuations:ownerBursaValuations(row.snapshot?.portfolio)};
 }catch{if(e===epoch){accessState="READ_FAILED";status("Sign out","Owner read unavailable; refresh to retry.");}return {...base,marketAccess:e===epoch?accessState:"SIGNED_OUT"};}
}
export function initOwnerMarket(){
 const b=$("auth-open");if(!b)return;
 b.addEventListener("click",async()=>{
  if(token||sessionId&&accessState!=="CONNECTING"){
   const old=Date.now()<expires?token:null,id=sessionId;clear();
   await locked(async()=>{
    const record=saved();if(record&&id&&record.id!==id)return;
    forget();
    let access=old;
    if(!access&&record)try{access=sessionResponse(await request("/auth/v1/token?grant_type=refresh_token",null,{refresh_token:record.refreshToken})).access;}catch{}
    if(access)await fetch(PROJECT+"/auth/v1/logout?scope=local",{method:"POST",headers:{apikey:PUBLIC_KEY,Authorization:"Bearer "+access},credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000)}).catch(()=>{});
   });return;
  }
  if(accessState==="CONNECTING"&&saved()){void renew();return;}
  try{if(!isDeskEntry(location.href))throw Error("Unexpected site");const flow=await createFlow(PROJECT);sessionStorage.setItem(STORAGE_KEY,JSON.stringify({...flow.pending,returnHash:safeDeskHash(location.hash)}));location.assign(flow.url);}
  catch{accessState="AUTH_FAILED";status("Sign in","Unable to start sign-in. Retry from this desk.");changed();}
 });
 window.addEventListener("storage",event=>{
  if(event.key!==REMEMBER_KEY&&event.key!==null)return;
  const record=saved();
  if(sessionId&&(!record||record.id!==sessionId))clear();
 });
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&saved()&&(!token||expires-Date.now()<=60000))void renew();});
 const u=new URL(location.href);
 if(!u.searchParams.has("code")&&!u.searchParams.has("error")&&!u.searchParams.has("error_code")&&!/access_token|refresh_token|error_description/.test(u.hash)){
  if(saved()){accessState="CONNECTING";status("Connecting…","Restoring your remembered session");void renew();}
  else void locked(async()=>{if(!saved())forget();});
  return;
 }
 let pending=null;try{const record=sessionStorage.getItem(STORAGE_KEY);sessionStorage.removeItem(STORAGE_KEY);pending=record?JSON.parse(record):null;}catch{}
 history.replaceState(null,"",CALLBACK+safeDeskHash(pending?.returnHash));
 accessState="CONNECTING";status("Connecting…","Verifying authorized exchange access");const e=++epoch;
 void locked(async()=>{try{
  const auth=sessionResponse(await request("/auth/v1/token?grant_type=pkce",null,consumeCallback(u.href,pending)));
  await ownerRow(auth.access);
  if(e!==epoch)return;
  const id=crypto.randomUUID();save({id,refreshToken:auth.refresh,until:Date.now()+REMEMBER_MS});activate(auth,id);
 }catch{if(e===epoch){clear("Sign in","AUTH_FAILED");}}});
}
