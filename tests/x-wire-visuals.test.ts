import test from "node:test";
import assert from "node:assert/strict";
import {normalizePage,readXPreview} from "../collectors/x-wire.ts";
import {collectHostedX,readHostedX} from "../jobs/hosted-x-wire.ts";
import {retainXPhotos} from "../collectors/x-wire-visuals.ts";
const now=new Date("2026-12-10T00:00:00Z"),at=new Date(+now-3600000).toISOString(),handle="KobeissiLetter",id="2113177723749421000";
const photo={type:"photo",url:"https://pbs.twimg.com/media/ABC123?format=png&name=large",width:1200,height:800,altText:"Credit spread chart"};
const fixture={type:"status",id,author:{screen_name:handle},created_at:at,text:"Chart fixture",media:{photos:[photo,{...photo,url:"https://evil.example/media/abc"},photo,{...photo,type:"gif"}],videos:[{...photo,url:"https://pbs.twimg.com/media/video.png"}]}};
test("only original post's safe photo attachments become unverified metadata",()=>{
 const r=normalizePage("FxEmbed",{code:200,results:[fixture]},handle,now);
 const v=r.posts[0].visualCandidates!;assert.equal(v.length,1);assert.equal(v[0].url,photo.url);assert.equal(v[0].alt,photo.altText);assert.equal(v[0].scope,"POST_ATTACHMENT");assert.equal(v[0].status,"UNVERIFIED_LINK");
 assert.deepEqual(retainXPhotos(v,id,now),v);assert.deepEqual(retainXPhotos(v,"different",now),[]);
 const p=readXPreview({version:1,asOf:now.toISOString(),posts:r.posts,attempts:[]},now);assert.equal(p.posts[0].visualCandidates?.length,1);
 assert.equal(normalizePage("FxEmbed",{code:200,results:[{...fixture,possibly_sensitive:true}]},handle,now).posts[0].visualCandidates,undefined);
});
test("existing seven-request collector retains photo candidates and enriches duplicates without refreshing publication",async()=>{
 let calls=0,withMedia=false;const f=(async(url:URL|string)=>{calls++;const h=new URL(String(url)).pathname.split("/")[3];return new Response(JSON.stringify({code:200,results:h===handle?[withMedia?fixture:{...fixture,media:{}}]:[]}));}) as typeof fetch;
 const env={PARETO_OFFICIAL_APPROVED:"yes"},a=await collectHostedX({version:1},env,f,()=>now);
 assert.equal(a.requests,7);assert.equal(readHostedX(a.cache,now).posts[0].visualCandidates,undefined);
 withMedia=true;const later=new Date(+now+2*3600000),b=await collectHostedX(a.cache,env,f,()=>later);
 assert.equal(b.requests,7);assert.equal(calls,14);const r=readHostedX(b.cache,later).posts[0];assert.equal(r.visualCandidates?.length,1);assert.equal(r.publishedAt,at);assert.equal(r.retrievedAt,now.toISOString());assert.equal(r.visualCandidates?.[0].observedAt,later.toISOString());assert.equal(readHostedX(b.cache,later).verifiedCount,0);
});
