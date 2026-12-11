import {boundedText,officialFailure} from "./official-sources.ts";
import {BULK_SYMBOLS} from "./massive-bulk-market.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
const D=86400000;
const date=(x:unknown):x is string=>typeof x==="string"&&/^20\d{2}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
const num=(x:unknown)=>typeof x==="number"?x:typeof x==="string"&&x.trim()?Number(x):NaN;
const nonnegative=(x:number)=>Number.isFinite(x)&&x>=0;
const tickers=new Set(BULK_SYMBOLS);
const median=(v:number[])=>{const a=[...v].sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;};
export const FINRA_HOME="https://www.finra.org/finra-data/browse-catalog/short-sale-volume-data";
export const OPENROUTER_URL="https://openrouter.ai/api/v1/models";
export const HF_URL="https://huggingface.co/api/models?sort=downloads&direction=-1&limit=30";
export const BOC_URL="https://www.bankofcanada.ca/valet/observations/FXUSDCAD,FXJPYCAD,FXEURCAD/json?recent=10";
// Public-file schema reference: LuxAlgo/market-trackers/docs/sources/finra-shortvol.md.
// Independent implementation, including fractional shares, exact dates and no exchange-wide short-interest inference.
export function parseFinraVolume(raw:string,session:string){
 if(!date(session))throw Error("Invalid session");
 const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
 if(lines.length<2||lines.length>50000||lines[0]!=="Date|Symbol|ShortVolume|ShortExemptVolume|TotalVolume|Market")throw Error("Invalid FINRA header");
 const rows:any[]=[],seen=new Set<string>(),stamp=session.replaceAll("-","");let count=0,trailer:number|null=null;
 for(const line of lines.slice(1)){
  if(!line.trim())continue;
  if(/^\d+$/.test(line.trim())){if(trailer!==null)throw Error("Duplicate trailer");trailer=Number(line);continue;}
  const [d,s,short,exempt,total,market,...rest]=line.split("|");
  if(trailer!==null||rest.length||d!==stamp||!s||!market||seen.has(s))throw Error("Invalid FINRA identity");
  const v=num(short),e=num(exempt),t=num(total);
  if(![v,e,t].every(nonnegative)||v>t+0.00001||e>v+0.00001)throw Error("Invalid FINRA volume");
  seen.add(s);count++;
  if(tickers.has(s))rows.push({symbol:s,shortVolume:v,shortExemptVolume:e,totalVolume:t,shortPct:t>0?100*v/t:null,reportedMarket:market});
 }
 if(trailer!==null&&trailer!==count||!rows.length)throw Error("Incomplete FINRA file");
 return {session,sourceUrl:"https://cdn.finra.org/equity/regsho/daily/CNMSshvol"+stamp+".txt",rows:rows.sort((a,b)=>a.symbol.localeCompare(b.symbol)),count,scope:"FINRA_REPORTED_OFF_EXCHANGE_VOLUME_ONLY"};
}
export function parseOpenRouter(raw:any,now:Date){
 if(!Array.isArray(raw?.data)||!raw.data.length||raw.data.length>4000)throw Error("Invalid model catalog");
 const seen=new Set<string>(),paid:any[]=[];let free=0;
 for(const m of raw.data){
  if(typeof m?.id!=="string"||m.id.length>220||seen.has(m.id))throw Error("Invalid catalog identity");seen.add(m.id);
  if(!m.architecture?.input_modalities?.includes("text")||!m.architecture?.output_modalities?.includes("text")||!m.pricing)continue;
  const i=num(m.pricing.prompt),o=num(m.pricing.completion),context=num(m.context_length);
  if(!nonnegative(i)||!nonnegative(o)||!Number.isFinite(context)||context<=0)continue;
  if(i===0&&o===0){free++;continue;}
  paid.push({id:m.id,inputPerMillion:i*1e6,outputPerMillion:o*1e6,context});
 }
 if(!paid.length)throw Error("No valid text-model pricing");
 return {asOf:now.toISOString(),paidTextModels:paid.length,freeTextModels:free,medianInputUsdPerMillion:median(paid.map(m=>m.inputPerMillion)),medianOutputUsdPerMillion:median(paid.map(m=>m.outputPerMillion)),medianContext:median(paid.map(m=>m.context)),basis:"CHANGING_CATALOG_UNWEIGHTED_LIST_PRICE_NOT_USAGE"};
}
export function parseHuggingFace(raw:any,now:Date){
 if(!Array.isArray(raw)||!raw.length||raw.length>30)throw Error("Invalid model metadata");
 const seen=new Set<string>(),rows=raw.map(m=>{
  if(typeof m?.id!=="string"||m.id.length>220||seen.has(m.id)||m.private!==false||!Number.isSafeInteger(m.downloads)||m.downloads<0||!Number.isSafeInteger(m.likes)||m.likes<0)throw Error("Invalid model metadata");
  seen.add(m.id);return {id:m.id,downloads:m.downloads,likes:m.likes,pipeline:typeof m.pipeline_tag==="string"?m.pipeline_tag.slice(0,80):null};
 });
 return {asOf:now.toISOString(),rows,basis:"HUB_REPORTED_DOWNLOAD_COUNTS_NOT_INFERENCE_OR_GLOBAL_SHARE"};
}
export function parseBoc(raw:any,now:Date){
 const codes=["FXUSDCAD","FXJPYCAD","FXEURCAD"];
 if(!Array.isArray(raw?.observations)||raw.observations.length>10||codes.some(c=>!raw.seriesDetail?.[c]?.description?.includes("Canadian dollars")))throw Error("Invalid Valet identity");
 const seen=new Set<string>(),rows=raw.observations.map((r:any)=>{
  if(!date(r.d)||Date.parse(r.d)>+now||seen.has(r.d))throw Error("Invalid Valet date");seen.add(r.d);
  const [usd,jpy,eur]=codes.map(c=>num(r[c]?.v));if(![usd,jpy,eur].every(v=>Number.isFinite(v)&&v>0))throw Error("Invalid Valet values");
  return {date:r.d,usdCad:usd,jpyCad:jpy,eurCad:eur,usdJpy:usd/jpy,eurUsd:eur/usd};
 }).sort((a:any,b:any)=>a.date.localeCompare(b.date));
 if(!rows.length)throw Error("Empty Valet response");
 return {asOf:rows.at(-1).date,rows,basis:"BANK_OF_CANADA_DAILY_AVERAGE_NOT_BROKER_CLOSE"};
}
const ids=["finra","openrouter","huggingface","boc"] as const;
type Id=typeof ids[number];
const config={finra:{hours:6,url:FINRA_HOME},openrouter:{hours:23,url:OPENROUTER_URL},huggingface:{hours:168,url:HF_URL},boc:{hours:6,url:BOC_URL}};
export async function collectPublicOpportunities(cache:any,transport:typeof fetch,now:Date){
 const store={...(cache?.publicOpportunities??{})},session=expectedHomeEtfSession(now),statuses:Record<string,string>={};
 const due=ids.filter(id=>{
  const old=store[id],age=+now-Date.parse(old?.attemptAt??"");
  if(id==="finra"&&(!session||old?.value?.session===session)){statuses[id]=session?"CURRENT":"SESSION_UNAVAILABLE";return false;}
  if(Number.isFinite(age)&&age>=0&&age<config[id].hours*3600000){statuses[id]="COOLDOWN";return false;}
  return true;
 });
 const results=await Promise.all(due.map(async id=>{
  try{
   const url=id==="finra"?"https://cdn.finra.org/equity/regsho/daily/CNMSshvol"+session!.replaceAll("-","")+".txt":config[id].url;
   const raw=await boundedText(new URL(url),transport,{accept:id==="finra"?"text/plain":"application/json"},id==="openrouter"?6000000:2000000);
   const value=id==="finra"?parseFinraVolume(raw,session!):id==="openrouter"?parseOpenRouter(JSON.parse(raw),now):id==="huggingface"?parseHuggingFace(JSON.parse(raw),now):parseBoc(JSON.parse(raw),now);
   if(id==="boc"&&store[id]?.value?.asOf>value.asOf)throw Error("Regressing observation");
   return {id,value,failure:null};
  }catch(e){return {id,value:null,failure:officialFailure(e)};}
 }));
 for(const {id,value,failure} of results){
  const old=store[id]??{},history=id==="openrouter"&&value?[...(Array.isArray(old.history)?old.history:[]),value].slice(-30):old.history;
  const candidate={...old,attemptAt:now.toISOString(),status:value?"ACQUIRED":"UNAVAILABLE",failure,...(value?{value,acquiredAt:now.toISOString()}:{}),...(history?{history}:{})};
  if(Buffer.byteLength(JSON.stringify({...cache,publicOpportunities:{...store,[id]:candidate}}))>6900000){statuses[id]="CACHE_CAPACITY";continue;}
  store[id]=candidate;statuses[id]=candidate.status;
 }
 return {cache:{...cache,publicOpportunities:store},statuses};
}
export function readPublicOpportunities(cache:any,now:Date){
 const store=cache?.publicOpportunities??{},session=expectedHomeEtfSession(now);
 return Object.fromEntries(ids.map(id=>{
  const r=store[id],v=r?.value,at=r?.acquiredAt,age=+now-Date.parse(at??"");
  const valid=v&&Number.isFinite(age)&&age>=0;
  const status=!valid?"UNAVAILABLE":id==="finra"?(v.session===session?"CURRENT":"DATED"):id==="boc"?(+now-Date.parse(v.asOf)<=5*D?"RECENT_REFERENCE":"DATED"):age<=(id==="huggingface"?7*D:48*3600000)?"RECENT_SNAPSHOT":"DATED";
  return [id,{status,sourceUrl:config[id].url,attemptAt:r?.attemptAt??null,attemptStatus:r?.status??"NOT_RUN",failure:r?.failure??null,value:valid?v:null,...(id==="openrouter"&&valid?{history:r.history??[]}:{} )}];
 }));
}
