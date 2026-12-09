import test from "node:test";
import assert from "node:assert/strict";
import {INDUSTRY_FEEDS,parseIndustryFeed,collectIndustryRss,readIndustryRss} from "../collectors/industry-rss.ts";
const now=new Date("2026-12-10T00:00:00Z");
const direct=INDUSTRY_FEEDS[0],google=INDUSTRY_FEEDS.find(x=>x.kind==="SEARCH")!;
const rss=(title:string,link:string,source="",date="Wed, 09 Dec 2026 15:00:00 GMT")=>"<rss><channel><item><title>"+title+"</title><link>"+link+"</link><pubDate>"+date+"</pubDate>"+source+"<description>SECRET ARTICLE BODY</description></item></channel></rss>";
test("metadata only; date and URL identity validated",()=>{
 const r=parseIndustryFeed(rss("Uranium &amp; contracts","https://www.world-nuclear-news.org/articles/test?utm_source=rss"),direct,now);
 assert.equal(r.length,1);assert.equal(r[0].title,"Uranium & contracts");assert.equal(r[0].url,"https://www.world-nuclear-news.org/articles/test");assert.ok(!JSON.stringify(r).includes("SECRET"));
 assert.throws(()=>parseIndustryFeed(rss("Bad","https://evil.example/x"),direct,now));
 assert.throws(()=>parseIndustryFeed("<!DOCTYPE rss><rss></rss>",direct,now));
 assert.equal(parseIndustryFeed(rss("Old","https://www.world-nuclear-news.org/articles/old","","Tue, 01 Dec 2026 15:00:00 GMT"),direct,now).length,0);
});
test("Google source is a discovery wrapper; strips publisher suffix",()=>{
 const rows=parseIndustryFeed(rss("New contract - Example","https://news.google.com/rss/articles/abc","<source>Example</source>"),google,now);
 assert.equal(rows[0].publisher,"Example");assert.equal(rows[0].title,"New contract");assert.equal(rows[0].kind,"SEARCH");
});
test("bounded rotation, cooldown, deduplication and expiry",async()=>{
 let calls=0;
 const transport:typeof fetch=async input=>{calls++;const u=new URL(String(input));const g=u.hostname==="news.google.com";return new Response(rss("Same event",g?"https://news.google.com/rss/articles/abc":"https://"+u.hostname+"/articles/test",g?"<source>Example</source>":""));};
 const a=await collectIndustryRss({version:1},transport,now);
 assert.equal(calls,7);assert.equal(readIndustryRss(a.cache,now).rows.length,1);
 const b=await collectIndustryRss(a.cache,transport,new Date(+now+1000));
 assert.equal(calls,13);assert.equal(readIndustryRss(b.cache,new Date(+now+1000)).rows.length,1);
 assert.equal(readIndustryRss(b.cache,new Date(+now+80*3600000)).rows.length,0);
 const c=await collectIndustryRss(b.cache,async()=>new Response("",{status:429}),new Date(+now+7*3600000));
 assert.equal(readIndustryRss(c.cache,new Date(+now+7*3600000)).rows.length,1);
});

test("active registry uses verified direct endpoints and avoids denied or rate-limited publishers",()=>{
 assert.equal(INDUSTRY_FEEDS.filter(f=>f.kind==="DIRECT").length,7);
 assert.equal(INDUSTRY_FEEDS.filter(f=>f.kind==="SEARCH").length,17);
 assert.ok(INDUSTRY_FEEDS.some(f=>f.id==="memory"&&f.url.endsWith("/feed/Semiconductors.html")));
 assert.equal(INDUSTRY_FEEDS.find(f=>f.id==="asia-chip")?.region,"US");
 assert.ok(!INDUSTRY_FEEDS.some(f=>["datacentres","mining","offshore"].includes(f.id)));
});
test("403 and 429 sources wait at least 24h before another attempt",async()=>{
 const seen:string[]=[];
 const denied:typeof fetch=async input=>{seen.push(String(input));return new Response("",{status:429});};
 const a=await collectIndustryRss({version:1},denied,now);
 const first=new Set(seen);seen.length=0;
 await collectIndustryRss(a.cache,denied,new Date(+now+7*3600000));
 assert.ok(seen.length>0);assert.ok(seen.every(u=>!first.has(u)));
});

test("Google host stops further batches after 429 and cools down without blocking publishers",async()=>{
 const seen:string[]=[];
 const transport:typeof fetch=async input=>{
  const u=new URL(String(input));seen.push(u.hostname);
  return u.hostname==="news.google.com"?new Response("",{status:429}):new Response(rss("Same event","https://"+u.hostname+"/articles/test"));
 };
 const first=await collectIndustryRss({version:1},transport,now);
 assert.equal(seen.filter(s=>s==="news.google.com").length,2);
 assert.equal(seen.filter(s=>s!=="news.google.com").length,3);
 seen.length=0;
 await collectIndustryRss(first.cache,transport,new Date(+now+60*60*1000));
 assert.equal(seen.filter(s=>s==="news.google.com").length,0);
 assert.equal(seen.filter(s=>s!=="news.google.com").length,2);
});

test("AP Flipboard accepts only AP original URLs and never retains body visuals; AP Google requires AP attribution",()=>{
 const f=INDUSTRY_FEEDS.find(x=>x.id==="ap-business")!,g=INDUSTRY_FEEDS.find(x=>x.id==="ap-fed-search")!;
 const a=parseIndustryFeed(rss("Fed decision","https://apnews.com/article/test").replace("</item>",'<content:encoded><![CDATA[<img src="https://apnews.com/chart.png" width="1000" height="700"/>]]></content:encoded></item>'),f,now);
 assert.equal(a[0].publisher,"Associated Press via Flipboard");assert.equal(a[0].visualCandidates,undefined);
 assert.throws(()=>parseIndustryFeed(rss("Wrapper","https://flipboard.com/article/test"),f,now));
 assert.throws(()=>parseIndustryFeed(rss("Other","https://news.google.com/rss/articles/abc","<source>Other</source>"),g,now));
 assert.equal(parseIndustryFeed(rss("Fed - AP News","https://news.google.com/rss/articles/abc","<source>AP News</source>"),g,now)[0].publisher,"AP News");
});
