import {boundedText,officialFailure,OfficialSourceError} from "./official-sources.ts";
const H=3600000,D=24*H;
export const MACRO_KEYLESS_URLS={tic:"https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table5.txt",tff:"https://publicreporting.cftc.gov/resource/gpe5-46if.json",fedPolicy:"https://www.federalreserve.gov/feeds/press_monetary.xml",fedSpeech:"https://www.federalreserve.gov/feeds/speeches_and_testimony.xml",financialStress:"https://fred.stlouisfed.org/graph/fredgraph.csv",secPress:"https://www.sec.gov/news/pressreleases.rss",secSuspensions:"https://www.sec.gov/enforcement-litigation/trading-suspensions/rss"} as const;
type Source=keyof typeof MACRO_KEYLESS_URLS;
const specs={"099741":"EURO FX","097741":"JAPANESE YEN","096742":"BRITISH POUND","043602":"TREASURY_10Y","13874+":"S&P 500","20974+":"NASDAQ"} as const;
const validDate=(s:string,now:Date)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s&&Date.parse(s)<=+now;
const n=(v:any)=>typeof v==="number"?v:typeof v==="string"&&/^-?\d+(?:\.\d+)?$/.test(v)?Number(v):NaN;
const wanted=["Japan","United Kingdom","China, Mainland","Grand Total","Of Which: Foreign Official","Of Which: Foreign Official Treasury Bills","Of Which: Foreign Official T-Bonds & Notes"];
export function parseTic(raw:string,now:Date){
 const lines=raw.replace(/^\uFEFF/,"").split(/\r?\n/);
 if(!lines.slice(0,5).some(x=>x.includes("Major Foreign Holders of Treasury Securities"))||!lines.slice(0,5).some(x=>x.trim()==="Billions of dollars"))throw Error("TIC_IDENTITY");
 const header=lines.find(x=>x.startsWith("Country\t"))?.trimEnd().split("\t").slice(1);
 if(!header||header.length!==13||header.some((m,i)=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||!validDate(m+"-01",now)||i>0&&(Number(header[i-1].slice(0,4))*12+Number(header[i-1].slice(5)))-(Number(m.slice(0,4))*12+Number(m.slice(5)))!==1))throw Error("TIC_DATES");
 const rows=wanted.map(country=>{const hits=lines.filter(x=>x.startsWith(country+"\t"));if(hits.length!==1)throw Error("TIC_ROW");const values=hits[0].trimEnd().split("\t").slice(1).map(n);if(values.length!==13||values.some(v=>!Number.isFinite(v)||v<0))throw Error("TIC_VALUES");return {country,usdBillions:values,change1m:values[0]-values[1],change12m:values[0]-values[12]};});
 return {observedMonth:header[0],months:header,rows,scope:"HOLDINGS_NOT_NET_PURCHASES",unit:"USD_BILLIONS"};
}
export function tffUrl(){const u=new URL(MACRO_KEYLESS_URLS.tff);u.searchParams.set("$where","cftc_contract_market_code in ("+Object.keys(specs).map(k=>"'"+k+"'").join(",")+")");u.searchParams.set("$order","report_date_as_yyyy_mm_dd DESC,cftc_contract_market_code ASC");u.searchParams.set("$limit","400");return u;}
export function parseTff(raw:any,now:Date){
 if(!Array.isArray(raw)||raw.length>400||!raw.length)throw Error("TFF_ENVELOPE");
 const seen=new Set<string>(),rows=[];
 for(const r of raw){const code=String(r?.cftc_contract_market_code??""),market=String(r?.market_and_exchange_names??""),date=String(r?.report_date_as_yyyy_mm_dd??"").slice(0,10),identity=specs[code as keyof typeof specs];if(!identity||!(identity==="TREASURY_10Y"?(/^UST 10Y NOTE - CHICAGO BOARD OF TRADE$/i.test(market)||/\b(?:10[- ]YEAR|6\.5[- ]10 YEAR)\b/.test(market.toUpperCase())&&/\b(?:T-NOTES?|TREASURY NOTES?)\b/.test(market.toUpperCase())):market.toUpperCase().includes(identity))||!validDate(date,now))throw Error("TFF_IDENTITY");
 const values=[r.open_interest_all,r.asset_mgr_positions_long,r.asset_mgr_positions_short,r.lev_money_positions_long,r.lev_money_positions_short].map(n),[oi,al,as,ll,ls]=values;
 if(values.some(v=>!Number.isSafeInteger(v)||v<0)||oi<=0||values.slice(1).some(v=>v>oi)||seen.has(code+"|"+date))throw Error("TFF_VALUES");
 seen.add(code+"|"+date);rows.push({code,market,date,openInterest:oi,assetManagerNet:al-as,leveragedMoneyNet:ll-ls,assetManagerNetPctOI:100*(al-as)/oi,leveragedMoneyNetPctOI:100*(ll-ls)/oi});}
 return {scope:"FUTURES_ONLY",rows:rows.sort((a,b)=>b.date.localeCompare(a.date)||a.code.localeCompare(b.code)),missingCodes:Object.keys(specs).filter(k=>!rows.some(r=>r.code===k))};
}
const plain=(s:string)=>s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/,"$1").replace(/&(?:amp|lt|gt|quot|apos|#39);/g,x=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":"\"","&apos;":"'","&#39;":"'"}[x]??x)).trim();
export function parseFed(raw:string,now:Date,publisher:"fed"|"sec"="fed"){
 if(!/<rss(?:\s|>)/i.test(raw)||/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error("RSS_ENVELOPE");
 const blocks=[...raw.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)];if(blocks.length>300)throw Error("RSS_COUNT");
 const seen=new Set<string>(),rows=[];
 for(const [,block] of blocks){const tag=(k:string)=>plain(block.match(new RegExp("<"+k+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+k+">","i"))?.[1]??"");const title=tag("title"),link=tag("link"),published=Date.parse(tag("pubDate"));let url:URL;try{url=new URL(link);}catch{continue;}
 if(url.protocol!=="https:"||url.hostname!==(publisher==="fed"?"www.federalreserve.gov":"www.sec.gov")||url.username||url.password||url.port||!(publisher==="fed"?url.pathname.startsWith("/newsevents/"):["/news/press-release/","/newsroom/press-releases/","/news/pressreleases/","/enforcement-litigation/trading-suspensions/","/litigation/suspensions/"].some(p=>url.pathname.startsWith(p)))||!title||title.length>400||/[<>]/.test(title)||!Number.isFinite(published)||published>+now+60000||+now-published>14*D)continue;
 const canonical=url.origin+url.pathname;if(seen.has(canonical))continue;seen.add(canonical);rows.push({url:canonical,title,publishedAt:new Date(published).toISOString()});}
 return rows.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,25);
}
export const STRESS_SERIES=["NFCI","ANFCI","STLFSI4"] as const;
export function stressUrl(now:Date){const u=new URL(MACRO_KEYLESS_URLS.financialStress);u.searchParams.set("id",STRESS_SERIES.join(","));u.searchParams.set("cosd",new Date(+now-400*D).toISOString().slice(0,10));return u;}
export function parseFinancialStress(raw:string,now:Date){
 const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/),header=lines.shift()?.split(",").map(v=>v.trim().replace(/^"([^"]*)"$/,"$1"))??[];
 if(!["observation_date","DATE"].includes(header[0])||header.length!==4||new Set(header.slice(1)).size!==3||STRESS_SERIES.some(s=>!header.includes(s))||!lines.length||lines.length>5000)throw Error("STRESS_SCHEMA");
 const seen=new Set<string>(),series=STRESS_SERIES.map(id=>({id,observations:[] as {date:string;value:number}[]}));
 for(const line of lines){const a=line.split(",").map(v=>v.trim().replace(/^"([^"]*)"$/,"$1")),date=a[0];if(a.length!==4||!validDate(date,now)||new Date(date).getUTCDay()!==5||seen.has(date))throw Error("STRESS_DATE");seen.add(date);for(const s of series){const v=a[header.indexOf(s.id)].trim();if(v===""||v===".")continue;const value=n(v);if(!Number.isFinite(value)||Math.abs(value)>100)throw Error("STRESS_VALUE");if(Date.parse(date)>=+now-400*D)s.observations.push({date,value});}}
 if(!series.some(s=>s.observations.length))throw Error("STRESS_VALUE");
 return {basis:"WEEKLY_CURRENT_VINTAGE",series:series.map(s=>{const obs=s.observations.sort((a,b)=>b.date.localeCompare(a.date)),latest=obs[0]??null,prior=obs[1]??null;return {id:s.id,sourceUrl:"https://fred.stlouisfed.org/series/"+s.id,latest,change1w:latest&&prior&&Date.parse(latest.date)-Date.parse(prior.date)===7*D?latest.value-prior.value:null,observations:obs.slice(0,53)};})};
}
// Release checkpoints are conservative checks, not assertions of publication.
 // Chicago Fed: Wednesday 08:30 ET (holiday shifts); STLFSI: Thursday.
 // Recheck after a newly crossed checkpoint even when the 24h cache is warm,
 // but only if observations are still behind and the six-hour floor is met.
export function stressReleaseRefreshDue(prev:any,now:Date){
 const last=Date.parse(prev?.attemptedAt??"");if(!Number.isFinite(last)||+now-last<6*H)return false;
 const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const local=(x:Date)=>{const p=Object.fromEntries(fmt.formatToParts(x).map(v=>[v.type,v.value]));return {day:p.year+"-"+p.month+"-"+p.day,minute:Number(p.hour)*60+Number(p.minute)};};
 const t=local(now),p=local(new Date(last)),d=Date.parse(t.day+"T00:00:00Z"),dow=new Date(d).getUTCDay();
 const monday=d-((dow+6)%7)*D;
 const friday=new Date(monday-3*D).toISOString().slice(0,10);
 const series=Array.isArray(prev?.value?.series)?prev.value.series:[];
 for(const [offset,minute,ids] of [[2,600,["NFCI","ANFCI"]],[3,720,["NFCI","ANFCI","STLFSI4"]]] as [number,number,string[]][]){
  const checkpoint=new Date(monday+offset*D).toISOString().slice(0,10);
  if((t.day>checkpoint||t.day===checkpoint&&t.minute>=minute)&&(p.day<checkpoint||p.day===checkpoint&&p.minute<minute)&&ids.some(id=>(series.find((r:any)=>r.id===id)?.latest?.date??"")<friday))return true;
 }
 return false;
}
const hours:Record<Source,number>={tic:24,tff:24,fedPolicy:6,fedSpeech:6,financialStress:24,secPress:6,secSuspensions:6};
const safeClock=(v:any,now:Date)=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=+now+60000?v:null;
export async function collectKeylessMacro(cache:any,transport:typeof fetch,now:Date,secAgent?:string,onlyStress=false){
 const store={...(cache.keylessMacro?.version===1?cache.keylessMacro.sources:{})},statuses:Record<string,string>={};
 const results=await Promise.all((onlyStress?["financialStress"] as Source[]:Object.keys(MACRO_KEYLESS_URLS) as Source[]).map(async id=>{
 const prev=store[id]??{},isSec=id==="secPress"||id==="secSuspensions";if(isSec&&(!secAgent||!/@/.test(secAgent)||secAgent.length>=200))return {id,status:"CONTACT_REQUIRED",next:{...prev,status:"CONTACT_REQUIRED"}};const last=safeClock(prev.attemptedAt,now);if(last&&+now-Date.parse(last)<hours[id]*H&&!(id==="financialStress"&&stressReleaseRefreshDue(prev,now))||Number.isFinite(Date.parse(prev.blockedUntil))&&Date.parse(prev.blockedUntil)>+now&&Date.parse(prev.blockedUntil)<=+now+7*D)return {id,status:"COOLDOWN",next:null};
 let next:any={...prev,attemptedAt:now.toISOString(),status:"FAILED",blockedUntil:null};
 try{const body=await boundedText(id==="tff"?tffUrl():id==="financialStress"?stressUrl(now):new URL(MACRO_KEYLESS_URLS[id]),transport,{Accept:id==="tff"?"application/json":id==="tic"?"text/plain":id==="financialStress"?"text/csv":"application/rss+xml, application/xml, text/xml","User-Agent":isSec?secAgent!:"Pareto research (+https://github.com/clydigital/pareto)"},id==="tff"?1800000:400000,undefined,10000);
 const value=id==="tic"?parseTic(body,now):id==="tff"?parseTff(JSON.parse(body),now):id==="financialStress"?parseFinancialStress(body,now):parseFed(body,now,isSec?"sec":"fed");
 next={...next,value,successAt:now.toISOString(),status:Array.isArray(value)&&!value.length?"EMPTY":"UPDATED"};
 }catch(e){const code=e instanceof Error?e.message:"";next.status=/^(?:TFF_(?:ENVELOPE|IDENTITY|VALUES)|STRESS_(?:SCHEMA|DATE|VALUE))$/.test(code)?code:officialFailure(e);if(e instanceof OfficialSourceError&&[401,403,429].includes(e.httpStatus??0))next.blockedUntil=new Date(+now+D).toISOString();}
 return {id,status:next.status,next};}));
 for(const {id,status,next} of results){statuses[id]=status;if(!next)continue;const candidate={...store,[id]:next};if(Buffer.byteLength(JSON.stringify({...cache,keylessMacro:{version:1,sources:candidate}}))>6900000){statuses[id]="CACHE_CAPACITY";continue;}store[id]=next;}
 return {cache:{...cache,keylessMacro:{version:1,sources:store}},statuses};
}
export function readKeylessMacro(cache:any,now:Date){
 const store=cache?.keylessMacro?.version===1?cache.keylessMacro.sources:{};
 return Object.fromEntries((Object.keys(MACRO_KEYLESS_URLS) as Source[]).map(id=>{const p=store?.[id],successAt=safeClock(p?.successAt,now),maxAge=id==="tic"?45*D:id==="tff"||id==="financialStress"?10*D:24*H;return [id,{status:!p?"UNAVAILABLE":successAt&&+now-Date.parse(successAt)>maxAge?"STALE":p.status,attemptedAt:safeClock(p?.attemptedAt,now),successAt,sourceUrl:MACRO_KEYLESS_URLS[id],value:successAt&&+now-Date.parse(successAt)<=maxAge?p.value??null:null}];}));
}
