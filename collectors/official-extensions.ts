import {boundedText,officialFailure} from "./official-sources.ts";
const D=86400000;
const date=(x:string)=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
const day=(x:number)=>new Date(x).toISOString().slice(0,10);
const n=(x:unknown)=>typeof x==="number"?x:typeof x==="string"&&x.trim()?Number(x.trim().replaceAll(",","")):NaN;
const bounded=(x:number,lo:number,hi:number)=>Number.isFinite(x)&&x>=lo&&x<=hi;
const MOF="https://www.mof.go.jp/policy/international_policy/reference/itn_transactions_in_securities/week.csv";
const JODI="https://www.jodidata.org/oil/database/data-downloads.aspx";
const BOE="https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp";
const GOLD="https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/gold_reserve";
const NPORT="https://www.sec.gov/data-research/sec-markets-data/form-n-port-data-sets";
// CSV with quoted commas, escaped quotes and embedded newlines. Reject unclosed quote.
export function csvRows(s:string,limit=160000){
 const out:string[][]=[];let row:string[]=[],field="",quote=false;
 for(let i=0;i<s.length;i++){const c=s[i];
  if(quote){if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else quote=false;}else field+=c;continue;}
  if(c==='"'&&field===""){quote=true;continue;}
  if(c===","){row.push(field.trim());field="";continue;}
  if(c==="\n"||c==="\r"){if(c==="\r"&&s[i+1]==="\n")i++;row.push(field.trim());if(row.some(Boolean))out.push(row);row=[];field="";if(out.length>limit)throw Error("CSV row bound");continue;}
  field+=c;
 }
 if(quote)throw Error("Incomplete CSV");row.push(field.trim());if(row.some(Boolean))out.push(row);return out;
}
function checkDate(s:string,now:Date){return date(s)&&Date.parse(s)<=+now;}
function weekRange(label:string){
 const m=label.normalize("NFKC").replace(/\s/g,"").match(/^(\d{4})[.\/](\d{1,2})[.\/](\d{1,2})[~〜～\-–](\d{1,2})[.\/](\d{1,2})$/);
 if(!m)return null;
 const [,y,sm,sd,em,ed]=m,Y=Number(y),endY=Number(em)<Number(sm)?Y+1:Y;
 const start=[y,sm.padStart(2,"0"),sd.padStart(2,"0")].join("-"),end=[String(endY),em.padStart(2,"0"),ed.padStart(2,"0")].join("-");
 return date(start)&&date(end)&&Date.parse(end)-Date.parse(start)===6*D?{start,end}:null;
}
export function parseMof(raw:string,now:Date){
 if(!raw.includes("Portfolio Investment Assets")||!raw.includes("Portfolio Investment Liabilities")||!/Unit:\s*100 million Yen/i.test(raw)||!raw.includes("Acquisition")||!raw.includes("Disposition"))throw Error("Invalid MoF series header");
 const rows=[],seen=new Set<string>();
 for(const a of csvRows(raw,3000)){const w=weekRange(a[0]);if(!w||w.start<"2014-01-01")continue;
  if(!checkDate(w.end,now)||seen.has(w.end)||a.length<23)throw Error("Invalid MoF weekly period");
  const v=a.slice(1,23).map(n);
  if(!v.every(x=>bounded(x,-1e8,1e8)))throw Error("Missing MoF row");
  // Published net numbers can differ by one unit due to rounding.
  for(const i of [0,3,7,11,14,18])if(Math.abs(v[i]-v[i+1]-v[i+2])>2)throw Error("MoF net mismatch");
  seen.add(w.end);rows.push({weekStart:w.start,date:w.end,foreignEquityNet:v[2],foreignLongDebtNet:v[5],foreignShortDebtNet:v[9],foreignTotalNet:v[10],japanEquityNet:v[13],japanLongDebtNet:v[16],japanShortDebtNet:v[20],japanTotalNet:v[21]});
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date));if(!rows.length)throw Error("No MoF weekly rows");
 const tail=rows.slice(-52);return {asOf:tail.at(-1)!.date,unit:"100 million JPY",basis:"DESIGNATED_MAJOR_INVESTORS_NET_ACQUISITIONS_POSITIVE_SINCE_2014",rows:tail};
}
async function fetchMof(transport:typeof fetch,now:Date){
 const r=await transport(MOF,{headers:{accept:"text/csv, application/octet-stream, */*"},redirect:"error",signal:AbortSignal.timeout(12000)});
 if(!r.ok){await r.body?.cancel();throw Error("MoF HTTP");}
 const reader=r.body?.getReader();if(!reader)throw Error("MoF body");const parts:Uint8Array[]=[];let bytes=0;
 try{while(true){const c=await reader.read();if(c.done)break;bytes+=c.value.byteLength;if(bytes>1000000)throw Error("MoF size");parts.push(c.value);}}finally{await reader.cancel().catch(()=>{});}
 const buf=Buffer.concat(parts);let raw:string;
 try{raw=new TextDecoder("utf-8",{fatal:true}).decode(buf);}catch{raw=new TextDecoder("shift_jis",{fatal:true}).decode(buf);}
 return parseMof(raw,now);
}
const countries=["US","CN","IN","SA","RU","JP","KR","DE","AE","IR","IQ","BR","CA","MX","NO","GB","FR","SG","MY","ID","TR","KW","QA","OM"] as const;
const flows={INDPROD:"production",TOTIMPSB:"imports",TOTEXPSB:"exports",REFINOBS:"refineryIntake",CLOSTLV:"closingStocks"} as const;
export function parseJodi(raw:string,now:Date){
 const rows=csvRows(raw.replace(/^\uFEFF/,""),500000);const head=(rows.shift()??[]).map(x=>x.trim().toUpperCase()),keys=["REF_AREA","TIME_PERIOD","ENERGY_PRODUCT","FLOW_BREAKDOWN","UNIT_MEASURE","OBS_VALUE","ASSESSMENT_CODE"],ix=keys.map(k=>head.indexOf(k));if(ix.some(i=>i<0))throw Error("Invalid JODI header");
 const grouped=new Map<string,any>(),seen=new Set<string>();
 for(const r of rows){const [area,period,product,flow,unit,value,quality]=ix.map(i=>r[i]);if(!(countries as readonly string[]).includes(area)||product!=="CRUDEOIL"||!Object.hasOwn(flows,flow)||unit!==(flow==="CLOSTLV"?"KBBL":"KBD"))continue;
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||period>=day(+now).slice(0,7))continue;
  const x=n(value);if(!bounded(x,0,1e9))continue;
  const key=area+"|"+period+"|"+flow;if(seen.has(key))throw Error("Duplicate JODI series");seen.add(key);
  const id=area+"|"+period,g=grouped.get(id)??{country:area,period,metrics:{}};
  g.metrics[flows[flow as keyof typeof flows]]={value:x,unit,assessment:quality||null};grouped.set(id,g);
 }
 const valid=[...grouped.values()].sort((a,b)=>a.period.localeCompare(b.period)||a.country.localeCompare(b.country));if(!valid.length)throw Error("No JODI observations");
 const periods=[...new Set(valid.map(r=>r.period))].slice(-6);
 return {asOf:periods.at(-1)+"-01",latestPeriod:periods.at(-1),countries:[...countries],rows:valid.filter(r=>periods.includes(r.period)),basis:"REPORTED_COUNTRY_CRUDE_ONLY_NO_GLOBAL_IMPUTATION"};
}
const boeCodes=["IUDBEDR","IUDSOIA","IUDSNPY","IUDMNPY","IUDLNPY"] as const;
function boeDate(s:string){
 if(date(s))return s;const m=s.match(/^(\d{1,2})[ /-]([A-Za-z]{3})[ /-](\d{4})$/);if(!m)return "";
 const month=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(m[2].toLowerCase())+1;
 return month?[m[3],String(month).padStart(2,"0"),m[1].padStart(2,"0")].join("-"):"";
}
export function parseBoe(raw:string,now:Date){
 const rows=csvRows(raw.replace(/^\uFEFF/,""),2000),head=rows.shift()??[],ix=boeCodes.map(c=>head.indexOf(c)),di=head.findIndex(c=>c.toUpperCase()==="DATE");
 if(di<0||ix.some(i=>i<0))throw Error("Invalid BoE header");
 const seen=new Set<string>(),data=[];
 for(const a of rows){const d=boeDate(a[di]??"");if(!checkDate(d,now)||seen.has(d))throw Error("Invalid BoE date");seen.add(d);
  const v=ix.map(i=>{const x=n(a[i]);return bounded(x,-10,40)?x:null;});
  if(v.some(x=>x!==null))data.push({date:d,bankRate:v[0],sonia:v[1],gilt5:v[2],gilt10:v[3],gilt20:v[4],spread20_5:v[2]!==null&&v[4]!==null?v[4]-v[2]:null});
 }
 data.sort((a,b)=>a.date.localeCompare(b.date));if(!data.length)throw Error("No BoE rates");return {asOf:data.at(-1)!.date,rows:data.slice(-30),unit:"percent",basis:"BOE_POLICY_OVERNIGHT_AND_NOMINAL_PAR_YIELDS"};
}
function boeUrl(now:Date){
 const f=(d:Date)=>String(d.getUTCDate()).padStart(2,"0")+"/"+["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getUTCMonth()]+"/"+d.getUTCFullYear();
 const u=new URL(BOE);for(const [k,v] of Object.entries({"csv.x":"yes",Datefrom:f(new Date(+now-45*D)),Dateto:f(now),SeriesCodes:boeCodes.join(","),CSVF:"TN",UsingCodes:"Y",VPD:"Y",VFD:"N"}))u.searchParams.set(k,v);return u;
}
export function parseGold(raw:any,now:Date){
 if(!Array.isArray(raw?.data)||raw.data.length>200)throw Error("Invalid gold envelope");
 const map=new Map<string,Map<number,number>>();
 for(const r of raw.data){const d=r.record_date,i=n(r.src_line_nbr),oz=n(r.fine_troy_ounce_qty);
  if(!checkDate(d,now)||!Number.isInteger(i)||i<1||i>8||!bounded(oz,0,1e9)||!["Gold Bullion","Gold Coins"].includes(r.form_desc))throw Error("Invalid gold location");
  const a=map.get(d)??new Map<number,number>();if(a.has(i))throw Error("Duplicate reserve location");a.set(i,oz);map.set(d,a);
 }
 const rows=[...map].filter(([,a])=>a.size===8).map(([date,a])=>{const fineTroyOunces=[...a.values()].reduce((s,v)=>s+v,0);return {date,fineTroyOunces,tonnes:fineTroyOunces*31.1034768/1e6};}).sort((a,b)=>a.date.localeCompare(b.date));
 if(!rows.length)throw Error("No complete reserve months");
 return {asOf:rows.at(-1)!.date,rows:rows.slice(-12),basis:"US_TREASURY_OWNED_GOLD_NOT_GLOBAL_CB_PURCHASES"};
}
export function parseNport(raw:string,now:Date){
 if(!/Form N-PORT Data Sets/i.test(raw))throw Error("Invalid SEC catalog");
 const rows=new Map<string,{quarter:string;url:string}>();
 for(const m of raw.matchAll(/href=["']([^"']+)["']/gi)){let u:URL;try{u=new URL(m[1],NPORT);}catch{continue;}
  if(u.protocol!=="https:"||u.hostname!=="www.sec.gov"||!u.pathname.startsWith("/files/")||u.search||u.hash)continue;
  const q=u.pathname.match(/(?:^|\/)(20\d{2})q([1-4])_nport\.zip$/i);if(!q)continue;
  const year=Number(q[1]),quarter=Number(q[2]),end=Date.UTC(year,quarter*3,0);if(end>+now)continue;
  const key=q[1]+" Q"+q[2];rows.set(key,{quarter:key,url:u.href});
 }
 const list=[...rows.values()].sort((a,b)=>a.quarter.localeCompare(b.quarter)).slice(-12);if(!list.length)throw Error("No N-PORT archive links");
 const latest=list.at(-1)!;return {asOf:day(Date.UTC(Number(latest.quarter.slice(0,4)),Number(latest.quarter.at(-1))*3,0)),rows:list,basis:"SEC_ARCHIVE_CATALOG_ONLY_NOT_INGESTED_HOLDINGS"};
}
// IMF SDMX 3.0 IL physical volume. Raw OBS_VALUE is in individual troy
// ounces; SCALE=6 specifies display in millions, not a second multiplier.
// Verified USA series against the independent Treasury reserve magnitude.
const IMF_GOLD="https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.STA/IL/13.0.1/USA+CHN+POL+IND+TUR+RUS.RGV_REVS.FTO.M";
const goldCountries=["USA","CHN","POL","IND","TUR","RUS"] as const;
export function parseImfGold(raw:string,now:Date){
 if(/<!DOCTYPE|<!ENTITY/i.test(raw)||!raw.includes("DSD_IL.13.0.0")||!/<(?:message:)?StructureSpecificData\b/.test(raw))throw Error("Invalid IMF XML");
 const attr=(s:string,k:string)=>s.match(new RegExp("(?:^|\\s)"+k+'="([^"]*)"'))?.[1]??"";
 const countries=new Set<string>(),rows:any[]=[];
 for(const match of raw.matchAll(/<Series\b([^>]*)>([\s\S]*?)<\/Series>/g)){
  const h=match[1],country=attr(h,"COUNTRY");
  if(!(goldCountries as readonly string[]).includes(country)||countries.has(country)||attr(h,"INDICATOR")!=="RGV_REVS"||attr(h,"UNIT")!=="FTO"||attr(h,"FREQUENCY")!=="M"||attr(h,"SCALE")!=="6")throw Error("Unexpected IMF series");
  countries.add(country);const seen=new Set<string>(),history:any[]=[];
  for(const ob of match[2].matchAll(/<Obs\b([^>]*)\/>/g)){
   const p=attr(ob[1],"TIME_PERIOD").match(/^(\d{4})-M(0[1-9]|1[0-2])$/),v=attr(ob[1],"OBS_VALUE"),oz=n(v);
   if(!p||!bounded(oz,0,1e9))throw Error("Invalid IMF gold value");
   const month=p[1]+"-"+p[2],d=day(Date.UTC(Number(p[1]),Number(p[2]),0));
   if(!checkDate(d,now)||seen.has(month))throw Error("Invalid IMF observation period");seen.add(month);
   history.push({date:d,period:month,fineTroyOunces:oz,tonnes:oz*31.1034768/1e6});
  }
  history.sort((a,b)=>a.date.localeCompare(b.date));
  for(const [i,p] of history.entries()){
   const prev=history[i-1],adjacent=prev&&Number(p.period.slice(0,4))*12+Number(p.period.slice(5))-Number(prev.period.slice(0,4))*12-Number(prev.period.slice(5))===1;
   p.monthlyTonnesChange=adjacent?p.tonnes-prev.tonnes:null;
  }
  if(history.length)rows.push({country,asOf:history.at(-1).date,rows:history.slice(-24)});
 }
 if(!rows.length)throw Error("No IMF gold observations");
 return {asOf:rows.map(r=>r.asOf).sort().at(-1),countries:[...goldCountries],rows,basis:"IMF_IL_PHYSICAL_REPORTED_RESERVE_VOLUME_NOT_PURCHASES_OR_GLOBAL_TOTAL"};
}

// The IMF endpoint returns structure-specific XML by default. The explicit
// SDMX 3.0 vendor Accept header returned HTTP 500 on the hosted runner.
export async function fetchImfGold(transport:typeof fetch,now:Date,diagnose?:(representation:string,raw:string)=>void){
 const u=new URL(IMF_GOLD);u.searchParams.set("startPeriod",String(now.getUTCFullYear()-2)+"-01");u.searchParams.set("endPeriod",now.toISOString().slice(0,7));
 const raw=await boundedText(u,transport,{},2000000,undefined,20000);
 diagnose?.("DEFAULT",raw);
 try{return parseImfGold(raw,now);}catch(e){
  if(!(e instanceof Error)||e.message!=="Invalid IMF XML")throw e;
  // One bounded same-publisher representation fallback; no retry of denied requests.
  const xml=await boundedText(u,transport,{accept:"application/xml"},2000000,undefined,20000);
  diagnose?.("XML",xml);
  return parseImfGold(xml,now);
 }
}

const specs={imfgold:{source:"IMF International Liquidity",url:"https://data.imf.org/Datasets/IL",hours:72},mof:{source:"Japan Ministry of Finance",url:MOF,hours:23},jodi:{source:"JODI-Oil World Database",url:JODI,hours:72},boe:{source:"Bank of England",url:BOE,hours:12},gold:{source:"US Treasury Fiscal Data",url:GOLD,hours:72},nport:{source:"SEC N-PORT",url:NPORT,hours:168}} as const;
type Id=keyof typeof specs;
export async function collectOfficialExtensions(cache:any,transport:typeof fetch,now:Date,secAgent?:string){
 const store={...(cache?.officialExtensions??{})},statuses:Record<string,string>={};
 const due=(Object.keys(specs) as Id[]).filter(id=>{const prior=store[id],age=+now-Date.parse(prior?.attemptAt??"");const retryHours=prior?.status==="ACQUIRED"?specs[id].hours:/^HTTP_(401|403|429)$/.test(prior?.status??"")?specs[id].hours:Math.min(specs[id].hours,6);if(Number.isFinite(age)&&age>=0&&age<retryHours*3600000){statuses[id]="COOLDOWN";return false;}if(id==="nport"&&!secAgent?.trim()){statuses[id]="SEC_USER_AGENT_REQUIRED";return false;}return true;});
 const results=await Promise.all(due.map(async id=>{
  try{let value:any;
   if(id==="mof")value=await fetchMof(transport,now);
   else if(id==="jodi"){const yr=now.getUTCFullYear()-(now.getUTCMonth()<2?1:0),root="https://www.jodidata.org/_resources/files/downloads/oil-data/annual-csv/primary/";let raw:string;try{raw=await boundedText(new URL(root+"primaryyear"+yr+".csv"),transport,{accept:"text/csv, application/octet-stream, */*"},24000000,undefined,30000);}catch(e){if(officialFailure(e)!=="HTTP_404")throw e;raw=await boundedText(new URL(root+yr+".csv"),transport,{accept:"text/csv, application/octet-stream, */*"},24000000,undefined,30000);}value=parseJodi(raw,now);}
   else if(id==="boe")value=parseBoe(await boundedText(boeUrl(now),transport,{accept:"text/csv, application/csv"},1000000),now);
   else if(id==="imfgold")value=await fetchImfGold(transport,now);
   else if(id==="gold"){const u=new URL(GOLD);u.searchParams.set("sort","-record_date,src_line_nbr");u.searchParams.set("page[size]","104");value=parseGold(JSON.parse(await boundedText(u,transport,{accept:"application/json"},250000)),now);}
   else value=parseNport(await boundedText(new URL(NPORT),transport,{"user-agent":secAgent!,accept:"text/html"},1000000),now);
   if(store[id]?.value?.asOf>value.asOf)throw Error("Regressing period");
   return {id,value,status:"ACQUIRED"};
  }catch(e){const reason=e instanceof Error?e.message:"";const known=["CSV row bound","Incomplete CSV","Invalid JODI header","Duplicate JODI series","No JODI observations"];return {id,value:null,status:id==="jodi"&&known.includes(reason)?"JODI_"+reason.toUpperCase().replaceAll(" ","_"):officialFailure(e)};}
 }));
 for(const {id,value,status} of results){const candidate={...store[id],attemptAt:now.toISOString(),status,...(value?{value,acquiredAt:now.toISOString()}:{} )};if(Buffer.byteLength(JSON.stringify({...cache,officialExtensions:{...store,[id]:candidate}}))>6900000){statuses[id]="CACHE_CAPACITY";continue;}store[id]=candidate;statuses[id]=status;}
 return {cache:{...cache,officialExtensions:store},statuses};
}
export function readOfficialExtensions(cache:any,now:Date){
 const store=cache?.officialExtensions??{};
 return Object.fromEntries((Object.keys(specs) as Id[]).map(id=>{const r=store[id],v=r?.value,age=+now-Date.parse(r?.acquiredAt??"");return [id,{source:specs[id].source,sourceUrl:specs[id].url,status:v&&Number.isFinite(age)&&age>=0?"DATED_OBSERVATION":"UNAVAILABLE",attemptAt:r?.attemptAt??null,attemptStatus:r?.status??"NOT_RUN",value:v&&Number.isFinite(age)&&age>=0?v:null}];}));
}
