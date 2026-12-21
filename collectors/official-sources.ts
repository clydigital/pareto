import {createHash} from "node:crypto";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const day=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const finite=(x:unknown)=>typeof x==="number"?x:typeof x==="string"&&x.trim()?Number(x):NaN;
const hash=(x:unknown)=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
export const FRED_SERIES=[
 ["DFII10","US10Y_REAL","percent","lin",1,6],["T10YIE","US10Y_BREAKEVEN","percent","lin",1,6],
 ["DFII5","US05Y_REAL","percent","lin",1,6],["DFII7","US07Y_REAL","percent","lin",1,6],["DFII20","US20Y_REAL","percent","lin",1,6],["DFII30","US30Y_REAL","percent","lin",1,6],["T5YIE","US05Y_BREAKEVEN","percent","lin",1,6],["T5YIFR","US5Y5Y_INFLATION","percent","lin",1,6],["DGS5","US05Y_NOMINAL","percent","lin",1,6],["GS2","US02Y_NOMINAL_MONTHLY","percent","lin",1,24],["EXPINF2YR","US02Y_EXPECTED_INFLATION","percent","lin",1,24],
 ["BAMLH0A0HYM2","US_HY_OAS","percent","lin",1,12],["BAMLH0A3HYC","US_CCC_OAS","percent","lin",1,12],
 ["WALCL","FED_ASSETS","usd_billions","lin",.001,24],["WTREGEN","US_TGA","usd_billions","lin",.001,24],
 ["WRESBAL","US_RESERVES","usd_billions","lin",.001,24],["RRPONTSYD","US_RRP","usd_billions","lin",1,6],
 ["CPIAUCSL","US_CPI_YOY","percent","pc1",1,24],["CPILFESL","US_CORE_CPI_YOY","percent","pc1",1,24],
 ["PCEPI","US_PCE_YOY","percent","pc1",1,24],["PCEPILFE","US_CORE_PCE_YOY","percent","pc1",1,24],
 ["PAYEMS","US_PAYROLLS","thousands","chg",1,24],["UNRATE","US_UNEMPLOYMENT","percent","lin",1,24],["DFEDTARU","FED_UPPER","percent","lin",1,12],
 ["ECBDFR","ECB_DEPOSIT","percent","lin",1,12],["CP0000EZCCM086NEST","EU_HICP_YOY","percent","pc1",1,24],
 ["CPIAUCSL_MOM","US_CPI_MOM","percent","pch",1,24],["CPILFESL_MOM","US_CORE_CPI_MOM","percent","pch",1,24],["PCEPI_MOM","US_PCE_MOM","percent","pch",1,24],["PCEPILFE_MOM","US_CORE_PCE_MOM","percent","pch",1,24],["JTSJOL","US_JOB_OPENINGS","thousands","lin",1,24],["JTSHIL","US_HIRES","thousands","lin",1,24],["JTSTSL","US_SEPARATIONS","thousands","lin",1,24],["DCOILWTICO","WTI_SPOT","usd_barrel","lin",1,12],["DCOILBRENTEU","BRENT_SPOT","usd_barrel","lin",1,12],
 ["ICSA","US_INITIAL_CLAIMS","thousands","lin",.001,24],["CCSA","US_CONTINUING_CLAIMS","thousands","lin",.001,24],["CES0500000003","US_WAGE_GROWTH","percent","pc1",1,24],["GDPC1","US_REAL_GDP","percent","pca",1,168],["PERMIT","US_BUILDING_PERMITS","thousands","lin",1,24],["CPATAX","US_CORPORATE_PROFITS","percent","pc1",1,168],["DRTSCILM","US_LENDING_STANDARDS","percent","lin",1,168],
 ["INDPRO","US_IPI_YOY","percent","pc1",1,168],["TCU","US_CAPACITY_UTIL","percent","lin",1,168],["RRSFS","US_REAL_RETAIL_YOY","percent","pc1",1,168],["NEWORDER","US_CORE_CAPGOODS_YOY","percent","pc1",1,168],["M2SL","US_M2_YOY","percent","pc1",1,168],["BUSLOANS","US_CI_LOANS_YOY","percent","pc1",1,168],["HOUST","US_HOUSING_STARTS_YOY","percent","pc1",1,168],
 ["NOCDFSA066MSFRBPHI","US_PHILLY_ORDERS","index","lin",1,168],["NOFDFSA066MSFRBPHI","US_PHILLY_FUTURE_ORDERS","index","lin",1,168],["TSSOSREVSAMFRBDAL","US_DALLAS_SERVICES_REVENUE","index","lin",1,168],["TSSOSFREVSAMFRBDAL","US_DALLAS_SERVICES_FUTURE_REVENUE","index","lin",1,168]
] as const;
type FredSpec=typeof FRED_SERIES[number];
export const PUBLIC_RATE_SERIES=new Set<string>(["DFII5","DFII7","DFII10","DFII20","DFII30","T5YIE","T10YIE","T5YIFR","DGS5","GS2","EXPINF2YR","DFEDTARU"]);
export type Observation={id:string;value:number;date:string;publishedAt:string;source:string;url:string;unit:string;timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"};
// Safe diagnostic codes only: never include URLs (which may contain credentials), response bodies or exception text.
export class OfficialSourceError extends Error{
 readonly code:string;readonly httpStatus?:number;
 constructor(code:string,httpStatus?:number){super("Official source unavailable");this.code=code;this.httpStatus=httpStatus;}
}
export function officialFailure(error:unknown):string{
 return error instanceof OfficialSourceError?error.code:"INVALID_OR_EMPTY_PAYLOAD";
}
export async function boundedText(url:URL,transport:typeof fetch,headers:Record<string,string>={},max=2_000_000,postBody?:string,timeoutMs=12000){
 try{const r=await transport(url,{headers,...(postBody===undefined?{}:{method:"POST",body:postBody}),redirect:"error",signal:AbortSignal.timeout(Math.min(30000,Math.max(1000,timeoutMs)))});if(!r.ok){await r.body?.cancel().catch(()=>{});throw new OfficialSourceError("HTTP_"+r.status,r.status);}const reader=r.body?.getReader();if(!reader)throw new OfficialSourceError("MISSING_BODY");let bytes=0,body="";const decoder=new TextDecoder();try{while(true){const c=await reader.read();if(c.done)break;bytes+=c.value.byteLength;if(bytes>max)throw new OfficialSourceError("RESPONSE_TOO_LARGE");body+=decoder.decode(c.value,{stream:true});}return body+decoder.decode();}finally{await reader.cancel().catch(()=>{});}}catch(e){if(e instanceof OfficialSourceError)throw e;const name=e instanceof Error?e.name:"";throw new OfficialSourceError(name==="TimeoutError"||name==="AbortError"?"TIMEOUT":"NETWORK_OR_REDIRECT");}
}
export function parseFred(spec:FredSpec,payload:unknown,now:Date):Observation[]{
 const [key,id,unit,units,scale]=spec,p=obj(payload),series=key.replace(/_MOM$/,"");
 if(p.units!==units||!Array.isArray(p.observations)||p.observations.length>500||p.error_code)throw Error("Invalid FRED envelope");
 const out:Observation[]=[],seen=new Set<string>();
 for(const raw of p.observations){const r=obj(raw);if(!day(r.date)||Date.parse(r.date)>+now||seen.has(r.date))throw Error("Invalid FRED date");seen.add(r.date);if(r.value===".")continue;const v=finite(r.value)*scale;if(!Number.isFinite(v)||Math.abs(v)>1e12||PUBLIC_RATE_SERIES.has(key)&&(v< -5||v>30)||unit==="index"&&(v< -100||v>100))throw Error("Invalid FRED value");
 // FRED current-vintage responses are not release timestamps or point-in-time backtest data.
 out.push({id,value:v,date:r.date,publishedAt:now.toISOString(),source:"FRED "+series+" (observed by)",url:"https://fred.stlouisfed.org/series/"+series,unit,timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});}
 if(!out.length)throw Error("No FRED observations");return out.sort((a,b)=>a.date.localeCompare(b.date));
}
export async function fetchFred(spec:FredSpec,key:string,transport:typeof fetch,now:Date){
 if(!key.trim())throw Error("FRED credential missing");
 const u=new URL("https://api.stlouisfed.org/fred/series/observations");for(const [k,v] of Object.entries({series_id:spec[0].replace(/_MOM$/,""),api_key:key,file_type:"json",units:spec[3],sort_order:"desc",limit:["ICSA","CCSA","WALCL","WTREGEN","WRESBAL"].includes(spec[0])?"270":"100"}))u.searchParams.set(k,v);
 const p=JSON.parse(await boundedText(u,transport,{accept:"application/json"},400000));return parseFred(spec,p,now);
}
// Public FRED chart CSV fallback for the two public Treasury-derived rate series only.
export function parseFredRateCsv(spec:FredSpec,raw:string,now:Date){
 if(!PUBLIC_RATE_SERIES.has(spec[0]))throw Error("Unsupported public rate series");
 const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/),header=lines.shift()?.split(",").map(x=>x.trim().replace(/^"|"$/g,""));
 if(!header||header.length!==2||!["observation_date","DATE"].includes(header[0])||header[1]!==spec[0]||!lines.length||lines.length>30000)throw Error("Invalid FRED CSV schema");
 const observations=lines.map(line=>{const cells=line.split(",").map(x=>x.trim().replace(/^"|"$/g,""));if(cells.length!==2||!day(cells[0]))throw Error("Invalid FRED CSV row");const value=cells[1];if(value!==""&&value!=="."&&(!/^-?\d+(?:\.\d+)?$/.test(value)||Number(value)<-5||Number(value)>30))throw Error("Invalid FRED CSV rate");return {date:cells[0],value:value||"."};});
 const seen=new Set<string>();for(const row of observations){if(Date.parse(row.date)>+now||seen.has(row.date))throw Error("Invalid FRED CSV date");seen.add(row.date);}
 return parseFred(spec,{units:"lin",observations:observations.filter(r=>r.value!==".").sort((a,b)=>a.date.localeCompare(b.date)).slice(-100)},now);
}
export async function fetchFredRateCsv(spec:FredSpec,transport:typeof fetch,now:Date){
 if(!PUBLIC_RATE_SERIES.has(spec[0]))throw Error("Unsupported public rate series");
 const u=new URL("https://fred.stlouisfed.org/graph/fredgraph.csv");u.searchParams.set("id",spec[0]);u.searchParams.set("cosd",new Date(+now-(spec[0]==="GS2"||spec[0]==="EXPINF2YR"?400:160)*86400000).toISOString().slice(0,10));u.searchParams.set("coed",now.toISOString().slice(0,10));
 return parseFredRateCsv(spec,await boundedText(u,transport,{accept:"text/csv"},1000000,undefined,10000),now);
}
export const TREASURY_URL="https://home.treasury.gov/treasury-daily-interest-rate-xml-feed";
export function parseTreasury(xml:string,now:Date){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Unsupported XML");
 const rows=[];const seen=new Set<string>();const val=(x:string,k:string)=>x.match(new RegExp("<d:"+k+"(?:\\s[^>]*)?>([^<]+)</d:"+k+">","i"))?.[1];
 for(const x of xml.matchAll(/<m:properties(?:\s[^>]*)?>([\s\S]*?)<\/m:properties>/g)){const d=val(x[1],"NEW_DATE")?.slice(0,10),year2=finite(val(x[1],"BC_2YEAR")),year10=finite(val(x[1],"BC_10YEAR")),year30=finite(val(x[1],"BC_30YEAR"));if(!day(d)||Date.parse(d)>+now||seen.has(d))throw Error("Invalid Treasury date");seen.add(d);if([year2,year10,year30].every(v=>Number.isFinite(v)&&v>=-5&&v<=30)){const year5=finite(val(x[1],"BC_5YEAR"));rows.push({date:d,year2,year10,year30,...(Number.isFinite(year5)&&year5>=-5&&year5<=30?{year5}:{})});}}
 if(!rows.length)throw Error("Treasury XML unavailable");return {provider:"US Treasury",retrievedAt:now.toISOString(),payload:rows.sort((a,b)=>a.date.localeCompare(b.date))};
}
export async function fetchTreasury(transport:typeof fetch,now:Date){
 const u=new URL("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml");u.searchParams.set("data","daily_treasury_yield_curve");u.searchParams.set("field_tdr_date_value",String(now.getUTCFullYear()));
 return parseTreasury(await boundedText(u,transport,{accept:"application/xml"},4000000),now);
}
export const BLS_URL="https://www.bls.gov/schedule/news_release/bls.ics";
const eastern=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
function icsTime(raw:string,tz:string){
 const m=raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);if(!m)return null;
 const iso=m[1]+"-"+m[2]+"-"+m[3]+"T"+m[4]+":"+m[5]+":"+m[6],n=Date.parse(iso+"Z");
 if(!Number.isFinite(n))return null;if(m[7])return new Date(n).toISOString();
 if(!["America/New_York","US/Eastern"].includes(tz))return null;
 for(const h of [4,5]){const d=new Date(n+h*3600000),p=Object.fromEntries(eastern.formatToParts(d).map(p=>[p.type,p.value]));if(p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":"+p.second===iso)return d.toISOString();}
 return null;
}
export function parseBlsCalendar(body:string,now:Date){
 if(!body.includes("BEGIN:VCALENDAR"))throw Error("Invalid BLS feed");
 const events=[],seen=new Set<string>();
 for(const event of body.replace(/\r?\n[ \t]/g,"").matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/g)){
 const lines=event[1].split(/\r?\n/),title=lines.find(x=>x.startsWith("SUMMARY:"))?.slice(8).replace(/\\,/g,",").replace(/\\;/g,";").slice(0,160),uid=lines.find(x=>x.startsWith("UID:"))?.slice(4);
 const start=lines.find(x=>/^DTSTART[;:]/.test(x));if(!title||!uid||!start||lines.some(x=>/^STATUS:CANCELLED|^RRULE:|^RECURRENCE-ID/.test(x)))continue;
 const i=start.indexOf(":"),tz=start.slice(0,i).match(/TZID=([^;:]+)/)?.[1]??"",at=icsTime(start.slice(i+1),tz);
 if(!at||Date.parse(at)<+now-7*86400000||Date.parse(at)>+now+45*86400000)continue;
 const id="bls-"+hash(uid).slice(0,24);if(seen.has(id))throw Error("Duplicate BLS UID");seen.add(id);
 const high=/consumer price index|employment situation|producer price index|job openings|employment cost index/i.test(title);
 events.push({id,title,period:"See official release",region:"US",importance:high?"HIGH":"MEDIUM",unit:"decision",scheduledAt:at,scheduleCheckedAt:now.toISOString(),scheduleUrl:BLS_URL,forecasts:[],releases:[]});
 }
 if(!events.length)throw Error("No supported dated BLS events");return events.slice(0,250);
}
export const SEC_ISSUERS={TSLA:"0001318605",NVDA:"0001045810",MSFT:"0000789019"} as const;
export function parseSecFilings(symbol:keyof typeof SEC_ISSUERS,raw:unknown,now:Date){
 const r=obj(raw),cik=SEC_ISSUERS[symbol],f=obj(obj(r.filings).recent);
 if(String(r.cik).padStart(10,"0")!==cik||!Array.isArray(r.tickers)||!r.tickers.includes(symbol)||!Array.isArray(f.accessionNumber))throw Error("SEC identity mismatch");
 return f.accessionNumber.slice(0,100).flatMap((a:unknown,i:number)=>{
 const form=f.form?.[i],at=f.acceptanceDateTime?.[i],doc=f.primaryDocument?.[i],date=f.filingDate?.[i];
 if(typeof a!=="string"||!/^\d{10}-\d{2}-\d{6}$/.test(a)||!["8-K","10-Q","10-K","8-K/A","10-Q/A","10-K/A"].includes(form)||typeof doc!=="string"||!(/^[A-Za-z0-9_.-]+$/.test(doc))||doc===".."||!day(date)||typeof at!=="string"||!/(Z|[+-]\d\d:\d\d)$/.test(at)||!Number.isFinite(Date.parse(at))||Date.parse(at)>+now||Date.parse(at)<+now-30*86400000)return [];
 return [{id:"sec-"+a,title:symbol+" · "+form+" filing",kind:"MATERIAL_EVENT",publisher:"SEC EDGAR",url:"https://www.sec.gov/Archives/edgar/data/"+Number(cik)+"/"+a.replaceAll("-","")+"/"+doc,publishedAt:at,retrievedAt:now.toISOString(),summary:"New "+form+" filing located; contents not yet analysed.",whyItMatters:"Primary-source filing for company research.",countercase:"Filing existence alone does not establish materiality or direction.",nextCheck:"Read the filing and compare against prior disclosures.",instruments:["US:"+symbol],themes:[],claims:[]}];
 });
}
export const CFTC_URL="https://publicreporting.cftc.gov/resource/6dca-aqww.json";
export function parseCot(raw:unknown,now:Date){
 if(!Array.isArray(raw)||raw.length>1000)throw Error("Invalid CFTC envelope");
 const out=[],seen=new Set<string>();for(const x of raw){const r=obj(x),date=String(r.report_date_as_yyyy_mm_dd??"").slice(0,10),code=r.cftc_contract_market_code,long=finite(r.noncomm_positions_long_all),short=finite(r.noncomm_positions_short_all),oi=finite(r.open_interest_all);
 if(!day(date)||Date.parse(date)>+now||typeof code!=="string"||!["088691","067651"].includes(code)||![long,short,oi].every(v=>Number.isSafeInteger(v)&&v>=0)||oi<=0||long>oi||short>oi)continue;
 const id=code+"|"+date;if(seen.has(id))throw Error("Duplicate CFTC report");seen.add(id);out.push({code,market:code==="088691"?"Gold futures":"WTI crude futures",date,long,short,openInterest:oi,net:long-short,netPctOI:100*(long-short)/oi,observedAt:now.toISOString()});}
 return out.sort((a,b)=>a.date.localeCompare(b.date));
}
export function cotSummary(rows:ReturnType<typeof parseCot>){
 return ["088691","067651"].flatMap(code=>{const r=rows.filter(x=>x.code===code).sort((a,b)=>a.date.localeCompare(b.date)),last=r.at(-1),prior=r.at(-2);if(!last)return [];const hist=r.slice(-52);return [{...last,weeklyNetChange:prior&&Date.parse(last.date)-Date.parse(prior.date)===7*86400000?last.net-prior.net:null,percentile:hist.length>=26?100*hist.filter(x=>x.netPctOI<=last.netPctOI).length/hist.length:null,sampleCount:hist.length}];});
}
export type CacheEntry={checkedAt:string;hash:string;value:unknown;changedAt:string};
export function cacheEntry(value:unknown,now:Date,prior?:CacheEntry):CacheEntry{
 // Ignore observation/capture times for change detection, not the actual data dates.
 const stable=JSON.stringify(value,(k,v)=>["retrievedAt","publishedAt","observedAt","scheduleCheckedAt"].includes(k)&&typeof v==="string"&&k!=="publishedAt"?undefined:k==="publishedAt"&&typeof v==="string"&&Array.isArray(value)&&value.every(x=>obj(x).timeBasis==="OBSERVED_BY_NOT_RELEASE_TIME")?undefined:v);
 const h=hash(stable);return {checkedAt:now.toISOString(),hash:h,value,changedAt:prior?.hash===h?prior.changedAt:now.toISOString()};
}

const MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
const htmlText=(s:string)=>s.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/g,"&").replace(/&#39;|&apos;/g,"'").replace(/&ndash;|&#8211;/g,"–").replace(/\s+/g," ").trim();
function htmlRows(html:string){
 if(html.length>2_000_000||/<title>[^<]*(access denied|forbidden|error)/i.test(html))throw Error("Schedule unavailable");
 return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>htmlText(c[1])));
}
function easternRelease(year:number,month:string,date:number,time:string){
 const m=MONTHS.indexOf(month)+1,t=time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
 if(!m||!t||date<1||date>31||+t[1]<1||+t[1]>12||+t[2]>59)return null;
 const h=+t[1]%12+(t[3].toUpperCase()==="PM"?12:0),d=String(year)+String(m).padStart(2,"0")+String(date).padStart(2,"0")+"T"+String(h).padStart(2,"0")+t[2]+"00";
 return icsTime(d,"America/New_York");
}
function scheduleRow(source:string,title:string,at:string,url:string,now:Date,period:string){
 const t=Date.parse(at);if(t<+now-14*86400000||t>+now+45*86400000)return null;
 const high=/consumer price index|employment situation|producer price index|job openings|employment cost index|personal income and outlays|GDP \(|advance monthly sales/i.test(title);
 return {id:source+"-"+hash(title+"|"+period).slice(0,24),title:title.slice(0,160),period:period.slice(0,60),region:"US",importance:high?"HIGH":"MEDIUM",unit:"decision",scheduledAt:at,scheduleCheckedAt:now.toISOString(),scheduleUrl:url,forecasts:[],releases:[]};
}
export function parseBlsScheduleHtml(html:string,year:number,month:number,url:string,now:Date){
 if(!htmlText(html).includes(MONTHS[month-1]+" "+year))throw Error("BLS month mismatch");
 const rows=htmlRows(html).flatMap(c=>{
  if(c.length<3)return [];
  const d=c[0].match(/^(?:[A-Za-z]+,\s*)?([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if(!d||+d[3]!==year||MONTHS.indexOf(d[1])+1!==month)return [];
  const at=easternRelease(year,d[1],+d[2],c[1]),title=c[2];if(!at||!title)return [];
  const split=title.match(/^(.+?) for (.+)$/i),row=scheduleRow("bls-html",split?.[1]??title,at,url,now,split?.[2]??"See official release");
  return row?[row]:[];
 });
 if(!rows.length)throw Error("BLS schedule rows unavailable");
 return rows.slice(0,100);
}
export function parseBeaScheduleHtml(html:string,year:number,url:string,now:Date){
 if(!new RegExp("Year\\s+"+year+"\\b").test(htmlText(html)))throw Error("BEA year mismatch");
 const rows=htmlRows(html).flatMap(c=>{
  if(c.length<3)return [];
  const d=c[0].match(/^([A-Za-z]+)\s+(\d{1,2})\s+(\d{1,2}:\d{2}\s*(?:AM|PM))$/i);
  if(!d||!c[2])return [];
  const at=easternRelease(year,d[1],+d[2],d[3]);if(!at)return [];
  const row=scheduleRow("bea",c[2],at,url,now,"See official release");return row?[row]:[];
 });
 if(!rows.length)throw Error("BEA schedule rows unavailable");
 return rows.slice(0,100);
}
export function calendarMonths(now:Date){
 const d=new Date(+now-14*86400000),end=new Date(+now+45*86400000),months:{year:number;month:number}[]=[];
 for(let y=d.getUTCFullYear(),m=d.getUTCMonth()+1;y<end.getUTCFullYear()||y===end.getUTCFullYear()&&m<=end.getUTCMonth()+1;){months.push({year:y,month:m});if(++m>12){m=1;y++;}}
 return months;
}
