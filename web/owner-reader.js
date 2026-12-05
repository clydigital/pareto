import "./hosted-reader.js";
import {readPortfolioArchive} from "./portfolio-archive.js";
import {readPowerStackReview} from "./power-stack-review.js";
import {hostedEdition} from "./hosted-edition.js";
const publicRead=window.paretoReadSnapshot;
const mode=document.getElementById("mode"),button=document.getElementById("owner-auth");
let signedIn=false,signingOut=false,flight=null,epoch=0;
const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("pareto-owner-session"):null;
const notify=()=>window.dispatchEvent(new Event("pareto-auth-change"));
function status(label,owner=false){
 signedIn=owner;mode.textContent=label;button.textContent=owner?"Sign out":"Sign in";button.disabled=false;
}
const failed=new URL(location.href).searchParams.get("auth")==="failed";
if(failed)history.replaceState(null,"",location.pathname+location.hash);
function post(path){return fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(45000)});}
function readOwner(){
 if(signingOut)return Promise.resolve({status:"SIGN_IN_REQUIRED"});
 if(flight)return flight;
 flight=(async()=>{try{const r=await post("/api/owner");if(r.status===401)return {status:"SIGN_IN_REQUIRED"};if(!r.ok)return {status:"OWNER_READ_UNAVAILABLE"};return await r.json();}catch{return {status:"OWNER_READ_UNAVAILABLE"};}})();
 const p=flight;p.finally(()=>{if(flight===p)flight=null;});return p;
}
window.paretoReadSnapshot=async()=>{
 const before=epoch,[publicResult,owner]=await Promise.all([publicRead().catch(()=>null),readOwner()]);
 if(before!==epoch||signingOut){if(!publicResult)throw Error("Research unavailable");return publicResult;}
 if(owner.status!=="OWNER"){
  status(owner.status==="OWNER_READ_UNAVAILABLE"?"Owner connection unavailable":failed?"Sign-in failed":"Research desk");
  if(!publicResult)throw Error("Research unavailable");
  return {...publicResult,hostedNotice:owner.status==="OWNER_READ_UNAVAILABLE"?"Owner connection unavailable · Refresh to retry.":"Research · Sign in for owner market and portfolio context."};
 }
 const s=owner.row?.snapshot;
 if(!s||s.version!==1||!["OFFICIAL_ONLY","MARKET_AND_OFFICIAL"].includes(s.hostedScope)||!Array.isArray(s.rows)||!Array.isArray(s.compassQuotes)||!Number.isFinite(Date.parse(s.generatedAt))||Date.parse(s.generatedAt)>Date.now()+60000){
  status("Signed in · market snapshot unavailable",true);
  if(!publicResult)throw Error("Research unavailable");
  return {...publicResult,hostedNotice:"Owner signed in. Authorised market snapshot unavailable."};
 }
 const edition=hostedEdition(owner.edition,new Date()),pub=publicResult??{};
 let archive;try{archive=readPortfolioArchive(owner.portfolioArchive??[]);}catch{archive={status:"UNAVAILABLE",holdings:[],watchlist:[]};}
 const review=readPowerStackReview(owner.powerStackReview??[]);
 const stale=Date.now()-Date.parse(s.generatedAt)>24*3600000;
 // Keep current public five-lane research, calendar and creator views. Market prices and their
 // coverage must travel together with the owner snapshot; never re-date them using public context.
 const result={...pub,...s};
 for(const key of ["researchVault","delivery","providerCalendar","calendar","macro","fundamentals","intelligence","earningsArchive","creatorFeed","creatorFeedStatus","creatorDossierStatus","creatorDossiers"])if(pub[key]!=null)result[key]=pub[key];
 // The public creator reader also supplies dynamically named creator fields.
 for(const key of Object.keys(pub))if(/^creator/i.test(key))result[key]=pub[key];
 const publicEdition=pub.researchEdition;
 if(publicEdition&&(!edition||Date.parse(publicEdition.asOf)>Date.parse(edition.researchEdition.asOf))){
  for(const k of ["biases","researchCoverage","researchStatus","researchEdition"])result[k]=pub[k];
 }else if(edition)Object.assign(result,edition);
 result.thesisMemory=Array.isArray(owner.thesis)&&owner.thesis.length===1?owner.thesis[0]:pub.thesisMemory??null;
 status("Signed in",true);
 return {...result,publicResearch:false,portfolioArchive:archive,powerStackReview:review.status==="HISTORICAL"?review:pub.powerStackReview??review,hostedNotice:"Market snapshot · "+s.generatedAt+(stale?" · Stale":"")+" · revision "+owner.row.revision};
};
button.addEventListener("click",async()=>{
 if(!signedIn){location.assign("/auth/login");return;}
 signingOut=true;epoch++;button.disabled=true;notify();
 try{await flight;const r=await post("/auth/logout");if(!r.ok)throw Error("Logout failed");const a=await r.json();status(a.status==="SIGNED_OUT"?"Signed out":"Signed out locally");channel?.postMessage("signed-out");}
 catch{status("Sign-out failed · Retry",true);}
 finally{signingOut=false;notify();}
});
if(channel)channel.onmessage=e=>{if(e.data==="signed-out"){epoch++;status("Signed out");notify();}};
window.addEventListener("pageshow",e=>{if(e.persisted){epoch++;notify();}});
