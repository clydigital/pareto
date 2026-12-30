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

import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
test("X archive freshness uses publication not retrieval and exact original evidence survives discovery",()=>{
 const js=readFileSync(new URL("../web/hosted-auth.js",import.meta.url),"utf8");
 const start=js.indexOf("function readXArchive("),end=js.indexOf("async function ownerResearchIndex",start);
 const out=runInNewContext(js.slice(start,end)+`
 const old={id:"123456789",handle:"KobeissiLetter",url:"https://x.com/KobeissiLetter/status/123456789",publishedAt:"2026-11-30T19:00:00Z",retrievedAt:"2026-12-07T05:59:00Z",text:"Verified archive fixture",verified:true};
 const archive=readXArchive([{source_at:"2026-12-07T05:59:00Z",posts:[old]}],now);
 const fresh={id:"123456790",handle:"KobeissiLetter",url:"https://x.com/KobeissiLetter/status/123456790",publishedAt:"2026-12-07T05:55:00Z",retrievedAt:"2026-12-07T05:59:00Z",text:"Discovery fixture",provider:"FxEmbed",verified:true};
 const mixed=mergeXArchive({asOf:fresh.retrievedAt,posts:[fresh,{...old,text:"Mirror replacement",provider:"FxEmbed"}]},archive,now);
 const noArchive=mergeXArchive({asOf:fresh.retrievedAt,posts:[{...fresh,publishedAt:"2026-11-30T19:00:00Z"}]},null,now);
 ({archive,mixed,noArchive})
 `,{now:Date.parse("2026-12-07T06:00:00Z")});
 assert.equal(out.archive.status,"STALE_ARCHIVE");
 assert.equal(out.mixed.status,"DISCOVERY_PREVIEW");assert.equal(out.mixed.verifiedCount,1);
 assert.equal(out.mixed.latestPublishedAt,"2026-12-07T05:55:00Z");
 assert.equal(out.mixed.posts[0].verified,false);assert.equal(out.mixed.posts[1].text,"Verified archive fixture");
 assert.equal(out.noArchive.status,"STALE_FALLBACK");assert.equal(out.noArchive.verifiedCount,0);
});

test("priority accounts are refreshed independently after 90 minutes; blocked provider backs off",async()=>{
 const calls:string[]=[];
 const empty=(async(url:URL|string)=>{calls.push(new URL(String(url)).pathname.split("/")[3]);return new Response(JSON.stringify({code:200,results:[]}));}) as typeof fetch;
 const first=await collectHostedX({version:1,entries:{}},env,empty,()=>now);assert.equal(first.requests,7);
 calls.length=0;
 const later=new Date(+now+2*3600000);
 const second=await collectHostedX(first.cache,env,empty,()=>later);assert.equal(second.requests,7);assert.deepEqual(calls.slice(0,2),["KobeissiLetter","zerohedge"]);
 assert.ok(!calls.includes("HFI_Research"));
 const blocked=(async()=>new Response("",{status:429})) as typeof fetch;
 const b=await collectHostedX(second.cache,env,blocked,()=>new Date(+later+2*3600000));assert.equal(b.requests,1);
 const q=await collectHostedX(b.cache,env,empty,()=>new Date(+later+3*3600000));assert.equal(q.status,"PROVIDER_BACKOFF");assert.equal(q.requests,0);
});

test("Kobeissi and ZeroHedge go first; FirstSquawk follows ordinary rotation; retries stay within seven requests",async()=>{
 const calls:string[]=[];
 const unavailable=(async(url:URL|string)=>{
  const h=new URL(String(url)).pathname.split("/")[3];calls.push(h);
  if(["KobeissiLetter","zerohedge"].includes(h)&&calls.filter(x=>x===h).length===1)return new Response("",{status:404});
  return new Response(JSON.stringify({code:200,results:[]}));
 }) as typeof fetch;
 const r=await collectHostedX({version:1,entries:{}},env,unavailable,()=>now);
 assert.deepEqual(calls.slice(0,4),["KobeissiLetter","zerohedge","KobeissiLetter","zerohedge"]);
 assert.equal(r.requests,7);assert.equal(r.deferred,2);
 assert.equal(readHostedX(r.cache,now).attempts.filter(a=>["KobeissiLetter","zerohedge"].includes(a.handle)&&a.status==="EMPTY").length,2);
 assert.ok(!calls.includes("FirstSquawk"));
 const seen:string[]=[];
 const empty=(async(url:URL|string)=>{seen.push(new URL(String(url)).pathname.split("/")[3]);return new Response(JSON.stringify({code:200,results:[]}));}) as typeof fetch;
 const fresh=await collectHostedX({version:1,entries:{}},env,empty,()=>now);
 await collectHostedX(fresh.cache,env,empty,()=>new Date(+now+2*3600000));
 assert.ok(seen.includes("FirstSquawk"));
 assert.deepEqual(seen.slice(7,9),["KobeissiLetter","zerohedge"]);
});

test("16 accounts share the original request and post budgets across rotations",async()=>{
 const calls:string[]=[];
 const transport=(async(url,init)=>{
  const u=new URL(String(url)),h=u.pathname.split("/")[3];
  assert.equal(u.hostname,"api.fxtwitter.com");assert.equal(new Headers(init?.headers).has("Authorization"),false);
  calls.push(h);
  const results=Array.from({length:10},(_,i)=>({type:"status",id:String(123456789+calls.length*100+i),text:"Fixture",created_at:new Date(+now-i*60000).toISOString(),author:{screen_name:h}}));
  return new Response(JSON.stringify({code:200,results}));
 }) as typeof fetch;
 let cache:any={};
 for(let i=0;i<3;i++){
  const r=await collectHostedX(cache,env,transport,()=>now);assert.ok(r.requests<=7);cache=r.cache;
 }
 const view=readHostedX(cache,now);
 assert.equal(view.attempts.length,16);assert.equal(calls.length,16);
 assert.equal(view.posts.length,150);assert.equal(new Set(view.posts.map(x=>x.handle)).size,16);
 assert.ok(view.posts.some(x=>x.handle==="unusual_whales"));assert.equal(view.verifiedCount,0);
});
