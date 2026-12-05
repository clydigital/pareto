import test from "node:test";
import assert from "node:assert/strict";
import {createOwnerServer,sessionCookie,sameOrigin} from "../web/owner-server.js";
const origin="https://pareto.example.com";
test("persistent cookie is host-only, secure, http-only and 30 days; shared hosting rejected",()=>{
 const cookie=sessionCookie("fixtureRefreshToken");
 assert.match(cookie,/^__Host-pareto-refresh=/);
 for(const attr of ["Path=/","Secure","HttpOnly","SameSite=Lax","Max-Age=2592000"])assert.ok(cookie.includes(attr));
 assert.ok(!cookie.includes("Domain="));
 assert.throws(()=>sessionCookie("bad;cookie"));
 assert.throws(()=>createOwnerServer("https://someone.github.io"));
 assert.equal(sameOrigin({headers:{origin,"sec-fetch-site":"cross-site"}},origin),false);
});
test("owner flow gates anonymous and unauthorized reads, rotates cookies and signs out",async()=>{
 const realFetch=globalThis.fetch;
 let owner=true,revoked=false,refreshes=0,upstreamCalls=0;
 globalThis.fetch=async(input,options)=>{
  upstreamCalls++;const u=new URL(String(input));
  if(u.pathname==="/auth/v1/token"){
   if(revoked)return new Response("{}",{status:400});
   refreshes++;return Response.json({refresh_token:"fixtureRefresh"+refreshes,access_token:"fixtureAccess",expires_in:3600});
  }
  if(u.pathname==="/auth/v1/logout"){revoked=true;return new Response(null,{status:204});}
  if(u.pathname.endsWith("/pareto_dashboard_snapshot"))return Response.json(owner?[{revision:6,snapshot:{version:1},committed_at:"2026-12-05T00:00:00Z"}]:[]);
  return Response.json([]);
 };
 const s=createOwnerServer(origin);
 await new Promise<void>(r=>s.listen(0,"127.0.0.1",r));
 const addr=s.address();assert.ok(addr&&typeof addr==="object");
 const base="http://127.0.0.1:"+addr.port;
 const post=(path,cookie="",o=origin)=>realFetch(base+path,{method:"POST",headers:{origin:o,cookie},redirect:"manual"});
 try{
  assert.equal((await post("/api/owner")).status,401);
  assert.equal((await post("/api/owner","__Host-pareto-refresh=fixtureRefresh0","https://wrong.example")).status,403);
  assert.equal(upstreamCalls,0);
  const login=await realFetch(base+"/auth/login",{redirect:"manual"});assert.equal(login.status,303);
  const u=new URL(login.headers.get("location")!);assert.equal(u.searchParams.get("redirect_to"),origin+"/auth/callback");assert.equal(u.searchParams.get("code_challenge_method"),"s256");
  const verifier=login.headers.get("set-cookie")!.split(";")[0];
  const bad=await realFetch(base+"/auth/callback?code=fixtureCode",{redirect:"manual"});assert.equal(bad.headers.get("location"),"/?auth=failed");
  const callback=await realFetch(base+"/auth/callback?code=fixtureCode",{headers:{cookie:verifier},redirect:"manual"});assert.equal(callback.headers.get("location"),"/");
  const c=callback.headers.getSetCookie().find(x=>x.startsWith("__Host-pareto-refresh="))!.split(";")[0];
  const restored=await post("/api/owner",c);assert.equal(restored.status,200);assert.match(restored.headers.get("cache-control")!,/no-store/);
  const body=await restored.json();assert.equal(body.status,"OWNER");assert.equal(body.row.revision,6);assert.ok(!JSON.stringify(body).includes("fixtureAccess"));
  const next=restored.headers.get("set-cookie")!.split(";")[0];assert.notEqual(c,next);
  owner=false;const denied=await post("/api/owner",next);assert.equal(denied.status,401);assert.match(denied.headers.get("set-cookie")!,/Max-Age=0/);
  owner=true;const loggedOut=await post("/auth/logout",next);assert.equal(loggedOut.status,200);assert.equal((await loggedOut.json()).status,"SIGNED_OUT");assert.ok(revoked);
  assert.equal((await post("/api/owner",next)).status,401);
 }finally{globalThis.fetch=realFetch;await new Promise<void>(r=>s.close(()=>r()));}
});
