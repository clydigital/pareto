import test from "node:test";
import assert from "node:assert/strict";
import {collectHostedX,readHostedX} from "../jobs/hosted-x-wire.ts";
const now=new Date("2026-12-06T02:00:00Z"), env={PARETO_OFFICIAL_APPROVED:"yes"};
test("bounded free X collection and durable fallback on failed or empty sweeps",async()=>{
 let count=0;
 const fetcher=(async(url:URL|string)=>{count++;const h=new URL(String(url)).pathname.split("/")[3];return new Response(JSON.stringify({code:200,results:[{type:"status",id:String(123456789+count),text:"Fixture",created_at:new Date(+now-3600000).toISOString(),author:{screen_name:h}}]}));}) as typeof fetch;
 const r=await collectHostedX({version:1,entries:{}},env,fetcher,()=>now);assert.equal(r.requests,7);assert.equal(r.status,"ACQUIRED");assert.equal(readHostedX(r.cache,now).posts.length,7);
 const later=new Date(+now+24*3600000),blocked=(async()=>new Response("",{status:429})) as typeof fetch;
 const s=await collectHostedX(r.cache,env,blocked,()=>later);assert.equal(s.requests,1);assert.equal(readHostedX(s.cache,later).posts.length,7);assert.equal(readHostedX(s.cache,later).status,"STALE_PREVIEW");
 const p=await collectHostedX(r.cache,{},fetcher,()=>later);assert.equal(p.requests,0);assert.equal(count,7);
});
