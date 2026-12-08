import {boundedText,officialFailure} from "./official-sources.ts";
import {calculateEmaBand,EMA_PERIODS,EMA_WIDTHS} from "../core/ema-sd-levels.ts";
import {stochRsi} from "../core/stoch-rsi.ts";
// Official ECB daily observations, not broker closes. No trading, Quant, or equity-history promotion.
export const ECB_FX_URL="https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY+GBP+CHF+AUD+CAD+MYR.EUR.SP00.A";
const codes=["USD","JPY","GBP","CHF","AUD","CAD","MYR"] as const;
const pairs=[["EURUSD","EUR","USD"],["USDJPY","USD","JPY"],["GBPUSD","GBP","USD"],["USDCHF","USD","CHF"],["AUDUSD","AUD","USD"],["USDCAD","USD","CAD"],["USDMYR","USD","MYR"],["EURJPY","EUR","JPY"]] as const;
type Point={date:string;rates:number[]};
const day=(t:number)=>new Date(t).toISOString().slice(0,10);
const valid=(s:string)=>/^20\d{2}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&day(Date.parse(s))===s;
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const D=86400000;
// TARGET recurring closures, including Easter holidays, not the NYSE calendar.
function targetDay(s:string){
 const d=new Date(s+"T00:00:00Z"),w=d.getUTCDay(),y=d.getUTCFullYear();
 if(w===0||w===6||["01-01","05-01","12-25","12-26"].includes(s.slice(5)))return false;
 const a=y%19,b=Math.floor(y/100),c=y%100,h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
 const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7,m=Math.floor((a+11*h+22*l)/451),e=h+l-7*m+114;
 const easter=Date.UTC(y,Math.floor(e/31)-1,e%31+1);
 return +d!==easter-2*D&&+d!==easter+D;
}
export function expectedEcbReference(now:Date){
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(now).map(p=>[p.type,p.value]));
 let t=Date.parse(parts.year+"-"+parts.month+"-"+parts.day+"T00:00:00Z");
 // One-hour publication grace after the usual 16:00 Frankfurt release.
 if(Number(parts.hour)<17)t-=D;
 while(!targetDay(day(t)))t-=D;
 return day(t);
}
function csvLine(line:string){const out:string[]=[];let cell="",quoted=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===","&&!quoted){out.push(cell);cell="";}else cell+=c;}if(quoted)throw Error("Malformed CSV");out.push(cell);return out;}
export function parseEcbReference(raw:string,expected:string):Point[]{
 const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
 if(lines.length>15000||lines.length<2)throw Error("Invalid ECB data size");
 const head=csvLine(lines[0]),fields=["FREQ","CURRENCY","CURRENCY_DENOM","EXR_TYPE","EXR_SUFFIX","TIME_PERIOD","OBS_VALUE"].map(k=>head.indexOf(k));
 if(fields.some(i=>i<0))throw Error("Unexpected ECB schema");
 const rows=new Map<string,Map<string,number>>();
 for(const line of lines.slice(1)){
  const cells=csvLine(line),[f,c,den,type,suffix,date,value]=fields.map(i=>cells[i]);
  if(f!=="D"||den!=="EUR"||type!=="SP00"||suffix!=="A"||!(codes as readonly string[]).includes(c)||!valid(date)||!targetDay(date))throw Error("Unexpected ECB series or date");
  if(date>expected)continue;
  const v=Number(value);if(!positive(v))continue;
  const rates=rows.get(date)??new Map<string,number>();if(rates.has(c))throw Error("Duplicate reference observation");rates.set(c,v);rows.set(date,rates);
 }
 return [...rows].filter(([,r])=>codes.every(c=>r.has(c))).map(([date,r])=>({date,rates:codes.map(c=>r.get(c)!)})).sort((a,b)=>a.date.localeCompare(b.date)).slice(-1300);
}
export function parseEcbXml(raw:string,expected:string):Point[]{
 if(/<!DOCTYPE|<!ENTITY/i.test(raw)||!raw.includes("http://www.ecb.int/vocabulary/2002-08-01/eurofxref")||!raw.includes("European Central Bank"))throw Error("Unexpected ECB XML");
 const attr=(s:string,k:string)=>s.match(new RegExp("(?:^|\\s)"+k+"\\s*=\\s*['\"]([^'\"]*)['\"]"))?.[1]??"";
 const seen=new Set<string>(),points:Point[]=[];
 for(const m of raw.matchAll(/<Cube\b([^>]*\btime\s*=\s*['"][^'"]+['"][^>]*)>([\s\S]*?)<\/Cube>/g)){
  const date=attr(m[1],"time");if(!/^(?:1999|20\d{2})-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||day(Date.parse(date))!==date||seen.has(date))throw Error("Invalid ECB XML date");seen.add(date);
  // Full archive starts in 1999. Only validate the fixing calendar and
  // store matched legs inside the six-year rolling history window.
  if(date>expected||date<day(Date.parse(expected)-6*366*D))continue;
  const r=new Map<string,number>();
  for(const c of m[2].matchAll(/<Cube\b([^>]*)\/>/g)){const code=attr(c[1],"currency");if(!(codes as readonly string[]).includes(code))continue;
   const value=Number(attr(c[1],"rate"));if(!positive(value)||r.has(code))throw Error("Invalid ECB XML rate");r.set(code,value);
  }
  if(codes.every(c=>r.has(c))){if(!targetDay(date))throw Error("Unexpected ECB fixing day");points.push({date,rates:codes.map(c=>r.get(c)!)});}
 }
 if(!points.length)throw Error("Empty ECB XML");
 return points.sort((a,b)=>a.date.localeCompare(b.date)).slice(-1300);
}

