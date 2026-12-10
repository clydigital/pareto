import {boundedText,OfficialSourceError,TREASURY_URL,type Observation} from "./official-sources.ts";
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
function observation(id:string,date:string,value:number,source:string,url:string,now:Date):Observation|null{
 if(!day(date)||Date.parse(date)>+now||!Number.isFinite(value)||value< -5||value>30)return null;
 return {id,date,value,source,url,unit:"percent",publishedAt:now.toISOString(),timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"};
}
function finish(rows:(Observation|null)[]){
 const valid=rows.filter((r):r is Observation=>r!==null).sort((a,b)=>a.date.localeCompare(b.date));
 if(!valid.length||new Set(valid.map(r=>r.date)).size!==valid.length)throw Error("Invalid or empty observations");
 return valid.slice(-100);
}
export const REAL_TENORS=[5,7,10,20,30] as const;
export function parseTreasuryReal(xml:string,now:Date){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Unsupported XML");
 const rows:Observation[]=[],seen=new Set<string>();
 for(const m of xml.matchAll(/<m:properties(?:\s[^>]*)?>([\s\S]*?)<\/m:properties>/g)){
 const date=m[1].match(/<d:NEW_DATE(?:\s[^>]*)?>([^<]+)<\/d:NEW_DATE>/)?.[1]?.slice(0,10);
 if(!date||!day(date)||Date.parse(date)>+now||seen.has(date))throw Error("Invalid Treasury real date");seen.add(date);
 for(const tenor of REAL_TENORS){const raw=m[1].match(new RegExp("<d:TC_"+tenor+"YEAR(?:\\s[^>]*)?>([^<]+)</d:TC_"+tenor+"YEAR>"))?.[1];
 if(!raw?.trim())continue;const r=observation("US"+String(tenor).padStart(2,"0")+"Y_REAL",date,Number(raw),"US Treasury real yield curve",TREASURY_URL,now);if(r)rows.push(r);}
 }
 if(!rows.length)throw Error("No Treasury real observations");
 return REAL_TENORS.flatMap(tenor=>rows.filter(r=>r.id==="US"+String(tenor).padStart(2,"0")+"Y_REAL").sort((a,b)=>a.date.localeCompare(b.date)).slice(-40));
}
export async function fetchTreasuryReal(transport:typeof fetch,now:Date){
 const u=new URL("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml");u.searchParams.set("data","daily_treasury_real_yield_curve");u.searchParams.set("field_tdr_date_value",String(now.getUTCFullYear()));
 return parseTreasuryReal(await boundedText(u,transport,{accept:"application/xml"},4000000),now);
}
export const JGB_URL="https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/jgbcme.csv";
export function parseJgb(csv:string,now:Date){
 const lines=csv.replace(/^\uFEFF/,"").split(/\r?\n/),header=lines.findIndex(l=>/^"?Date"?,/.test(l.trim()));if(header<0)throw Error("JGB header missing");
 const cols=lines[header].split(",").map(x=>x.trim().replace(/^"|"$/g,"")),ix=cols.indexOf("2Y");if(ix<1)throw Error("JGB 2Y missing");
 return finish(lines.slice(header+1).flatMap(l=>{const a=l.split(",").map(x=>x.trim().replace(/^"|"$/g,"")),m=a[0]?.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);if(!m||!a[ix]||a[ix]==="-")return [];return [observation("JP02Y",m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0"),Number(a[ix]),"Japan Ministry of Finance JGB curve",JGB_URL,now)];}));
}
const DE_KEY="D.REN.EUR.A610.000000WT0202.A";
export const DE_URL="https://api.statistiken.bundesbank.de/rest/data/BBSSY/"+DE_KEY;
export const BIS_URL="https://stats.bis.org/api/v1/data/BIS,WS_CBPOL,1.0/D.JP/all";
export function parseSdmx(xml:string,kind:"DE"|"JP",now:Date){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Unsupported XML");
 const series=[...xml.matchAll(/<(?:[\w.-]+:)?Series\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Series>/g)];
 if(series.length!==1)throw Error("Expected one SDMX series");
 const body=series[0][1],key=body.match(/<(?:[\w.-]+:)?SeriesKey\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?SeriesKey>/)?.[1]??"";
 const dims=new Map<string,string>();for(const x of key.matchAll(/<(?:[\w.-]+:)?Value\b([^>]+)\/?\s*>/g)){const id=x[1].match(/\bid="([^"]+)"/)?.[1],v=x[1].match(/\bvalue="([^"]+)"/)?.[1];if(id&&v)dims.set(id,v);}
 if(kind==="JP"?(dims.get("FREQ")!=="D"||dims.get("REF_AREA")!=="JP"):(![...dims.values()].includes("000000WT0202")||dims.get("FREQ")!=="D"||![...dims.values()].includes("EUR")))throw Error("SDMX identity mismatch");
 const rows=[];for(const x of body.matchAll(/<(?:[\w.-]+:)?Obs\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Obs>/g)){
 const d=x[1].match(/<(?:[\w.-]+:)?ObsDimension\b[^>]*\bvalue="([^"]+)"/)?.[1],v=x[1].match(/<(?:[\w.-]+:)?ObsValue\b[^>]*\bvalue="([^"]+)"/)?.[1];if(d&&v?.trim())rows.push(observation(kind==="JP"?"BOJ_POLICY":"DE02Y",d,Number(v),kind==="JP"?"BIS central bank policy rates":"Deutsche Bundesbank two-year Federal Treasury notes",kind==="JP"?"https://data.bis.org/topics/CBPOL/BIS%2CWS_CBPOL%2C1.0/D.JP":"https://www.bundesbank.de/en/statistics/money-and-capital-markets/interest-rates-and-yields/daily-yields-of-current-federal-securities-772220",now));
 }return finish(rows);
}
// Bundesbank's official download link specifies format=sdmx&lang=en.
// Accept generic or structure-specific SDMX only with the exact six key
// components; reject unrelated tenors, unexpected namespaces and duplicate days.
export function parseBundesbankSdmx(xml:string,now:Date){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Unsupported XML");
 const series=[...xml.matchAll(/<(?:[\w.-]+:)?Series\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?Series>/g)];
 if(series.length!==1)throw Error("Expected one Bundesbank series");
 const [,attrs,body]=series[0],attr=(s:string,k:string)=>s.match(new RegExp("\\b"+k+"\\s*=\\s*\"([^\"]+)\""))?.[1];
 const key=body.match(/<(?:[\w.-]+:)?SeriesKey\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?SeriesKey>/)?.[1];
 const dims=new Map<string,string>();
 if(key){for(const x of key.matchAll(/<(?:[\w.-]+:)?Value\b([^>]+)\/?\s*>/g)){const id=attr(x[1],"id"),v=attr(x[1],"value");if(id&&v){if(dims.has(id))throw Error("Duplicate SDMX dimension");dims.set(id,v);}}}
 else{for(const x of attrs.matchAll(/\b([A-Z][A-Z0-9_]*)="([^"]+)"/g)){if(dims.has(x[1]))throw Error("Duplicate SDMX dimension");dims.set(x[1],x[2]);}}
 if(dims.get("FREQ")!=="D"||DE_KEY.split(".").some(v=>![...dims.values()].includes(v)))throw Error("Bundesbank series key mismatch");
 const source="Deutsche Bundesbank two-year Federal Treasury notes",url="https://www.bundesbank.de/en/statistics/overview-of-the-statistical-series/-/3-yields-of-current-federal-securities-914558";
 const rows:(Observation|null)[]=[];
 if(key){for(const x of body.matchAll(/<(?:[\w.-]+:)?Obs\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Obs>/g)){const d=x[1].match(/<(?:[\w.-]+:)?ObsDimension\b[^>]*\bvalue="([^"]+)"/)?.[1],v=x[1].match(/<(?:[\w.-]+:)?ObsValue\b[^>]*\bvalue="([^"]+)"/)?.[1];if(d&&v?.trim())rows.push(observation("DE02Y",d,Number(v),source,url,now));}}
 else{for(const x of body.matchAll(/<(?:[\w.-]+:)?Obs\b([^>]*)\/>/g)){const d=attr(x[1],"TIME_PERIOD"),v=attr(x[1],"OBS_VALUE");if(d&&v?.trim())rows.push(observation("DE02Y",d,Number(v),source,url,now));}}
 return finish(rows);
}
// SDMX-CSV, not the legacy localized spreadsheet export. Exact series
// identity is mandatory; an unsupported layout remains unavailable.
export function parseBundesbankCsv(csv:string,now:Date){
 const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
 if(lines.length<2||lines.length>400)throw Error("Invalid Bundesbank CSV length");
 const cells=(l:string)=>{const a=l.match(/(?:^|,)(?:"(?:[^"]|"")*"|[^,]*)/g);if(!a||a.join("")!==l)throw Error("Invalid SDMX CSV");return a.map((s,i)=>(i?s.slice(1):s).replace(/^"|"$/g,"").replace(/""/g,'"').trim());};
 const header=cells(lines[0]),ix=(k:string)=>header.indexOf(k),dateCol=ix("TIME_PERIOD"),valueCol=ix("OBS_VALUE"),flow=ix("DATAFLOW")>=0?ix("DATAFLOW"):ix("STRUCTURE_ID"),keyCol=ix("KEY");
 if(new Set(header).size!==header.length||dateCol<0||valueCol<0||flow<0)throw Error("SDMX CSV schema mismatch");
 const rows:(Observation|null)[]=[];
 for(const l of lines.slice(1)){if(!l.trim())continue;const c=cells(l);
 if(c.length!==header.length||!/(^|[:,])BBSSY(?:\(|$)/.test(c[flow]))throw Error("SDMX flow mismatch");
 const freq=ix("FREQ");
 // Accept exact full key or ordered SDMX dimension columns, never a tenor substring.
 const exact=keyCol>=0?c[keyCol]===DE_KEY:freq>=0&&c.slice(freq,freq+6).join(".")===DE_KEY;
 if(!exact)throw Error("SDMX CSV series mismatch");
 if(!c[valueCol]||c[valueCol]===".")continue;
 if(!/^[-+]?\d+(?:\.\d+)?$/.test(c[valueCol]))throw Error("Invalid SDMX CSV value");
 const r=observation("DE02Y",c[dateCol],Number(c[valueCol]),"Deutsche Bundesbank two-year Federal Treasury notes · SDMX-CSV","https://www.bundesbank.de/en/statistics/overview-of-the-statistical-series/-/3-yields-of-current-federal-securities-914558",now);
 if(!r)throw Error("Invalid SDMX CSV observation");rows.push(r);
 }return finish(rows);
}
export async function fetchInternational(kind:"DE"|"JP",transport:typeof fetch,now:Date){
 const u=new URL(kind==="DE"?DE_URL:BIS_URL);u.searchParams.set("startPeriod",new Date(+now-150*86400000).toISOString().slice(0,10));u.searchParams.set("endPeriod",now.toISOString().slice(0,10));
 if(kind==="DE"){u.searchParams.set("format","sdmx");u.searchParams.set("lang","en");try{return parseBundesbankSdmx(await boundedText(u,transport,{accept:"application/xml"},2000000),now);}catch(e){if(e instanceof OfficialSourceError&&[401,403,429].includes(e.httpStatus??0))throw e;u.searchParams.set("format","sdmx_csv");return parseBundesbankCsv(await boundedText(u,transport,{accept:"text/csv"},2000000),now);}}
 return parseSdmx(await boundedText(u,transport,{accept:"application/vnd.sdmx.genericdata+xml;version=2.1"},2000000),kind,now);
}
