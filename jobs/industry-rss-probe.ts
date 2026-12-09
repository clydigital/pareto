// Read-only live diagnostic; no private store, secrets, news text or raw XML output.
import {INDUSTRY_FEEDS,parseIndustryFeed} from "../collectors/industry-rss.ts";
const now=new Date();
const candidate={...INDUSTRY_FEEDS.find(f=>f.id==="memory")!,id:"memory-official",url:"https://www.trendforce.com/feed/Semiconductors.html"};
const feeds=[...INDUSTRY_FEEDS,candidate];
const H={"User-Agent":"Pareto research (+https://github.com/clydigital/pareto)","Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml"};
const safeLocation=(loc:string|null,base:string)=>{try{const u=new URL(loc??"",base);return loc?u.origin+u.pathname:null}catch{return null}};
async function probe(f:typeof candidate){
 const report:any={id:f.id,checkedAt:now.toISOString(),endpoint:new URL(f.url).origin+new URL(f.url).pathname};
 try{
  const response=await fetch(f.url,{headers:H,redirect:"manual",signal:AbortSignal.timeout(8000)});
  report.http=response.status;report.contentType=response.headers.get("content-type");report.redirect=safeLocation(response.headers.get("location"),f.url);
  if(!response.ok){report.status=response.status>=300&&response.status<400?"REDIRECT":"HTTP_FAILED";await response.body?.cancel();return report;}
  const reader=response.body?.getReader();if(!reader)throw Error("NO_BODY");let count=0,raw="",dec=new TextDecoder();
  try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>750000)throw Error("SIZE_LIMIT");raw+=dec.decode(value,{stream:true});}raw+=dec.decode();}finally{await reader.cancel().catch(()=>{});}
  report.bytes=count;report.xml=/<(?:rss|feed)(?:\s|>)/i.test(raw);report.items=[...raw.matchAll(/<(?:item|entry)(?:\s|>)/gi)].length;
  report.dateFields=[...raw.matchAll(/<(?:pubDate|published|updated|dc:date)>([^<]{1,100})<\/(?:pubDate|published|updated|dc:date)>/gi)].map(x=>Date.parse(x[1])).filter(Number.isFinite).length;
  try{const rows=parseIndustryFeed(raw,f,now);report.rows=rows.length;report.latest=rows[0]?.publishedAt??null;report.status=rows.length?"FRESH_PARSED":"NO_RECENT_ITEMS";}catch(e){report.status="PARSE_FAILED";report.failure=e instanceof Error?e.message.slice(0,80):"UNKNOWN";}
 }catch(e){report.status="FETCH_FAILED";report.failure=e instanceof Error?e.name+":"+e.message.slice(0,90):"UNKNOWN";}
 return report;
}
// No retries, no automatic redirect following, max 3 concurrent; Google search
// requests are paced in batches. Each feed checked once in this diagnostic.
for(let i=0;i<feeds.length;i+=3){const rows=await Promise.all(feeds.slice(i,i+3).map(probe));for(const row of rows)console.log("INDUSTRY_RSS_PROBE "+JSON.stringify(row));if(i+3<feeds.length)await new Promise(r=>setTimeout(r,700));}