function readPoints(cache:any,expected:string):Point[]{
 const rows=cache?.ecbReference?.points;if(!Array.isArray(rows)||rows.length>1300)return [];
 const seen=new Set<string>();for(const p of rows){if(!valid(p?.date)||!targetDay(p.date)||p.date>expected||seen.has(p.date)||!Array.isArray(p.rates)||p.rates.length!==codes.length||!p.rates.every(positive))return [];seen.add(p.date);}
 return [...rows].sort((a,b)=>a.date.localeCompare(b.date));
}
function contiguous(rows:Point[],expected:string){
 const map=new Map(rows.map(p=>[p.date,p])),tail:Point[]=[];
 for(let t=Date.parse(expected);tail.length<1300;t-=D){const s=day(t);if(!targetDay(s))continue;const p=map.get(s);if(!p)break;tail.unshift(p);}
 return tail;
}
export function readEcbReference(cache:any,now:Date){
 const expected=expectedEcbReference(now),points=readPoints(cache,expected),asOf=points.at(-1)?.date??null,tail=contiguous(points,expected),current=tail.length>0;
 const rate=(p:Point,c:string)=>c==="EUR"?1:p.rates[codes.indexOf(c as typeof codes[number])];
 const rows=pairs.map(([symbol,base,quote])=>{
  const closes=tail.map(p=>rate(p,quote)/rate(p,base)),last=points.at(-1),price=last?rate(last,quote)/rate(last,base):null;
  const bands=EMA_PERIODS.flatMap((period,i)=>{const b=current?calculateEmaBand(closes,period,EMA_WIDTHS[i]):null;return b?.status==="READY"?[{period,...b}]:[];});
  return {symbol,price,asOf,status:current?"CURRENT_REFERENCE":asOf?"STALE_REFERENCE":"UNAVAILABLE",changePct:closes.length>1?(closes.at(-1)!/closes.at(-2)!-1)*100:null,bands,stochRsiD:current?stochRsi(closes).at(-1)?.d??null:null,sampleCount:tail.length};
 });
 return {source:"ECB euro foreign exchange reference rates; same-day derived crosses; research only",sourceUrl:"https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html",expected,asOf,status:current?"CURRENT_REFERENCE":asOf?"STALE_REFERENCE":"UNAVAILABLE",attemptAt:cache?.ecbReference?.attemptAt??null,route:cache?.ecbReference?.route??null,failure:cache?.ecbReference?.failure??null,rows,coverage:{total:rows.length,current:rows.filter(r=>r.status==="CURRENT_REFERENCE").length,allFour:rows.filter(r=>r.bands.length===4).length}};
}
export async function collectEcbReference(cache:any,transport:typeof fetch,now:Date){
 const expected=expectedEcbReference(now),old=readPoints(cache,expected),previous=readEcbReference(cache,now),last=Date.parse(cache?.ecbReference?.attemptAt??"");
 if(previous.coverage.allFour===pairs.length)return {cache,status:"CURRENT"};
 if(Number.isFinite(last)&&+now-last>=0&&+now-last<6*3600000)return {cache,status:"COOLDOWN"};
 let points=old,status="UNAVAILABLE",failure:string|null=null,route="SDMX_CSV";
 try{
  const start=old.length>=1000?day(Date.parse(old.at(-1)!.date)-14*D):day(+now-5*366*D);
  const url=ECB_FX_URL+"?startPeriod="+start+"&endPeriod="+expected+"&format=csvdata&detail=dataonly";
  const res=await transport(url,{headers:{accept:"text/csv"},redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!res.ok||!res.body)throw Error("ECB unavailable");
  const reader=res.body.getReader(),decoder=new TextDecoder();let raw="",bytes=0;
  try{while(true){const r=await reader.read();if(r.done)break;bytes+=r.value.byteLength;if(bytes>3000000)throw Error("ECB response too large");raw+=decoder.decode(r.value,{stream:true});}raw+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
  const fresh=parseEcbReference(raw,expected);
  if(fresh.length){const merged=new Map(old.map(p=>[p.date,p]));for(const p of fresh)merged.set(p.date,p);points=[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-1300);status=points.at(-1)?.date===expected?"ACQUIRED":"STALE_RETAINED";}
 }catch(e){failure=officialFailure(e);}
 if(points.at(-1)?.date!==expected||contiguous(points,expected).length<1000){
  const full=contiguous(points,expected).length<1000;
  for(const suffix of full?["","-90d"]:["-90d"]){
   const url=new URL("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist"+suffix+".xml");
   try{const fresh=parseEcbXml(await boundedText(url,transport,{accept:"application/xml,text/xml"},12000000,undefined,suffix?12000:25000),expected);const merged=new Map(points.map(p=>[p.date,p]));for(const p of fresh)merged.set(p.date,p);points=[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-1300);route=suffix?"ECB_90D_XML":"ECB_HISTORY_XML";status=points.at(-1)?.date===expected?"ACQUIRED":"STALE_RETAINED";failure=null;if(points.at(-1)?.date===expected&&(!full||contiguous(points,expected).length>=1000||suffix===""))break;}catch(e){failure=officialFailure(e);if(/^HTTP_(401|403|429)$/.test(failure))break;}
  }
 }
 const next={...cache,ecbReference:{version:1,attemptAt:now.toISOString(),points,route,failure}};
 if(Buffer.byteLength(JSON.stringify(next))>4900000)return {cache,status:"CACHE_CAPACITY"};
 return {cache:next,status};
}
