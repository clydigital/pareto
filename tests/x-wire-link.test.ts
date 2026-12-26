import test from "node:test";
import assert from "node:assert/strict";
import {fetchXLink, normalizeXLink} from "../collectors/x-wire-link.ts";

const id="9999999999999999999",url="https://x.com/Fixture/status/"+id;
const now=new Date("2026-12-26T20:00:00Z");
const tweet={id,url,created_at:"2026-12-26T19:00:00Z",author:{screen_name:"Fixture",protected:false},text:"Inflation",
  media:{photos:[{url:"https://pbs.twimg.com/media/f.jpg?name=orig",type:"photo",width:600,height:400}]}};
test("single link: accept both FxEmbed shapes, keep the string ID and mark third-party",()=>{
 for(const payload of [{code:200,tweet},{code:200,status:{...tweet,type:"status"}}]){
  const p=normalizeXLink(url,payload,now);
  assert.equal(p.id,id);assert.equal(p.attribution,"THIRD_PARTY_ONLY");
  assert.equal(p.visualCandidates[0].status,"UNVERIFIED_LINK");
 }
});
test("reject identity, visibility, timestamp and content mismatches",()=>{
 for(const patch of [{id:Number(id)},{url:"https://x.com/Other/status/"+id},{author:{screen_name:"Other",protected:false}},
  {author:{screen_name:"Fixture",protected:true}},{created_timestamp:1},{created_at:"2099-01-01T00:00:00Z"},
  {reposted_by:"Other"},{possibly_sensitive:true},{text:" "}])
   assert.throws(()=>normalizeXLink(url,{code:200,tweet:{...tweet,...patch}},now));
});
test("one bounded, keyless request, no redirect or retry on 429",async()=>{
 let calls=0;
 const transport=(async(input:URL|string,init:RequestInit)=>{
  calls++;assert.equal(String(input),"https://api.fxtwitter.com/i/status/"+id);
  assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");
  assert.equal(new Headers(init.headers).has("Authorization"),false);
  return new Response("",{status:429});
 }) as typeof fetch;
 await assert.rejects(fetchXLink("https://x.com.evil/Fixture/status/"+id,transport),/canonical/);
 assert.equal(calls,0);
 await assert.rejects(fetchXLink(url,transport),/429/);
 assert.equal(calls,1);
});
test("oversize and HTML responses fail closed",async()=>{
 await assert.rejects(fetchXLink(url,async()=>new Response("x".repeat(2000001))),/too large/);
 await assert.rejects(fetchXLink(url,async()=>new Response("<html>blocked</html>")),/Invalid public X/);
});
