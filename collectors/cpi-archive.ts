import {boundedText} from "./official-sources.ts";
import {cpiEventRef,cpiArchiveUrl,cpiReleaseDay,readCpiRelease,readCpiReleases} from "../web/cpi-release.js";
const months="January February March April May June July August September October November December".split(" ");
function plain(s:string){return s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi,"").replace(/<[^>]*>/g," ").replace(/&(?:nbsp|thinsp|ensp);|&#(?:160|8239);/gi," ").replace(/&(?:ndash|mdash|minus);|&#(?:8211|8212|8722);/gi,"-").replace(/[\u2010-\u2015\u2212]/g,"-").replace(/\s+/g," ").trim();}
function number(s:string,nullable=false){if(nullable&&s==="-")return null;if(!/^-?\d{1,3}\.\d$/.test(s))throw Error("Invalid published CPI percentage");return Number(s);}
export function parseCpiArchive(raw:string,e:any,now:Date){
 const ref=cpiEventRef(e),at=Date.parse(e?.scheduledAt);
 if(!ref||!Number.isFinite(at)||at>+now||raw.length>2000000||/<!ENTITY/i.test(raw))throw Error("Invalid CPI release");
 const releaseDate=cpiReleaseDay(at),month=months[Number(ref.slice(5,7))-1],releaseMonth=months[Number(releaseDate.slice(5,7))-1],year=ref.slice(0,4);
 const text=plain(raw);
 if(!new RegExp("CONSUMER PRICE INDEX\\s*-\\s*"+month+" "+year,"i").test(text)||!new RegExp("8:30 a\\.m\\.\\s*\\(ET\\)[^.!?]{0,40}"+releaseMonth+" 0?"+Number(releaseDate.slice(8,10))+", "+releaseDate.slice(0,4),"i").test(text))throw Error("Release header mismatch");
 const time=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(at));
 if(time!=="08:30")throw Error("Unexpected release schedule");
 const tables=[...raw.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].map(m=>m[0]).filter(t=>{
  const caption=plain(t.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i)?.[1]??"");
  return new RegExp("^Table 1\\.\\s*Consumer Price Index.*by expenditure category,\\s*"+month+" "+year,"i").test(caption);
 });
 if(tables.length!==1)throw Error("Exact CPI Table 1 unavailable");
 const table=tables[0],header=plain(table.slice(0,table.search(/<tbody\b/i)>=0?table.search(/<tbody\b/i):table.length));
 if(!/Unadjusted indexes/i.test(header)||!/Unadjusted percent change/i.test(header)||!/Seasonally adjusted percent change/i.test(header))throw Error("CPI column basis mismatch");
 const rows=[...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>[...m[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>plain(c[1])));
 const extract=(name:string)=>{
  const matched=rows.filter(r=>r[0]===name);
  if(matched.length!==1||matched[0].length!==10)throw Error("CPI row layout mismatch");
  const r=matched[0];if(!r.slice(1,5).every(v=>v==="-"||/^\d+(?:\.\d+)?$/.test(v)))throw Error("CPI index layout mismatch");
  return {mom:number(r[9]),yoy:number(r[5],true)};
 };
 const headline=extract("All items"),core=extract("All items less food and energy");
 const p=readCpiRelease({version:1,ref,releaseDate,scheduledAt:new Date(at).toISOString(),observedAt:now.toISOString(),url:cpiArchiveUrl(releaseDate),basis:"DATED_BLS_RELEASE_ARCHIVE",headlineMoM:headline.mom,coreMoM:core.mom,headlineYoY:headline.yoy,coreYoY:core.yoy},+now);
 if(!p)throw Error("CPI archive validation failed");return p;
}
export function nextCpiRelease(events:any[],prior:unknown,now:Date){
 const existing=readCpiReleases(prior,+now);
 return events.filter(e=>{const ref=cpiEventRef(e),at=Date.parse(e?.scheduledAt);return ref&&Number.isFinite(at)&&at<=+now&&+now-at<=14*86400000&&!existing.some(p=>p.ref===ref);}).sort((a,b)=>Date.parse(b.scheduledAt)-Date.parse(a.scheduledAt))[0]??null;
}
export async function fetchCpiArchive(e:any,prior:unknown,transport:typeof fetch,clock=()=>new Date()){
 const at=Date.parse(e?.scheduledAt);
 if(!cpiEventRef(e)||!Number.isFinite(at)||at>+clock())throw Error("CPI archive not due");
 const url=cpiArchiveUrl(cpiReleaseDay(at));
 const raw=await boundedText(new URL(url),transport,{accept:"text/html"},2000000,undefined,10000);
 const now=clock(),p=parseCpiArchive(raw,e,now);
 return [...readCpiReleases(prior,+now).filter(r=>r.ref!==p.ref),p].sort((a,b)=>a.ref.localeCompare(b.ref)).slice(-12);
}
