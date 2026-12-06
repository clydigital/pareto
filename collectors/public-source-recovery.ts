import {boundedText} from "./official-sources.ts";
import {createHash} from "node:crypto";
// Private research observations only; no public raw-feed projection.
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
const num=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v.trim()?Number(v):NaN;
const day=(v:unknown,now:Date):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v&&Date.parse(v)<=+now;
const finite=(v:unknown,lo:number,hi:number)=>{const n=num(v);if(!Number.isFinite(n)||n<lo||n>hi)throw Error("Invalid observation");return n;};
const unique=<T extends {date:string}>(rows:T[])=>{if(!rows.length||new Set(rows.map(r=>r.date)).size!==rows.length)throw Error("Empty or duplicate dates");return rows.sort((a,b)=>a.date.localeCompare(b.date));};
const NYFED="https://markets.newyorkfed.org/api/rates/";
const TGA="https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance";
const closing="Treasury General Account (TGA) Closing Balance";
export function parseFunding(raw:unknown,rate:"SOFR"|"EFFR",now:Date){
 const p=obj(raw);if(!Array.isArray(p.refRates)||p.refRates.length>30)throw Error("Invalid reference-rate envelope");
 return unique(p.refRates.map((x:unknown)=>{const r=obj(x);if(r.type!==rate||!day(r.effectiveDate,now))throw Error("Reference rate identity");
 return {date:r.effectiveDate,rate,percent:finite(r.percentRate,-5,30),volumeUsdBillions:finite(r.volumeInBillions,0,100000),revision:typeof r.revisionIndicator==="string"?r.revisionIndicator.slice(0,16):null};}));
}
export function parseDailyTga(raw:unknown,now:Date){
 const p=obj(raw);if(!Array.isArray(p.data)||p.data.length>40)throw Error("Invalid Treasury envelope");
 // The published closing-balance account row stores today's amount in
 // open_today_bal in observed responses. Never use a different account row.
 return unique(p.data.map((x:unknown)=>{const r=obj(x);
 if(r.account_type!==closing||r.table_nbr!=="I"||String(r.src_line_nbr)!=="4"||!day(r.record_date,now))throw Error("TGA account identity");
 const v=finite(r.open_today_bal,0,1e8);
 if(r.close_today_bal!=null&&r.close_today_bal!=="null"&&finite(r.close_today_bal,0,1e8)!==v)throw Error("Conflicting closing balance");
 return {date:r.record_date,usdBillions:v/1000,basis:"DAILY_TGA_CLOSE_NOT_WEEKLY_AVERAGE"};}));
}
const contracts={TFF:{"13874A":"E-mini S&P 500","209742":"E-mini Nasdaq 100","097741":"Japanese yen","099741":"Euro FX"},DISAGG:{"088691":"Gold","067651":"WTI"}} as const;
type CotKind=keyof typeof contracts;
export function parseExpandedCot(raw:unknown,kind:CotKind,now:Date){
 if(!Array.isArray(raw)||raw.length>320)throw Error("Invalid COT envelope");
 const seen=new Set<string>(),rows:any[]=[];
 for(const x of raw){const r=obj(x),code=String(r.cftc_contract_market_code??""),date=String(r.report_date_as_yyyy_mm_dd??"").slice(0,10),market=(contracts[kind] as Record<string,string>)[code];
 if(!market||!day(date,now))throw Error("COT identity");const key=code+"|"+date;if(seen.has(key))throw Error("Duplicate COT date");seen.add(key);
 const oi=finite(r.open_interest_all,1,1e9);
 const long=finite(kind==="TFF"?r.lev_money_positions_long:r.m_money_positions_long_all,0,oi);
 const short=finite(kind==="TFF"?r.lev_money_positions_short:r.m_money_positions_short_all,0,oi);
 if(![oi,long,short].every(Number.isSafeInteger))throw Error("Non-integer contracts");
 rows.push({date,code,market,category:kind==="TFF"?"LEVERAGED_MONEY":"MANAGED_MONEY",basis:"FUTURES_ONLY",openInterest:oi,long,short,net:long-short,netPctOI:100*(long-short)/oi});
 }
 if(!rows.length)throw Error("No COT observations");
 // Keep bounded summaries, report missing contracts rather than declaring quiet.
 return {expected:Object.keys(contracts[kind]),covered:[...new Set(rows.map(r=>r.code))],series:Object.keys(contracts[kind]).flatMap(code=>{
 const h=rows.filter(r=>r.code===code).sort((a,b)=>a.date.localeCompare(b.date)).slice(-52),last=h.at(-1),prior=h.at(-2);
 if(!last)return [];return [{...last,samples:h.length,weeklyNetChange:prior&&Date.parse(last.date)-Date.parse(prior.date)===604800000?last.net-prior.net:null,percentile:h.length>=26?100*h.filter(r=>r.netPctOI<=last.netPctOI).length/h.length:null}];})};
}
const feeds={fed:{url:"https://www.federalreserve.gov/feeds/press_monetary.xml",host:"www.federalreserve.gov"},ecb:{url:"https://www.ecb.europa.eu/rss/press.html",host:"www.ecb.europa.eu"}} as const;
type Bank=keyof typeof feeds;
const decode=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").trim();
export function parseBankFeed(xml:string,bank:Bank,now:Date){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<rss\b/i.test(xml))throw Error("Unsupported RSS envelope");
 const entries=new Map<string,{url:string;title:string;publishedAt:string;bank:Bank}>();
 const get=(s:string,k:string)=>decode(s.match(new RegExp("<"+k+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+k+">","i"))?.[1]??"");
 for(const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
 const title=get(m[1],"title").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim(),link=get(m[1],"link"),published=get(m[1],"pubDate");
 const t=Date.parse(published);if(!title||!Number.isFinite(t)||!/(?:GMT|UTC|[+-]\d{4}|Z)$/i.test(published)||t>+now)continue;
 let url:URL;try{url=new URL(link);}catch{continue;}
 if(url.protocol!=="https:"||url.hostname!==feeds[bank].host||url.username||url.password||url.port)continue;
 url.hash="";const key=url.toString();if(!entries.has(key))entries.set(key,{url:key,title:title.slice(0,200),publishedAt:new Date(t).toISOString(),bank});
 }
 if(!entries.size)throw Error("No supported RSS metadata");return [...entries.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,20);
}
// Compare only explicitly supplied, lawfully retained, normalized document
// paragraphs. Hash/changed indexes are leads, never model-inferred policy views.
export function documentDelta(previous:string[],current:string[]){
 if(!previous.length||!current.length||previous.length>500||current.length>500||[...previous,...current].some(p=>typeof p!=="string"||p.length>10000))throw Error("Invalid document paragraphs");
 const clean=(v:string)=>v.normalize("NFKC").replace(/\s+/g," ").trim();
 const digest=(v:string)=>createHash("sha256").update(v).digest("hex");
 const p=previous.map(clean).filter(Boolean),c=current.map(clean).filter(Boolean);
 const a=new Set(p.map(digest)),b=new Set(c.map(digest));
 return {previousHash:digest(JSON.stringify(p)),currentHash:digest(JSON.stringify(c)),removed:p.flatMap((x,i)=>b.has(digest(x))?[]:[i]),added:c.flatMap((x,i)=>a.has(digest(x))?[]:[i]),basis:"EXACT_PARAGRAPH_CHANGE_ONLY"};
}
export const recoveryJobs=["nyfed-sofr","nyfed-effr","treasury-daily-tga","cftc-tff","cftc-disagg","fed-policy-rss","ecb-policy-rss"] as const;
type Job=typeof recoveryJobs[number];
export async function fetchRecovery(job:Job,transport:typeof fetch,now:Date){
 const json=async(u:URL)=>JSON.parse(await boundedText(u,transport,{accept:"application/json"},1_000_000));
 if(job==="nyfed-sofr"||job==="nyfed-effr"){
 const rate=job==="nyfed-sofr"?"SOFR":"EFFR",u=new URL(NYFED+(rate==="SOFR"?"secured/sofr":"unsecured/effr")+"/last/20.json");
 return {source:"Federal Reserve Bank of New York",sourceUrl:u.href,rows:parseFunding(await json(u),rate,now)};
 }
 if(job==="treasury-daily-tga"){
 const u=new URL(TGA);u.searchParams.set("filter","account_type:eq:"+closing);u.searchParams.set("sort","-record_date");u.searchParams.set("page[size]","20");
 return {source:"US Treasury Fiscal Data",sourceUrl:u.href,rows:parseDailyTga(await json(u),now)};
 }
 if(job==="cftc-tff"||job==="cftc-disagg"){
 const kind=job==="cftc-tff"?"TFF":"DISAGG",u=new URL("https://publicreporting.cftc.gov/resource/"+(kind==="TFF"?"gpe5-46if":"72hh-3qpy")+".json");
 u.searchParams.set("$where","cftc_contract_market_code in ("+Object.keys(contracts[kind]).map(c=>"'"+c+"'").join(",")+") AND report_date_as_yyyy_mm_dd >= '"+new Date(+now-364*86400000).toISOString().slice(0,10)+"T00:00:00'");
 u.searchParams.set("$order","report_date_as_yyyy_mm_dd DESC,cftc_contract_market_code");u.searchParams.set("$limit","300");
 return {source:"CFTC",sourceUrl:u.href,...parseExpandedCot(await json(u),kind,now)};
 }
 const bank=job==="fed-policy-rss"?"fed":"ecb",u=new URL(feeds[bank].url);
 return {source:bank==="fed"?"Federal Reserve":"ECB",sourceUrl:u.href,items:parseBankFeed(await boundedText(u,transport,{accept:"application/rss+xml, application/xml, text/xml, text/html"},1_000_000),bank,now)};
}
// An old publication remains old after a successful check. RSS item age is
// informational only (not a scheduled release freshness SLA).
export function recoveryHealth(value:unknown,job:Job,now:Date){
 const v=obj(value),xs=Array.isArray(v.rows)?v.rows:Array.isArray(v.series)?v.series:Array.isArray(v.items)?v.items:[];
 const dates=xs.map((r:any)=>r.date??r.publishedAt).filter((d:any)=>typeof d==="string"&&Number.isFinite(Date.parse(d))&&Date.parse(d)<=+now).sort();
 const sourceAt=dates.at(-1)??null,oldestSourceAt=dates[0]??null;
 const limit=job.startsWith("cftc")?10:5;
 const incomplete=Array.isArray(v.expected)&&Array.isArray(v.covered)&&v.expected.some((c:string)=>!v.covered.includes(c));
 return {sourceAt,oldestSourceAt,status:!sourceAt?"UNAVAILABLE":job.endsWith("rss")?"METADATA_ONLY":incomplete?"PARTIAL":+now-Date.parse(job.startsWith("cftc")?oldestSourceAt!:sourceAt)>limit*86400000?"LAGGED":"RECENT_OBSERVATION"};
}
