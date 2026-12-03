import {mergeOfficial} from "../core/official-evidence.ts";
import {pathToFileURL} from "node:url";
import {twelveKey} from "../runtime/credentials.ts";
import {portfolioQuotePriority} from "../core/power-stack.ts";
import {readFile,writeFile,rename,unlink,open,lstat} from "node:fs/promises";
import {join,resolve} from "node:path";
import {randomUUID} from "node:crypto";
import {vaultPath} from "../research/private-vault.ts";
import {planRefresh,quotaAvailable,type Attempt,type Inputs,type Job} from "./refresh-plan.ts";
import {fetchCompassQuote,parseCompassQuote,type CompassId} from "../collectors/compass-quotes.ts";
import {fetchTwelveQuote,parseTwelveQuote,type QuoteSymbol} from "../collectors/twelve-data-quote.ts";
import {fetchTwelveHistory,parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {fetchFourHour,readFourHour} from "../collectors/four-hour.ts";
import {fetchTreasuryRates} from "../collectors/treasury-rates.ts";
import {parseNominal} from "../core/macro-conditions.ts";
import {readModel} from "../web/read-model.ts";
const names={compass:"compass-quotes.json",quotes:"quotes.json",history:"etf-history.json",fourhour:"four-hour.json",macro:"macro.json",calendar:"calendar.json"} as const;
export async function loadObject(dir:string,name:string,limit=50_000_000):Promise<Record<string,unknown>>{
 const path=join(dir,name);
 try{const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size>limit)throw Error("Invalid vault file");const r=JSON.parse(await readFile(path,"utf8"));if(!r||typeof r!=="object"||Array.isArray(r))throw Error("Invalid vault object");return r;}
 catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return {};throw Error("Private input unreadable: "+name);}
}
export async function loadInputs(dir:string):Promise<Inputs>{const out={} as Inputs;for(const k of Object.keys(names) as (keyof Inputs)[])out[k]=await loadObject(dir,names[k]);return out;}
async function atomic(dir:string,name:string,value:unknown){const tmp=join(dir,".refresh-"+randomUUID());try{await writeFile(tmp,JSON.stringify(value),{mode:0o600,flag:"wx"});await rename(tmp,join(dir,name));}finally{await unlink(tmp).catch(()=>{});}}
function ledger(raw:Record<string,unknown>,now:Date):Attempt[]{
 if(Object.keys(raw).length===0)return [];
 if(!Array.isArray(raw.attempts)||raw.attempts.length>5000)throw Error("Quota ledger invalid");
 const a=raw.attempts as Attempt[];
 if(a.some(x=>!x||!Number.isFinite(x.at)||!["FMP","Twelve Data"].includes(x.provider)||typeof x.key!=="string"))throw Error("Quota ledger invalid");
 return a.filter(x=>x.at>+now-86400000);
}
export async function refresh(dir:string,keys:Partial<Record<Job["provider"],string>>,transport:typeof fetch,clock=()=>new Date()){
 const handle=await open(join(dir,".refresh-lock"),"wx",0o600);
 try{
 const input=await loadInputs(dir),start=clock(),attempts=ledger(await loadObject(dir,"quota-ledger.json",1000000),start),portfolio=await loadObject(dir,"portfolio.json",2_000_000),plan=planRefresh(input,attempts,start,portfolioQuotePriority(portfolio,start));
 const results:{key:string;status:string}[]=[],blocked=new Set<string>();
 const budgeted:typeof fetch=async(url,init)=>{
 const res=await transport(url,init);
 if(res.status===429||res.status===403){const host=new URL(String(url)).hostname;blocked.add(host.includes("twelvedata")?"Twelve Data":"FMP");}
 return res;
 };
 for(const job of plan){
 const now=clock(),key=keys[job.provider];
 if(!key){results.push({key:job.key,status:"NO_CREDENTIAL"});continue;}
 if(blocked.has(job.provider)||!quotaAvailable(attempts,job.provider,now)){results.push({key:job.key,status:"DEFERRED_QUOTA"});continue;}
 // Persist the charge before network I/O, including errors and crashes.
 attempts.push({at:+now,provider:job.provider,key:job.key});await atomic(dir,"quota-ledger.json",{attempts});
 try{
 if(job.lane==="compass"){
 const id=job.symbol as CompassId,next=await fetchCompassQuote(id,key,budgeted,clock),n=clock(),q=parseCompassQuote(id,next,n),old=parseCompassQuote(id,input.compass[id],n);
 if(old.observedAt&&q.observedAt!<old.observedAt){results.push({key:job.key,status:"RETAINED_NEWER"});continue;}
 input.compass[id]=next;await atomic(dir,names.compass,input.compass);
 // SMH is one acquisition shared by compass and ETF quote view.
 if(id==="SEMIS"){input.quotes.SMH=next;await atomic(dir,names.quotes,input.quotes);}
 }else if(job.lane==="quote"){
 const s=job.symbol as QuoteSymbol,next=await fetchTwelveQuote(s,key,budgeted,clock),n=clock(),q=parseTwelveQuote(s,next.payload,new Date(next.retrievedAt),n),raw=input.quotes[s] as {payload?:unknown;retrievedAt?:string}|undefined,old=raw?parseTwelveQuote(s,raw.payload,new Date(raw.retrievedAt??""),n):null;
 if(old&&q&&q.observedAt<old.observedAt){results.push({key:job.key,status:"RETAINED_NEWER"});continue;}
 input.quotes[s]=next;await atomic(dir,names.quotes,input.quotes);
 }else if(job.lane==="history"){
 const s=job.symbol as PilotEtf,next=await fetchTwelveHistory(s,key,budgeted,1500,clock),n=clock(),h=parseTwelveHistory(s,next,n);
 let old=null;try{old=parseTwelveHistory(s,input.history[s],n);}catch{}
 if(h.status!=="CURRENT"||old&&(old.asOf>h.asOf||old.bars.length>h.bars.length)){results.push({key:job.key,status:"RETAINED_OR_INCOMPLETE"});continue;}
 input.history[s]=next;await atomic(dir,names.history,input.history);
 }else if(job.lane==="fourhour"){
 const s=job.symbol,next=await fetchFourHour(s,key,budgeted,clock),n=clock(),q=readFourHour(s,next,n),old=readFourHour(s,input.fourhour[s],n);
 if(old.asOf&&q.asOf&&old.asOf>q.asOf){results.push({key:job.key,status:"RETAINED_NEWER"});continue;}
 input.fourhour[s]=next;await atomic(dir,names.fourhour,input.fourhour);
 }else{
 const next=await fetchTreasuryRates(key,budgeted,clock),n=clock(),q=parseNominal(next,n)!,old=parseNominal(input.macro.nominal,n);
 if(old?.rows.at(-1)&&old.rows.at(-1)!.date>q.rows.at(-1)!.date){results.push({key:job.key,status:"RETAINED_NEWER"});continue;}
 const merged=new Map((old?.rows??[]).map(r=>[r.date,r]));for(const r of q.rows)merged.set(r.date,r);
 input.macro.nominal={...next,payload:[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-1000)};await atomic(dir,names.macro,input.macro);
 }
 results.push({key:job.key,status:"ACQUIRED"});
 }catch{results.push({key:job.key,status:"UNAVAILABLE"});}
 }
 const end=clock(),official=mergeOfficial(input.macro,input.calendar,{},await loadObject(dir,"official-cache.json",2000000),end),model=readModel(input.history,end,input.quotes,{},input.compass,input.fourhour,official.macro,official.calendar);
 // Evidence handoff is explicitly measured, no automatic GPT judgment or fabricated citations.
 const evidence={version:1,generatedAt:end.toISOString(),expectedSession:model.expectedSession,compassQuotes:model.compassQuotes,technicalChanges:model.technicalChanges,macro:model.macro,calendar:model.calendar,positioning:official.positioning,sourceChanges:official.changes,officialFilingLeads:official.intelligence.records,radar:model.radar,rows:model.rows.map(r=>({symbol:r.symbol,quote:r.quote,session:r.session,status:r.status,sourceUrl:r.sourceUrl,returns:r.returns,momentum:r.momentum,ema:r.scan?.observations??[]})),limitations:["Source adjustment and chart parity unverified","No external news or creator research included","Qualitative market biases require separate source-verified GPT research"]};
 await atomic(dir,"research-evidence.json",evidence);
 const receipt={version:1,startedAt:start.toISOString(),finishedAt:end.toISOString(),status:results.every(r=>r.status==="ACQUIRED")?"COMPLETE":"PARTIAL",due:plan.length,results,coverage:{history:model.coverage,quotes:model.quoteCoverage,compass:model.compassQuoteCoverage,technical:model.technicalChanges.coverage,macro:model.macro.coverage},research:"EVIDENCE_READY_NOT_ASSESSED"};
 await atomic(dir,"refresh-receipt.json",receipt);return receipt;
 }finally{await handle.close();await unlink(join(dir,".refresh-lock"));}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 if(process.env.PARETO_REFRESH_MODE!=="collect")console.log(JSON.stringify({mode:"plan",network:false,writes:false,lanes:["compass","quote","history","fourhour","macro"],research:"measured evidence export only"}));
 else{
 if(process.env.PARETO_REFRESH_APPROVED!=="yes"||process.env.PARETO_SHARED_QUOTA_CONFIRMED!=="yes")throw Error("Explicit provider and shared quota approval required");
 const dir=await vaultPath(process.env.PARETO_MARKET_VAULT??"");
 const keys={"Twelve Data":twelveKey(),FMP:process.env.FMP_API_KEY};
 if(!Object.values(keys).some(Boolean))throw Error("Authorized credentials unavailable");
 const r=await refresh(dir,keys,fetch);console.log(JSON.stringify(r));if(r.status!=="COMPLETE")process.exitCode=1;
 }
}
