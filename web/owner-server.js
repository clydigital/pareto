// Dedicated HTTPS owner host. Never deploy this server on a shared github.io origin.
import {createServer} from "node:http";
import {randomBytes,createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {PROJECT,PUBLIC_KEY} from "./hosted-config.js";
const REFRESH="__Host-pareto-refresh",PKCE="__Host-pareto-pkce";
const cookie=(name,value,age)=>name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
const clear=name=>cookie(name,"",0);
const cookies=req=>Object.fromEntries((req.headers.cookie??"").split(";").map(x=>x.trim().split(/=(.*)/s).slice(0,2)).filter(x=>x.length===2));
const validToken=t=>typeof t==="string"&&/^[A-Za-z0-9._~-]{8,1024}$/.test(t);
export const sessionCookie=t=>{if(!validToken(t))throw Error("Invalid refresh token");return cookie(REFRESH,t,30*86400);};
export const sameOrigin=(req,origin)=>req.headers.origin===origin&&(!req.headers["sec-fetch-site"]||req.headers["sec-fetch-site"]==="same-origin");
class Rejected extends Error{}
async function upstream(path,token,body){
 const r=await fetch(PROJECT+path,{method:body===undefined?"GET":"POST",headers:{apikey:PUBLIC_KEY,...(token?{Authorization:"Bearer "+token}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok){if([400,401,403].includes(r.status))throw new Rejected("Authorization rejected");throw Error("Upstream unavailable");}
 if(r.status===204)return null;
 const reader=r.body?.getReader();if(!reader)throw Error("Missing body");
 let n=0,s="";const decoder=new TextDecoder();try{for(;;){const c=await reader.read();if(c.done)break;n+=c.value.length;if(n>8000000)throw Error("Response too large");s+=decoder.decode(c.value,{stream:true});}return JSON.parse(s+decoder.decode());}finally{await reader.cancel().catch(()=>{});}
}
const auth=async(path,body)=>{
 const a=await upstream("/auth/v1/token?grant_type="+path,null,body);
 if(!validToken(a?.refresh_token)||typeof a?.access_token!=="string"||a.access_token.length>16000||!Number.isFinite(a.expires_in)||a.expires_in<=0)throw new Rejected("Invalid session");
 return a;
};
async function ownerRow(t){
 const rows=await upstream("/rest/v1/pareto_dashboard_snapshot?select=revision,snapshot,committed_at&singleton=eq.true",t);
 if(!Array.isArray(rows)||rows.length!==1||!Number.isSafeInteger(rows[0].revision))throw new Rejected("Owner required");
 return rows[0];
}
const optional=async(path,t)=>{try{return await upstream("/rest/v1/"+path,t);}catch{return null;}};
// Share concurrent refreshes for the same cookie, only while requests are in flight.
const pending=new Map();
async function renew(refresh){
 if(!validToken(refresh))throw new Rejected("Sign in required");
 if(pending.has(refresh))return pending.get(refresh);
 const promise=(async()=>{const a=await auth("refresh_token",{refresh_token:refresh});const row=await ownerRow(a.access_token);return {a,row};})();
 pending.set(refresh,promise);try{return await promise;}finally{pending.delete(refresh);}
}
export function createOwnerServer(origin){
 const canonical=new URL(origin);
 if(canonical.protocol!=="https:"||canonical.origin!==origin||canonical.hostname.endsWith("github.io"))throw Error("Dedicated HTTPS origin required");
 const callback=origin+"/auth/callback";
 const json=(res,status,body)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(body));};
 const redirect=(res,location)=>{res.writeHead(303,{Location:location});res.end();};
 const dist=resolve("dist-preview");
 return createServer(async(req,res)=>{
  res.setHeader("Cache-Control","no-store, private");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' "+PROJECT+" https://showmytrades.com; frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
  try{
   const u=new URL(req.url,origin);if(u.origin!==origin)return json(res,403,{status:"FORBIDDEN"});
   const c=cookies(req);
   if(u.pathname==="/auth/login"&&req.method==="GET"){
    const verifier=randomBytes(32).toString("base64url"),challenge=createHash("sha256").update(verifier).digest("base64url");
    const url=new URL(PROJECT+"/auth/v1/authorize");url.searchParams.set("provider","google");url.searchParams.set("redirect_to",callback);url.searchParams.set("code_challenge",challenge);url.searchParams.set("code_challenge_method","s256");
    res.setHeader("Set-Cookie",cookie(PKCE,verifier,600));return redirect(res,url.href);
   }
   if(u.pathname==="/auth/callback"&&req.method==="GET"){
    res.setHeader("Set-Cookie",clear(PKCE));
    const verifier=c[PKCE],code=u.searchParams.get("code");
    if(!/^[A-Za-z0-9_-]{43}$/.test(verifier??"")||u.searchParams.getAll("code").length!==1||!/^[A-Za-z0-9_-]{8,512}$/.test(code??"")||u.searchParams.has("error"))return redirect(res,"/?auth=failed");
    let a;try{a=await auth("pkce",{auth_code:code,code_verifier:verifier});await ownerRow(a.access_token);res.setHeader("Set-Cookie",[clear(PKCE),sessionCookie(a.refresh_token)]);return redirect(res,"/");}
    catch{if(a)await upstream("/auth/v1/logout?scope=local",a.access_token,{}).catch(()=>{});return redirect(res,"/?auth=failed");}
   }
   if(u.pathname==="/api/owner"||u.pathname==="/auth/logout"){
    if(req.method!=="POST"||!sameOrigin(req,origin))return json(res,403,{status:"FORBIDDEN"});
    if(u.pathname==="/auth/logout"){
     res.setHeader("Set-Cookie",[clear(REFRESH),clear(PKCE)]);
     try{const {a}=await renew(c[REFRESH]);await upstream("/auth/v1/logout?scope=local",a.access_token,{});return json(res,200,{status:"SIGNED_OUT"});}catch{return json(res,200,{status:"LOCAL_SIGN_OUT"});}
    }
    if(!c[REFRESH])return json(res,401,{status:"SIGN_IN_REQUIRED"});
    try{
     const {a,row}=await renew(c[REFRESH]);
     res.setHeader("Set-Cookie",sessionCookie(a.refresh_token));
     const t=a.access_token;
     const [portfolioArchive,powerStackReview,edition,thesis]=await Promise.all([
      optional("pareto_portfolio_archive?select=snapshot_as_of,holdings_as_of,watchlist_as_of,holdings,watchlist&limit=1",t),
      optional("pareto_power_stack_review_archive?select=edition_as_of,decision_watch,decision_history&limit=1",t),
      optional("pareto_research_editions?select=edition_id,as_of,published_at,edition_hash,edition&order=as_of.desc&limit=1",t),
      optional("pareto_thesis_memory?select=refreshed_at,versions,regimes&singleton=eq.true",t)
     ]);
     return json(res,200,{status:"OWNER",row,portfolioArchive,powerStackReview,edition,thesis});
    }catch(e){if(e instanceof Rejected){res.setHeader("Set-Cookie",clear(REFRESH));return json(res,401,{status:"SIGN_IN_REQUIRED"});}return json(res,503,{status:"OWNER_READ_UNAVAILABLE"});}
   }
   if(req.method!=="GET")return json(res,405,{status:"METHOD_NOT_ALLOWED"});
   const name=u.pathname==="/"?"index.html":u.pathname.slice(1);
   if(!/^(?:[a-zA-Z0-9-]+\.(?:js|css|html)|api\/snapshot\.json)$/.test(name))return json(res,404,{status:"NOT_FOUND"});
   let file=await readFile(resolve(dist,name));
   if(name==="index.html"){
    const html=file.toString().replace('<script type="module" src="./hosted-reader.js"></script>','<script type="module" src="./owner-reader.js"></script>').replace('<span id="mode" class="tag">Research desk</span>','<span id="mode" class="tag">Checking session</span><button id="owner-auth" class="button" disabled>Sign in</button>');
    file=Buffer.from(html);
   }
   res.writeHead(200,{"Content-Type":name.endsWith(".js")?"text/javascript; charset=utf-8":name.endsWith(".css")?"text/css; charset=utf-8":name.endsWith(".json")?"application/json":"text/html; charset=utf-8"});res.end(file);
  }catch{return json(res,503,{status:"UNAVAILABLE"});}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const origin=process.env.PARETO_OWNER_ORIGIN??process.env.RENDER_EXTERNAL_URL;
 if(!origin)throw Error("Set PARETO_OWNER_ORIGIN or RENDER_EXTERNAL_URL");
 createOwnerServer(origin).listen(Number(process.env.PORT??4173),"0.0.0.0");
}
