import test from "node:test";import assert from "node:assert/strict";
import {normalizePage,xPreview,readXPreview,X_ROSTER} from "../collectors/x-wire.ts";
const now=new Date("2026-12-03T20:00:00Z"),at="2026-12-03T19:00:00Z",handle="KobeissiLetter",id="2113177723749421000";
const fx={code:200,results:[{type:"status",id,author:{screen_name:handle},created_at:at,text:"Fixture research claim"}]};
test("exact roster, attribution, time and private preview validation",()=>{assert.equal(X_ROSTER.length,16);assert.equal(X_ROSTER.filter(h=>h.toLowerCase()==='unusual_whales').length,1);assert.equal(normalizePage("FxEmbed",fx,handle,now).posts.length,1);assert.equal(normalizePage("FxEmbed",fx,"OddStats",now).posts.length,0);assert.throws(()=>normalizePage("FxEmbed",fx,"bluekurtic",now));assert.equal(normalizePage("FxEmbed",{...fx,results:[{...fx.results[0],created_at:"2026-12-04T01:00:00Z"}]},handle,now).posts.length,0);});
test("paid fallback only one approved request per run; no credentials leaked to free host",async()=>{const calls:string[]=[];const f=(async(url,init)=>{const host=new URL(String(url)).hostname;calls.push(host);if(host==="api.fxtwitter.com"){assert.equal(new Headers(init?.headers).has("Authorization"),false);return new Response("",{status:429});}assert.equal(new Headers(init?.headers).get("Authorization"),"Bearer fixture");return new Response(JSON.stringify({tweets:[{id,author:{userName:handle},createdAt:at,text:"Fixture"}]}));}) as typeof fetch;const p=await xPreview([handle,"OddStats"],{PARETO_X_BACKUP:"GetXAPI",PARETO_X_PAID_APPROVED:"yes",GetXAPI_KEY:"fixture"},f,()=>now);assert.deepEqual(calls,["api.fxtwitter.com","api.getxapi.com"]);assert.equal(p.posts.length,1);assert.equal(p.complete,false);assert.equal(readXPreview(p,now).posts.length,1);});
test("social and tweet provider documented fields",()=>{assert.equal(normalizePage("SocialData",{tweets:[{id_str:id,user:{screen_name:handle},tweet_created_at:at,full_text:"Fixture"}]},handle,now).posts.length,1);assert.equal(normalizePage("TweetAPI",{data:[{id,author:{username:handle},createdAt:at,text:"Fixture"}]},handle,now).posts.length,1);});

test("full updated roster includes Liz Ann Sonders and retains her attributed posts",async()=>{const calls:string[]=[];const f=(async(url)=>{const h=new URL(String(url)).pathname.split("/")[3];calls.push(h);return new Response(JSON.stringify({code:200,results:h==="LizAnnSonders"?[{type:"status",id,author:{screen_name:h},created_at:at,text:"Fixture only"}]:[]}));}) as typeof fetch;const p=await xPreview(X_ROSTER,{},f,()=>now);assert.equal(calls.length,16);assert.equal(p.attempts.length,16);assert.equal(readXPreview(p,now).posts[0].handle,"LizAnnSonders");});

test("Unusual Whales: reject wrong authors and reposts, retain one canonical ID",()=>{
 const author={screen_name:"unusual_whales"}, post={...fx.results[0],author};
 const results=[post,post,{...post,id:"123456789",author:{screen_name:"other"}},{...post,id:"123456790",text:"RT @other: repost"}];
 const r=normalizePage("FxEmbed",{code:200,results},"unusual_whales",now);
 assert.deepEqual(r.posts.map(x=>x.url),["https://x.com/unusual_whales/status/"+id]);
 assert.equal(r.posts[0].attribution,"THIRD_PARTY_ONLY");
});
