import {boundedText,cacheEntry,type Observation} from "../collectors/official-sources.ts";
import {petroleumSpecs} from "../collectors/eia-weekly.ts";
import {unpackObservationValue,packObservationEntry} from "../collectors/official-observation-packing.ts";
const JP="https://www.stat.go.jp/data/cpi/sokuhou/tsuki/index-z.html",DE="https://www.bundesbank.de/en/statistics/money-and-capital-markets/interest-rates-and-yields/daily-yields-of-current-federal-securities-772220",EIA="https://www.eia.gov/petroleum/supply/weekly/";
const day=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
export function parseJapanCpi(html:string,now:Date):Observation[]{
 const s=html.normalize("NFKC").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ");
 const headings=[...s.matchAll(/消費者物価指数\s*全国\s*(\d{4})年\s*\([^)]*\)\s*(\d{1,2})月分\s*\(\s*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日公表\s*\)/g)];
 if(headings.length!==1)throw Error("Japan national CPI reference/release identity missing");
 const h=headings[0],ref=h[1]+"-"+h[2].padStart(2,"0")+"-01",release=h[3]+"-"+h[4].padStart(2,"0")+"-"+h[5].padStart(2,"0");
 if(!day(ref)||!day(release)||Date.parse(release)>+now||ref>=release||Date.parse(release)-Date.parse(ref)>90*86400000)throw Error("Japan CPI dates");
 const tail=s.slice(h.index!+h[0].length);
 const m=tail.match(/\(1\)\s*総合指数は\s*\d{4}年を100として\s*\d+(?:\.\d+)?\s*前年同月比は\s*(\d+(?:\.\d+)?)\s*%の(上昇|下落)/);
 if(!m)throw Error("Japan headline CPI YoY identity missing");
 const v=Number(m[1])*(m[2]==="下落"?-1:1);if(Math.abs(v)>30)throw Error("Japan CPI range");
 return [{id:"JP_CPI_YOY",date:ref,value:v,unit:"percent",source:"Statistics Bureau of Japan national all-items CPI YoY",url:JP,publishedAt:now.toISOString(),timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"}];
}
export async function fetchJapanCpi(transport:typeof fetch,now:Date){return parseJapanCpi(await boundedText(new URL(JP),transport,{accept:"text/html"},600000),now);}
// Owner-staged source-document observations. No generic series or arbitrary source
// URLs, no ICE/ISM rights bypass. Dates and units checked; original-document review
// remains the operator's responsibility. Existing automatic observations win.
const configs={
 "jp-cpi":{url:JP,source:"Statistics Bureau of Japan national CPI; manual source-document check",ids:[["JP_CPI_YOY","percent"]],maxAge:100},
 "de2y":{url:DE,source:"Deutsche Bundesbank two-year Federal Treasury notes; manual source-document check",ids:[["DE02Y","percent"]],maxAge:14},
 "eia-weekly":{url:EIA,source:"EIA weekly petroleum balance sheet; manual source-document check",ids:petroleumSpecs.map(s=>[s[0],s[2]]),maxAge:21}
} as const;
export function importOfficialMacroSeed(cache:unknown,raw:unknown,now:Date){
 const c=obj(cache),s=obj(raw),at=Date.parse(s.retrievedAt);
 if(c.version!==1||s.kind!=="OFFICIAL_MACRO_CONNECTOR"||typeof s.id!=="string"||!/^connector-official-[A-Za-z0-9-]{1,60}$/.test(s.id)||!Number.isFinite(at)||at>+now||+now-at>86400000||!Array.isArray(s.groups)||s.groups.length<1||s.groups.length>3)throw Error("Invalid macro recovery envelope");
 const entries={...obj(c.entries)},results:{id:string;status:string}[]=[],seen=new Set<string>();
 for(const group of s.groups){
  const key=group?.key as keyof typeof configs,conf=configs[key];if(!Object.hasOwn(configs,key)||seen.has(key)||group.sourceUrl!==conf.url||!Array.isArray(group.rows)||!group.rows.length||group.rows.length>80)throw Error("Invalid macro recovery group");seen.add(key);
  const dates=new Set<string>(),rows:Observation[]=[];
  for(const r of group.rows){
   const spec=conf.ids.find(x=>x[0]===r?.id),d=r?.date,v=r?.value,identity=r?.id+"|"+d;
   if(!spec||r.unit!==spec[1]||!day(d)||Date.parse(d)>at||at-Date.parse(d)>conf.maxAge*86400000||dates.has(identity)||typeof v!=="number"||!Number.isFinite(v)||(r.unit==="percent"?v< -5||v>30:Math.abs(v)>1000000||(r.id!=="EIA_CRUDE_STOCK_CHANGE"&&v<0))||(key==="jp-cpi"&&!d.endsWith("-01"))||(key==="eia-weekly"&&new Date(d+"T00:00:00Z").getUTCDay()!==5))throw Error("Invalid macro recovery observation");
   dates.add(identity);rows.push({id:r.id,unit:r.unit,date:d,value:v,source:conf.source,url:conf.url,publishedAt:new Date(at).toISOString(),timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});
  }
  const latest=rows.map(r=>r.date).sort().at(-1)!;
  if(conf.ids.some(x=>!rows.some(r=>r.id===x[0]&&r.date===latest)))throw Error("Incomplete latest macro group");
  const prior=entries[key],old=unpackObservationValue(prior?.value);
  if(prior&&!Array.isArray(old))throw Error("Existing macro entry unreadable");
  if(Array.isArray(old)&&old.some(r=>r.date>latest)){results.push({id:key,status:"RETAINED_NEWER"});continue;}
  const by=new Map<string,Observation>();for(const r of (Array.isArray(old)?old:[]))by.set(r.id+"|"+r.date,r);
  for(const r of rows){const k=r.id+"|"+r.date,p=by.get(k);if(p&&p.value!==r.value)throw Error("Conflicting existing macro observation");if(!p)by.set(k,r);}
  if(by.size===(Array.isArray(old)?old.length:0)){results.push({id:key,status:"RETAINED_EXISTING"});continue;}
  const value=[...by.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  entries[key]=packObservationEntry(cacheEntry(value,new Date(at),prior));results.push({id:key,status:"MANUAL_SOURCE_RECOVERY"});
 }
 const payload={...c,entries,connectorSeedId:s.id,macroRecoveryReceipt:{asOf:new Date(at).toISOString(),status:"MANUAL_SOURCE_RECOVERY",results}};
 if(Buffer.byteLength(JSON.stringify(payload))>2600000)throw Error("Macro recovery exceeds cache bound");
 return {payload,results};
}
