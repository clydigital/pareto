import test from "node:test";
import assert from "node:assert/strict";
import {collectHostedX,readHostedX} from "../jobs/hosted-x-wire.ts";
const now=new Date("2026-12-06T02:00:00Z"), env={PARETO_OFFICIAL_APPROVED:"yes"};
test("bounded free X collection and durable fallback on failed or empty sweeps",async()=>{
 let count=0;
 const fetcher=(async(url:URL|string)=>{count++;const h=new URL(String(url)).pathname.split("/")[3];return new Response(JSON.stringify({code:200,results:[{type:"status",id:String(123456789+count),text:"Fixture",created_at:new Date(+now-3600000).toISOString(),author:{screen_name:h}}]}));}) as typeof fetch;
 const r=await collectHostedX({version:1,entries:{}},env,fetcher,()=>now);assert.equal(r.requests,7);assert.equal(r.status,"ACQUIRED");assert.equal(readHostedX(r.cache,now).posts.length,7);
 const later=new Date(+now+24*3600000),blocked=(async()=>new Response("",{status:429})) as typeof fetch;
 const s=await collectHostedX(r.cache,env,blocked,()=>later);assert.equal(s.requests,1);assert.equal(s.status,"UNAVAILABLE");assert.equal(s.failed,1);assert.equal(s.deferred,6);assert.equal(readHostedX(s.cache,later).posts.length,7);assert.equal(readHostedX(s.cache,later).status,"STALE_PREVIEW");
 const p=await collectHostedX(r.cache,{},fetcher,()=>later);assert.equal(p.requests,0);assert.equal(count,7);
});

test("empty, partial and failed provider results are distinct without extra calls",async()=>{
 const cache={version:1,entries:{}};
 const empty=(async()=>new Response(JSON.stringify({code:200,results:[]}))) as typeof fetch;
 const e=await collectHostedX(cache,env,empty,()=>now);
 assert.equal(e.requests,7);assert.equal(e.status,"NO_NEW_USABLE_POSTS");assert.equal(e.successful,7);
 const truncated=(async()=>new Response(null,{status:204})) as typeof fetch;
 const t=await collectHostedX(cache,env,truncated,()=>now);
 assert.equal(t.requests,7);assert.equal(t.status,"PARTIAL");assert.equal(t.truncated,7);
 assert.ok(readHostedX(t.cache,now).attempts.every(a=>a.status==="PARTIAL"));
 let count=0;
 const mixed=(async()=>++count===2?new Response("",{status:429}):new Response(JSON.stringify({code:200,results:[]}))) as typeof fetch;
 const m=await collectHostedX(cache,env,mixed,()=>now);
 assert.equal(m.requests,2);assert.equal(m.status,"PARTIAL");assert.equal(m.successful,1);assert.equal(m.failed,1);assert.equal(m.deferred,5);
});
test("bounded outage lookback, exact dedup and original post freshness",async()=>{
 const cache={version:1,entries:{}};
 const seen:number[]=[];
 const fetcher=(async(url:URL|string)=>{
  const u=new URL(String(url));seen.push(Number(u.searchParams.get("since")));
  const h=u.pathname.split("/")[3];
  return new Response(JSON.stringify({code:200,results:h==="KobeissiLetter"?[{type:"status",id:"123456789012",text:"Old fixture",created_at:new Date(+now-48*3600000).toISOString(),author:{screen_name:h}}]:[]}));
 }) as typeof fetch;
 const r=await collectHostedX(cache,env,fetcher,()=>now);
 assert.equal(r.requests,7);assert.equal(seen[0],Math.floor((+now-72*3600000)/1000));
 assert.equal(readHostedX(r.cache,now).posts.length,1);
 assert.equal(readHostedX(r.cache,now).status,"STALE_PREVIEW");
});
