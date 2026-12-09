import {createHash} from "node:crypto";
import {boundedText,officialFailure} from "./official-sources.ts";
import {bodyVisualCandidates,retainBodyVisuals} from "./industry-rss-visuals.ts";
import type {BodyVisual} from "./industry-rss-visuals.ts";
const HOUR=3600000, MAX_AGE=72*HOUR, MAX_ROWS=72;
type Feed={id:string;publisher:string;theme:string;url:string;host:string;kind:"DIRECT"|"SEARCH";region?:string;apOnly?:boolean;apFlipboard?:boolean};
const direct=(id:string,publisher:string,theme:string,url:string):Feed=>({id,publisher,theme,url,host:new URL(url).hostname.replace(/^www\./,""),kind:"DIRECT"});
const search=(id:string,theme:string,q:string,region="US",language="en"):Feed=>{
 const p=new URLSearchParams({q:"("+q+") when:3d",hl:language+"-"+region,gl:region,ceid:region+":"+language});
 return {id,publisher:"Google News discovery",theme,url:"https://news.google.com/rss/search?"+p,host:"news.google.com",kind:"SEARCH",region};
};
const apFlip=(id:string,theme:string,slug:string):Feed=>({...direct(id,"Associated Press via Flipboard",theme,"https://flipboard.com/@associatedpress/"+slug+".rss"),apFlipboard:true,apOnly:true});
const apSearch=(id:string,theme:string,q:string):Feed=>({...search(id,theme,"site:apnews.com "+q),publisher:"AP via Google News discovery",apOnly:true});
export const INDUSTRY_FEEDS:readonly Feed[]=[
 direct("nuclear","World Nuclear News","Nuclear & uranium","https://www.world-nuclear-news.org/rss"),
 direct("utilities","Utility Dive","Power & grid","https://www.utilitydive.com/feeds/news/"),
 direct("memory","TrendForce","Semiconductors & memory","https://www.trendforce.com/feed/Semiconductors.html"),
 direct("robotics","The Robot Report","Robotics & automation","https://www.therobotreport.com/feed/"),
 search("nuclear-search","Nuclear & uranium",'"small modular reactor" OR "uranium supply" OR HALEU OR "nuclear contract"',"CA"),
 search("grid-search","Power & grid",'"transformer shortage" OR "grid investment" OR "power purchase agreement"'),
 search("water-search","Water & cooling",'"water infrastructure" OR desalination OR "liquid cooling" OR "water treatment"'),
 search("ai-search","AI infrastructure & cooling",'"GPU orders" OR "AI capex" OR "data center cancellations" OR "optical networking"'),
 search("asia-chip","Semiconductors & memory",'"HBM" OR "advanced packaging" OR "memory pricing" OR "custom silicon"',"US"),
 search("robot-search","Robotics & automation",'"warehouse automation" OR "industrial robots" OR humanoid'),
 search("minerals-search","Critical minerals",'"copper supply" OR "rare earths" OR "critical minerals"',"AU"),
 search("malaysia-search","Malaysia & offshore",'"Bursa Malaysia" OR "Petronas contracts" OR "data centre power"',"MY"),
 search("agriculture-search","Agriculture & fertilisers",'"fertilizer supply" OR potash OR "crop shortage"'),
 search("cyber-search","Cybersecurity",'"cybersecurity spending" OR "cloud security"'),
 search("credit-search","Macro & financial stress",'"private credit" OR "refinancing stress" OR "funding stress" OR "loan defaults"'),
 search("energy-search","Macro & energy",'"Hormuz" OR "refinery outage" OR "tanker rates" OR "LNG supply"'),
 search("macro-search","Macro & policy",'"Treasury auction" OR "Japanese carry trade" OR "China stimulus" OR "input costs"'),
 apFlip("ap-business","AP Business & finance","business-and-finance-pbj3bpclz"),
 apFlip("ap-tech","AP Technology & AI","technology-uvt65hdqz"),
 apFlip("ap-top","AP Macro & geopolitics","top-stories-u7govdf1z"),
 apSearch("ap-all-search","AP General discovery",""),
 apSearch("ap-fed-search","AP Macro & policy",'("Federal Reserve" OR inflation OR tariffs)'),
 apSearch("ap-ai-search","AP Technology & AI",'("artificial intelligence" OR Nvidia OR semiconductors)'),
 apSearch("ap-energy-search","AP Macro & geopolitics",'(oil OR Iran OR Hormuz OR tariffs)')
];
const feeds=new Map(INDUSTRY_FEEDS.map(f=>[f.id,f]));
type Row={id:string;feedId:string;theme:string;publisher:string;title:string;url:string;publishedAt:string;retrievedAt:string;kind:"DIRECT"|"SEARCH";visualCandidates?:BodyVisual[]};
const stamp=(x:unknown,now:Date)=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=+now?new Date(x).toISOString():null;
function decode(v:string){
 return v.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,x:string)=>{
  const names:Record<string,string>={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "};
  if(x[0]!=="#")return names[x.toLowerCase()]??m;
  const n=x[1].toLowerCase()==="x"?parseInt(x.slice(2),16):Number(x.slice(1));
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):"";
 });
}
const field=(block:string,tag:string)=>decode(block.match(new RegExp("<"+tag+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+tag+">","i"))?.[1]??"").trim();
const plain=(v:string)=>v.replace(/<[^>]*>/g," ").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
function safeUrl(raw:unknown,feed:Feed){
 if(typeof raw!=="string"||raw.length>900)return null;
 try{const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.port||(feed.apFlipboard?u.hostname.replace(/^www\./,"")!=="apnews.com":u.hostname.replace(/^www\./,"")!==feed.host))return null;
  if(feed.apFlipboard&&!/^\/article\//.test(u.pathname))return null;
  if(feed.kind==="SEARCH"&&!/^\/rss\/articles\/|^\/articles\//.test(u.pathname))return null;
  if(u.pathname==="/"||!u.pathname)return null;
  u.hash="";for(const k of [...u.searchParams.keys()])if(/^utm_|^(fbclid|gclid|oc)$/i.test(k))u.searchParams.delete(k);
  return u.toString();
 }catch{return null;}
}
const titleKey=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const rowId=(url:string)=>createHash("sha256").update(url).digest("hex").slice(0,32);
export function parseIndustryFeed(raw:string,feed:Feed,now:Date):Row[]{
 if(raw.length>750000||/<!DOCTYPE|<!ENTITY/i.test(raw)||!/<(?:rss|feed)(?:\s|>)/i.test(raw))throw Error("INVALID_XML");
 const atom=/<feed(?:\s|>)/i.test(raw)&&!/<rss(?:\s|>)/i.test(raw);
 const blocks=[...raw.matchAll(atom?/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi:/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)];
 if(blocks.length>300)throw Error("ITEM_LIMIT");
 const out:Row[]=[],seen=new Set<string>();let structurallyValid=0;
 for(const [,b] of blocks){
  const source=feed.kind==="SEARCH"?plain(field(b,"source")).slice(0,100):feed.publisher;
  if(feed.apOnly&&feed.kind==="SEARCH"&&!/^(?:AP News|Associated Press|The Associated Press|AP)$/i.test(source))continue;
  let title=plain(field(b,"title"));
  if(feed.kind==="SEARCH"&&source&&title.endsWith(" - "+source))title=title.slice(0,-source.length-3).trim();
  const link=atom?decode(b.match(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*\/?>/i)?.[1]??""):field(b,"link");
  const url=safeUrl(link,feed),publishedAt=stamp(field(b,atom?"published":"pubDate")||field(b,atom?"updated":"dc:date"),now);
  if(!title||title.length>500||!url||!publishedAt||!source)continue;
  structurallyValid++;if(+now-Date.parse(publishedAt)>MAX_AGE||seen.has(url))continue;
  // Only the full-body content field, never teasers, media thumbnails or Google wrappers.
  const fullBody=feed.kind==="DIRECT"&&!feed.apFlipboard?(atom?(/<content\b[^>]*\btype\s*=\s*["'](?:html|xhtml)["']/i.test(b)?field(b,"content"):""):field(b,"content:encoded")):"";
  const visualCandidates=fullBody?bodyVisualCandidates(fullBody,url,now):[];
  seen.add(url);out.push({id:rowId(url),feedId:feed.id,theme:feed.theme,publisher:source,title,url,publishedAt,retrievedAt:now.toISOString(),kind:feed.kind,...(visualCandidates.length?{visualCandidates}:{})});
 }
 if(blocks.length&&!structurallyValid)throw Error("INVALID_ITEMS");
 return out.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,12);
}
function retained(raw:any,now:Date):Row[]{
 if(!Array.isArray(raw))return [];
 const rows:Row[]=[];
 for(const r of raw.slice(0,MAX_ROWS)){
  const f=feeds.get(r?.feedId),p=stamp(r?.publishedAt,now),t=stamp(r?.retrievedAt,now);
  if(!f||!p||!t||Date.parse(p)>Date.parse(t)||+now-Date.parse(p)>MAX_AGE||+now-Date.parse(t)>MAX_AGE||safeUrl(r.url,f)!==r.url||r.id!==rowId(r.url)||typeof r.title!=="string"||!r.title.trim()||r.title.length>500||typeof r.publisher!=="string"||!r.publisher.trim()||r.publisher.length>120)continue;
  if(f.apOnly&&f.kind==="SEARCH"&&!/^(?:AP News|Associated Press|The Associated Press|AP)$/i.test(r.publisher))continue;
  const visualCandidates=f.kind==="DIRECT"&&!f.apFlipboard?retainBodyVisuals(r.visualCandidates,r.url,now):[];
  rows.push({id:r.id,feedId:f.id,theme:f.theme,publisher:f.kind==="DIRECT"?f.publisher:r.publisher,title:r.title,url:r.url,publishedAt:p,retrievedAt:t,kind:f.kind,...(visualCandidates.length?{visualCandidates}:{})});
 }
 return rows;
}
function dedup(rows:Row[]){
 const seen=new Set<string>(),titles=new Set<string>(),counts=new Map<string,number>(),out:Row[]=[];
 // Prefer publisher originals over Google wrappers; then newest within each kind.
 for(const r of [...rows].sort((a,b)=>Number(a.kind==="SEARCH")-Number(b.kind==="SEARCH")||b.publishedAt.localeCompare(a.publishedAt))){
  const key=titleKey(r.title);if(seen.has(r.url)||titles.has(key)||(counts.get(r.theme)??0)>=8)continue;
  seen.add(r.url);titles.add(key);counts.set(r.theme,(counts.get(r.theme)??0)+1);out.push(r);
 }
 return out.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,MAX_ROWS);
}
export async function collectIndustryRss(cache:any,transport:typeof fetch,now:Date){
 const old=cache?.industryRss?.version===1?cache.industryRss:{},state:Record<string,any>={};
 for(const f of INDUSTRY_FEEDS){const p=old.sources?.[f.id];if(p)state[f.id]={attemptedAt:stamp(p.attemptedAt,now),successAt:stamp(p.successAt,now),status:String(p.status??"NOT_RUN").slice(0,40)};}
 // Three publisher feeds and four thematic feeds per existing run; rotate least-recent attempts.
 const due=(kind:Feed["kind"],cap:number)=>INDUSTRY_FEEDS.filter(f=>f.kind===kind&&(!state[f.id]?.attemptedAt||+now-Date.parse(state[f.id].attemptedAt)>=(["HTTP_403","HTTP_429"].includes(state[f.id]?.status)?24:6)*HOUR)).sort((a,b)=>String(state[a.id]?.attemptedAt??"").localeCompare(String(state[b.id]?.attemptedAt??""))).slice(0,cap);
 // Search shares one host; after a 429, pause all Google requests for six
 // hours and the rate-limited individual query for at least 24 hours.
 const flipPause=INDUSTRY_FEEDS.some(f=>f.apFlipboard&&["HTTP_403","HTTP_429"].includes(state[f.id]?.status)&&+now-Date.parse(state[f.id].attemptedAt)<24*HOUR);
 // One AP Flipboard request per ordinary run, never burst the new shared host.
 const directDue=due("DIRECT",INDUSTRY_FEEDS.length).filter((f,i,a)=>!f.apFlipboard||!flipPause&&a.findIndex(x=>x.apFlipboard)===i).slice(0,3);
 const searchPause=INDUSTRY_FEEDS.some(f=>f.kind==="SEARCH"&&state[f.id]?.status==="HTTP_429"&&+now-Date.parse(state[f.id].attemptedAt)<6*HOUR);
 const searchDue=searchPause?[]:due("SEARCH",4);
 const statuses:Record<string,string>={};
 const fetchOne=async(f:Feed)=>{
  try{const raw=await boundedText(new URL(f.url),transport,{Accept:"application/rss+xml, application/atom+xml, application/xml, text/xml","User-Agent":"Pareto research (+https://github.com/clydigital/pareto)"},750000,undefined,8000);
   return {f,rows:parseIndustryFeed(raw,f,now),status:"UPDATED"};
  }catch(e){return {f,rows:null,status:officialFailure(e)};}
 };
 // Max seven requests, two Google queries at a time; do not launch a
 // second batch when the first is rate-limited or access-denied.
 const searchResults=async()=>{
  const first=await Promise.all(searchDue.slice(0,2).map(fetchOne));
  if(first.some(r=>["HTTP_403","HTTP_429"].includes(r.status)))return first;
  if(searchDue.length<=2)return first;
  return [...first,...await Promise.all(searchDue.slice(2).map(fetchOne))];
 };
 const [d,s]=await Promise.all([Promise.all(directDue.map(fetchOne)),searchResults()]);
 const results=[...d,...s];
 let rows=retained(old.rows,now);
 for(const {f,rows:incoming,status} of results){
  statuses[f.id]=incoming?(incoming.length?"UPDATED":"NO_RECENT_ITEMS"):status;
  state[f.id]={attemptedAt:now.toISOString(),successAt:incoming?now.toISOString():state[f.id]?.successAt??null,status:statuses[f.id]};
  if(incoming){const known=new Set(incoming.map(r=>r.id));rows=[...incoming,...rows.filter(r=>!known.has(r.id))];}
 }
 const next={...cache,industryRss:{version:1,sources:state,rows:dedup(rows)}};
 return Buffer.byteLength(JSON.stringify(next))<=6800000?{cache:next,statuses,status:results.length?"CHECKED":searchPause?"HOST_COOLDOWN":"COOLDOWN"}:{cache,statuses:{},status:"CACHE_CAPACITY"};
}
export function readIndustryRss(cache:any,now:Date){
 const p=cache?.industryRss?.version===1?cache.industryRss:null;
 const sources=INDUSTRY_FEEDS.map(f=>{const v=p?.sources?.[f.id],at=stamp(v?.successAt,now),attemptedAt=stamp(v?.attemptedAt,now);return {id:f.id,publisher:f.publisher,theme:f.theme,kind:f.kind,region:f.region??null,attemptedAt,successAt:at,status:at&&+now-Date.parse(at)>48*HOUR?"STALE":typeof v?.status==="string"?v.status.slice(0,40):"NOT_RUN"};});
 return {version:1,scope:"PRIVATE_DISCOVERY_ONLY",sources,rows:dedup(retained(p?.rows,now))};
}
