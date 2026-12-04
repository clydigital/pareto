import {boundedText,TREASURY_URL,type Observation} from "./official-sources.ts";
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
export function parseTreasuryReal(xml:string,now:Date){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Unsupported XML");
 const rows=[];for(const m of xml.matchAll(/<m:properties(?:\s[^>]*)?>([\s\S]*?)<\/m:properties>/g)){
 const date=m[1].match(/<d:NEW_DATE(?:\s[^>]*)?>([^<]+)<\/d:NEW_DATE>/)?.[1]?.slice(0,10),raw=m[1].match(/<d:TC_10YEAR(?:\s[^>]*)?>([^<]+)<\/d:TC_10YEAR>/)?.[1];
 if(date&&raw?.trim())rows.push(observation("US10Y_REAL",date,Number(raw),"US Treasury real yield curve",TREASURY_URL,now));
 }return finish(rows);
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
export async function fetchInternational(kind:"DE"|"JP",transport:typeof fetch,now:Date){
 const u=new URL(kind==="DE"?DE_URL:BIS_URL);u.searchParams.set("startPeriod",new Date(+now-150*86400000).toISOString().slice(0,10));u.searchParams.set("endPeriod",now.toISOString().slice(0,10));return parseSdmx(await boundedText(u,transport,{accept:"application/vnd.sdmx.genericdata+xml;version=2.1"},2000000),kind,now);
}
