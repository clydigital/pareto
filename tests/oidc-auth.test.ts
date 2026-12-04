import test from "node:test";import assert from "node:assert/strict";import {verifyOidc,ISSUER,AUDIENCE,WORKFLOW} from "../storage/oidc-auth.ts";
test("OIDC exact owner, workflow, repository, signature and expiry",async()=>{
 const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const jwk={...await crypto.subtle.exportKey("jwk",pair.publicKey),kid:"fixture",alg:"RS256",use:"sig"};
 const now=2000000000,claims={iss:ISSUER,aud:AUDIENCE,repository:"clydigital/pareto",repository_id:"1478756379",repository_owner_id:"184374203",actor_id:"184374203",ref:"refs/heads/main",workflow_ref:WORKFLOW,event_name:"workflow_dispatch",iat:now-1,nbf:now-1,exp:now+200};
 const enc=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
 const sign=async(c:unknown,h:unknown={alg:"RS256",kid:"fixture"})=>{const t=enc(h)+"."+enc(c);const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,new TextEncoder().encode(t));return t+"."+Buffer.from(sig).toString("base64url");};
 const keys=async()=>[jwk];assert.equal(await verifyOidc(await sign(claims),keys,now),true);
 for(const patch of [{actor_id:"other"},{ref:"refs/heads/test"},{event_name:"pull_request"},{repository_id:"9"},{aud:"other"},{exp:now-2},{workflow_ref:"other"}])assert.equal(await verifyOidc(await sign({...claims,...patch}),keys,now),false);
 assert.equal(await verifyOidc(await sign({...claims,event_name:"schedule"}),keys,now),true);
 assert.equal(await verifyOidc(await sign({...claims,event_name:"schedule",actor_id:"other"}),keys,now),false);
 const t=await sign(claims);assert.equal(await verifyOidc(t.slice(0,t.lastIndexOf(".")+1)+Buffer.alloc(256).toString("base64url"),keys,now),false);
 assert.equal(await verifyOidc(await sign(claims,{alg:"none",kid:"fixture"}),keys,now),false);
});
