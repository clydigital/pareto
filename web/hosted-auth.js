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
 try{while(true){const c=await reader.read();if(c.done)break;n+=c.value.length;if(n>2100000)throw Error("Response exceeds bound");s+=decoder.decode(c.value,{stream:true});}const body=s+decoder.decode();return body?JSON.parse(body):null;}
 finally{await reader.cancel().catch(()=>{});}
}
async function ownerRow(t){
 const rows=await request("/rest/v1/pareto_dashboard_snapshot?select=revision,snapshot,committed_at&singleton=eq.true",{headers:headers(t)});
 if(!Array.isArray(rows)||rows.length!==1||!Number.isSafeInteger(rows[0].revision))throw Error("No authorized owner snapshot");
 return rows[0];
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
$("auth-close").addEventListener("click",()=>{$("auth-password").value="";$("auth-dialog").close();});
$("auth-form").addEventListener("submit",async e=>{
 e.preventDefault();const epoch=++sessionEpoch,submit=$("auth-submit"),email=$("auth-email").value.trim(),password=$("auth-password").value;
 $("auth-password").value="";submit.disabled=true;$("auth-status").textContent="Checking account…";
 let newToken=null;
 try{
 const auth=await request("/auth/v1/token?grant_type=password",{method:"POST",headers:{...headers(null),"Content-Type":"application/json"},body:JSON.stringify({email,password})});
 if(typeof auth?.access_token!=="string"||auth.access_token.length>16000||!Number.isFinite(auth.expires_in)||auth.expires_in<=0)throw Error("Invalid session");
 newToken=auth.access_token;await ownerRow(newToken);
 if(epoch!==sessionEpoch)throw Error("Session changed");
 token=newToken;expiry=Date.now()+Math.min(3600,auth.expires_in)*1000;
 timer=setTimeout(()=>clearSession("Session expired. Sign in again."),Math.max(0,expiry-Date.now()));
 $("auth-email").value="";$("auth-open").textContent="Sign out";$("auth-dialog").close();$("auth-status").textContent="Signed in";changed();
 }catch{
 if(newToken)request("/auth/v1/logout?scope=local",{method:"POST",headers:headers(newToken)}).catch(()=>{});
 $("auth-status").textContent="Sign-in unavailable or account not authorized. Use the approved existing Supabase account.";
 }finally{submit.disabled=false;}
});
window.paretoReadSnapshot=async()=>{
 const t=token,epoch=sessionEpoch;
 if(t&&Date.now()<expiry){
 try{
 const row=await ownerRow(t);
 if(epoch!==sessionEpoch)throw Error("Session changed");
 if(row.snapshot!==null){
 const s=row.snapshot;if(s.version!==1||s.hostedScope!=="OFFICIAL_ONLY"||!Array.isArray(s.rows)||!Array.isArray(s.biases)||!Number.isFinite(Date.parse(s.generatedAt))||Date.parse(s.generatedAt)>Date.now()+60000)throw Error("Invalid projection");
 const stale=Date.now()-Date.parse(s.generatedAt)>24*3600000;
 $("mode").textContent=stale?"Private · stale snapshot":"Private · official snapshot";
 return {...s,hostedNotice:"Official-source snapshot captured "+s.generatedAt+(stale?" · STALE (over 24 hours old)":"")+" · revision "+row.revision+". Frozen observations, not live quotes. Other lanes not connected."};
 }
 $("mode").textContent="Private · awaiting data";
 }catch{if(epoch===sessionEpoch)clearSession("Private snapshot unavailable. Sign in again.");}
 }
 const r=await fetch("./api/snapshot.json",{cache:"no-store"});if(!r.ok)throw Error("Preview unavailable");const s=await r.json();
 return {...s,hostedNotice:token?"Signed in; awaiting first official collection.":"Public empty-state preview. Sign in for authorized official research."};
};
