import test from "node:test";
import assert from "node:assert/strict";
import {bodyVisualCandidates,retainBodyVisuals} from "../collectors/industry-rss-visuals.ts";
import {INDUSTRY_FEEDS,parseIndustryFeed,readIndustryRss} from "../collectors/industry-rss.ts";
const now=new Date("2026-12-10T00:00:00Z"),article="https://www.world-nuclear-news.org/articles/test";
const body='<nav><img src="/nav.png" alt="Navigation picture"></nav><figure><img src="/chart.png" width="640" height="480" alt="Demand outlook"><figcaption>Figure 1: uranium supply</figcaption></figure><img src="/chart.png" alt="Duplicate chart"><img src="/logo.png" alt="Publisher logo"><img src="https://cdn.site.com/pixel.png" width="1"><img src="https://cdn.site.com/img.png?token=secret" alt="Restricted chart"><img src="http://insecure.site.com/chart.png" alt="Insecure chart"><img src="https://127.0.0.1/chart.png" alt="Internal chart"><script><img src="/fake.png" alt="Not content"></script><p>ARTICLE TEXT NOT RETAINED</p>';
test("body-only visual candidates exclude decoration, duplicates and unsafe URLs",()=>{
 const a=bodyVisualCandidates(body,article,now);
 assert.equal(a.length,1);assert.equal(a[0].url,"https://www.world-nuclear-news.org/chart.png");assert.equal(a[0].caption,"Figure 1: uranium supply");assert.equal(a[0].status,"UNVERIFIED_LINK");assert.ok(!JSON.stringify(a).includes("ARTICLE TEXT"));
 assert.deepEqual(retainBodyVisuals(a,article,now),a);
 assert.deepEqual(retainBodyVisuals([{...a[0],candidateId:"tampered"}],article,now),[]);
 assert.deepEqual(retainBodyVisuals(a,article,new Date(+now+73*3600000)),[]);
});
test("only direct full-content RSS has candidates, not descriptions or search wrappers",()=>{
 const xml=(extra:string,url=article)=>'<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><item><title>Test</title><link>'+url+'</link><pubDate>Wed, 09 Dec 2026 15:00:00 GMT</pubDate>'+extra+'</item></channel></rss>';
 const direct=INDUSTRY_FEEDS[0],search=INDUSTRY_FEEDS.find(x=>x.kind==="SEARCH")!;
 assert.equal(parseIndustryFeed(xml('<description><![CDATA['+body+']]></description>'),direct,now)[0].visualCandidates,undefined);
 const row=parseIndustryFeed(xml('<content:encoded><![CDATA['+body+']]></content:encoded>'),direct,now)[0];assert.equal(row.visualCandidates?.length,1);
 assert.equal(readIndustryRss({industryRss:{version:1,rows:[row],sources:{}}},now).rows[0].visualCandidates?.length,1);
 assert.equal(parseIndustryFeed(xml('<source>Publisher</source><content:encoded><![CDATA['+body+']]></content:encoded>',"https://news.google.com/rss/articles/test"),search,now)[0].visualCandidates,undefined);
});
test("candidate cap remains bounded",()=>{
 const html=Array.from({length:9},(_,i)=>'<figure><img src="/chart'+i+'.png" alt="Industry demand chart"></figure>').join("");
 assert.equal(bodyVisualCandidates(html,article,now).length,4);
});
