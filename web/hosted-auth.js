import {mergeCreatorFeed,mergeCreatorDossiers} from "./shared-creator-feed.js";
import {readPortfolioArchive} from "./portfolio-archive.js";
import {readPowerStackReview} from "./power-stack-review.js";
import {readReportIndex,reviewQueue} from "./research-report-index.js";
import {hostedEdition} from "./hosted-edition.js";
import {CALLBACK,STORAGE_KEY,createFlow,consumeCallback} from "./hosted-pkce.js";
import {PROJECT,PUBLIC_KEY} from "./hosted-config.js";
const $=id=>document.getElementById(id);
let token=null,expiry=0,timer=null,sessionEpoch=0;
const headers=t=>({apikey:PUBLIC_KEY,...(t?{Authorization:"Bearer "+t}:{})});
async function request(path,options={}){
 const r=await fetch(PROJECT+path,{...options,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("Request rejected");
 if(r.status===204)return null;
 const reader=r.body?.getReader();if(!reader)throw Error("Missing response");
 let n=0,s="";const decoder=new TextDecoder();
 try{while(true){const c=await reader.read();if(c.done)break;n+=c.value.length;if(n>3000000)throw Error("Response exceeds bound");s+=decoder.decode(c.value,{stream:true});}const body=s+decoder.decode();return body?JSON.parse(body):null;}
 finally{await reader.cancel().catch(()=>{});}
}
async function ownerRow(t){
 const rows=await request("/rest/v1/pareto_dashboard_snapshot?select=revision,snapshot,committed_at&singleton=eq.true",{headers:headers(t)});
 if(!Array.isArray(rows)||rows.length!==1||!Number.isSafeInteger(rows[0].revision))throw Error("No authorized owner snapshot");
 return rows[0];
}
// Discovery freshness follows original publication clocks, not archive refresh.
// Only a persisted original-verification flag may establish original-post identity;
// it does not verify the underlying financial claim.
function readXArchive(rows,now=Date.now()){
 const a=Array.isArray(rows)&&rows.length===1?rows[0]:null,t=Date.parse(a?.source_at);
 if(!a||!Number.isFinite(t)||t>now||!Array.isArray(a.posts)||a.posts.length>300)return null;
 const posts=a.posts.filter(p=>p&&/^\d{6,25}$/.test(p.id)&&/^[A-Za-z0-9_]{1,15}$/.test(p.handle)&&typeof p.url==="string"&&p.url.toLowerCase()===("https://x.com/"+p.handle+"/status/"+p.id).toLowerCase()&&Number.isFinite(Date.parse(p.publishedAt))&&Date.parse(p.publishedAt)<=Date.parse(p.retrievedAt)&&Date.parse(p.retrievedAt)<=now&&typeof p.text==="string"&&p.text.trim()&&p.text.length<=500).map(p=>({id:p.id,handle:p.handle,url:p.url,publishedAt:p.publishedAt,retrievedAt:p.retrievedAt,text:p.text,provider:"Bluebelly archive",verified:p.verified===true}));
 const latestPublishedAt=posts.map(p=>p.publishedAt).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1)??null;
 return {status:!posts.length?"UNAVAILABLE":now-Date.parse(latestPublishedAt)>12*3600000?"STALE_ARCHIVE":"DISCOVERY_ARCHIVE",asOf:a.source_at,latestPublishedAt,verifiedCount:posts.filter(p=>p.verified).length,posts,attempts:[]};
}
function mergeXArchive(live,archive,now=Date.now()){
 const records=new Map((archive?.posts??[]).map(p=>[p.id,p]));
 for(const p of Array.isArray(live?.posts)?live.posts:[]){
  if(!(p&&typeof p.handle==="string"&&/^[A-Za-z0-9_]{1,15}$/.test(p.handle)&&/^\d{6,25}$/.test(p.id)&&p.url==="https://x.com/"+p.handle+"/status/"+p.id&&p.provider==="FxEmbed"&&typeof p.text==="string"&&p.text.trim()&&p.text.length<=300&&Number.isFinite(Date.parse(p.publishedAt))&&Date.parse(p.publishedAt)<=Date.parse(p.retrievedAt)&&Date.parse(p.retrievedAt)<=now))continue;
  const old=records.get(p.id);
  if(old&&(old.verified||old.handle.toLowerCase()!==p.handle.toLowerCase()||Date.parse(old.publishedAt)!==Date.parse(p.publishedAt)))continue;
  records.set(p.id,{...p,verified:false});
 }
 const posts=[...records.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 const latest=[archive?.asOf,live?.asOf].filter(x=>Number.isFinite(Date.parse(x))&&Date.parse(x)<=now).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1)??null;
 const latestPublishedAt=posts[0]?.publishedAt??null;
 return {status:!posts.length?"UNAVAILABLE":now-Date.parse(latestPublishedAt)<=12*3600000?"DISCOVERY_PREVIEW":"STALE_FALLBACK",asOf:latest,latestPublishedAt,verifiedCount:posts.filter(p=>p.verified).length,posts,attempts:Array.isArray(live?.attempts)?live.attempts:[]};
}

async function ownerResearchIndex(t){
 try{
  const rows=await request("/rest/v1/pareto_research_report_index?select=lane,marker,report_day,status,title,report_url,summary,limitations,review_candidates&order=report_day.desc,created_at.desc&limit=25",{headers:headers(t)});
  return {status:"CONNECTED",reports:readReportIndex(rows)};
 }catch{return {status:"UNAVAILABLE",reports:[]};}
}
async function ownerPortfolioArchive(t){
 try{
  const rows=await request("/rest/v1/pareto_portfolio_archive?select=snapshot_as_of,holdings_as_of,watchlist_as_of,holdings,watchlist&limit=1",{headers:headers(t)});
  return readPortfolioArchive(rows);
 }catch{return {status:"UNAVAILABLE",holdings:[],watchlist:[]};}
}
const changed=()=>window.dispatchEvent(new Event("pareto-auth-change"));
function clearSession(message="Signed out"){
 sessionEpoch++;token=null;expiry=0;clearTimeout(timer);timer=null;
 $("auth-open").textContent="Sign in";$("mode").textContent="Public preview";$("auth-status").textContent=message;changed();
}
$("auth-open").addEventListener("click",()=>{
 if(token){const old=token;clearSession();request("/auth/v1/logout?scope=local",{method:"POST",headers:headers(old)}).catch(()=>{});return;}
 $("auth-dialog").showModal();
});
$("auth-close").addEventListener("click",()=>$("auth-dialog").close());
$("auth-google").addEventListener("click",async()=>{
 const button=$("auth-google");button.disabled=true;
 try{
 if(location.origin+location.pathname!==CALLBACK)throw Error("Use the canonical Pareto URL");
 const flow=await createFlow(PROJECT);
 sessionStorage.setItem(STORAGE_KEY,JSON.stringify(flow.pending));
 location.assign(flow.url);
 }catch{$("auth-status").textContent="Unable to start Google sign-in. Use the canonical Pareto website.";button.disabled=false;}
});
async function completeGoogle(){
 const u=new URL(location.href);
 if(!u.searchParams.has("code")&&!u.searchParams.has("error")&&!u.searchParams.has("error_code")&&!/access_token|refresh_token|error_description/.test(u.hash))return;
 // Remove transient callback data before exchanging it; never persist tokens.
 history.replaceState(null,"",CALLBACK);
 let newToken=null;
 const epoch=++sessionEpoch;
 try{
 const saved=sessionStorage.getItem(STORAGE_KEY);sessionStorage.removeItem(STORAGE_KEY);
 const body=consumeCallback(u.href,saved?JSON.parse(saved):null);
 const auth=await request("/auth/v1/token?grant_type=pkce",{method:"POST",headers:{...headers(null),"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(typeof auth?.access_token!=="string"||auth.access_token.length>16000||!Number.isFinite(auth.expires_in)||auth.expires_in<=0)throw Error("Invalid session");
 newToken=auth.access_token;await ownerRow(newToken);
 if(epoch!==sessionEpoch)throw Error("Session changed");
 token=newToken;expiry=Date.now()+Math.min(3600,auth.expires_in)*1000;
 timer=setTimeout(()=>clearSession("Session expired. Sign in again."),Math.max(0,expiry-Date.now()));
 $("auth-open").textContent="Sign out";$("auth-status").textContent="Signed in";changed();
 }catch{
 if(newToken)request("/auth/v1/logout?scope=local",{method:"POST",headers:headers(newToken)}).catch(()=>{});
 $("auth-status").textContent="Google sign-in unavailable or account not authorized. Check the Pareto redirect URL and select the approved account.";
 if(!$("auth-dialog").open)$("auth-dialog").showModal();
 }
}
window.paretoIsSignedIn=()=>!!token&&Date.now()<expiry;
window.paretoRequestQuote=async(market,symbol)=>{
 const t=token,epoch=sessionEpoch;if(!t||Date.now()>=expiry)return {status:"SIGN_IN_REQUIRED"};
 try{const result=await request("/functions/v1/pareto-quote",{method:"POST",headers:{...headers(t),"Content-Type":"application/json"},body:JSON.stringify({market,symbol})});
 if(epoch!==sessionEpoch||token!==t||Date.now()>=expiry)return {status:"SIGN_IN_REQUIRED"};return result;
 }catch{return {status:"UNAVAILABLE"};}
};
window.paretoReadSnapshot=async()=>{
 const t=token,epoch=sessionEpoch;
 if(t&&Date.now()<expiry){
 try{
 const row=await ownerRow(t);
 if(epoch!==sessionEpoch)throw Error("Session changed");
 if(row.snapshot!==null){
 const s=row.snapshot;if(s.version!==1||!["OFFICIAL_ONLY","MARKET_AND_OFFICIAL"].includes(s.hostedScope)||!Array.isArray(s.rows)||!Array.isArray(s.biases)||!Number.isFinite(Date.parse(s.generatedAt))||Date.parse(s.generatedAt)>Date.now()+60000)throw Error("Invalid projection");
 const vaultPromise=ownerResearchIndex(t),portfolioPromise=ownerPortfolioArchive(t);
 const xPromise=request("/rest/v1/pareto_x_archive?select=refreshed_at,source_at,posts&singleton=eq.true",{headers:headers(t)}).then(rows=>readXArchive(rows)).catch(()=>null);
 const decisionPromise=request("/rest/v1/pareto_power_stack_review_archive?select=edition_as_of,decision_watch,decision_history&limit=1",{headers:headers(t)}).then(rows=>readPowerStackReview(rows)).catch(()=>({status:"UNAVAILABLE",decisionWatch:[],history:[]}));
 const editionPromise=request("/rest/v1/pareto_research_editions?select=edition_id,as_of,published_at,edition_hash,edition&order=as_of.desc&limit=1",{headers:headers(t)}).then(rows=>hostedEdition(rows,new Date())).catch(()=>null);
 const thesisPromise=request("/rest/v1/pareto_thesis_memory?select=refreshed_at,versions,regimes&singleton=eq.true",{headers:headers(t)}).then(rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null).catch(()=>null);
 let enriched=s;
 try{
 const creator=await request("/rest/v1/pareto_creator_feed?select=refreshed_at,records&singleton=eq.true",{headers:headers(t)});
 if(epoch!==sessionEpoch)throw Error("Session changed");
 enriched=mergeCreatorFeed(s,Array.isArray(creator)&&creator.length===1?creator[0]:null);
 try{const dossiers=await request("/rest/v1/pareto_public_creator_dossiers?select=video_id,publisher,published_at,reviewed_at,rows,quality&order=reviewed_at.desc&limit=100",{headers:headers(t)});enriched=mergeCreatorDossiers(enriched,dossiers);}catch{enriched={...enriched,creatorDossierStatus:"UNAVAILABLE"};}
 }catch{enriched={...s,creatorFeedStatus:"UNAVAILABLE"};}
 const [researchVault,thesisMemory,portfolioArchive,edition,powerStackReview,xArchive]=await Promise.all([vaultPromise,thesisPromise,portfolioPromise,editionPromise,decisionPromise,xPromise]);
 if(epoch!==sessionEpoch||token!==t||Date.now()>=expiry)throw Error("Session changed");
 const stale=Date.now()-Date.parse(s.generatedAt)>24*3600000;
 $("mode").textContent=stale?"Private · stale snapshot":"Private · research snapshot";
 return {...enriched,...(edition??{}),xWire:mergeXArchive(s.xWire,xArchive),thesisMemory,portfolioArchive,powerStackReview,researchVault:{...researchVault,reviews:reviewQueue(researchVault.reports,s)},hostedNotice:"Private "+(s.hostedScope==="MARKET_AND_OFFICIAL"?"market and official":"official-source")+" snapshot captured "+s.generatedAt+(stale?" · STALE (over 24 hours old)":"")+" · revision "+row.revision+". All quote and technical statuses are as of snapshot capture, not streaming. Other lanes may be unconnected."};
 }
 $("mode").textContent="Private · awaiting data";
 }catch{if(epoch===sessionEpoch)clearSession("Private snapshot unavailable. Sign in again.");}
 }
 const r=await fetch("./api/snapshot.json",{cache:"no-store"});if(!r.ok)throw Error("Preview unavailable");const s=await r.json();
 let open={...s,publicResearch:true,hostedNotice:"Public creator research · no sign-in required. Private account data and licensed market feeds are not included."};
 try{
 const rows=await request("/rest/v1/pareto_public_creator_feed?select=refreshed_at,records&singleton=eq.true",{headers:headers(null)});
 open=mergeCreatorFeed(open,Array.isArray(rows)&&rows.length===1?rows[0]:null);
 }catch{open={...open,creatorFeedStatus:"UNAVAILABLE"};}
 try{
 const dossiers=await request("/rest/v1/pareto_public_creator_dossiers?select=video_id,publisher,published_at,reviewed_at,rows,quality&order=reviewed_at.desc&limit=100",{headers:headers(null)});
 open=mergeCreatorDossiers(open,dossiers);
 }catch{open={...open,creatorDossierStatus:"UNAVAILABLE"};}
 $("mode").textContent="Public research";
 return open;
};

void completeGoogle();
