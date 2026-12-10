import {boundedText,officialFailure} from "./official-sources.ts";
import type {Point} from "../core/quant-retro.ts";
const groups={daily:["DTWEXBGS","DFEDTARL","DFEDTARU","DGS10","DFII10","DGS3MO"],quarterly:["OPHNFB","ULCNFB"]} as const;
const DAY=86400000;
const valid=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function parseQuantPublic(raw:string,ids:readonly string[],now:Date){
 const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);const head=lines.shift()?.split(",").map(x=>x.replaceAll('"',""))??[];
 if(!["DATE","observation_date"].includes(head[0])||head.length!==ids.length+1||new Set(head.slice(1)).size!==ids.length||ids.some(id=>!head.includes(id))||!lines.length||lines.length>15000)throw Error("QUANT_PUBLIC_SCHEMA");
 const result:Record<string,Point[]>=Object.fromEntries(ids.map(id=>[id,[]]));let prev="";
 for(const line of lines){const c=line.split(",").map(x=>x.trim().replaceAll('"',"")),d=c[0];if(c.length!==head.length||!valid(d)||Date.parse(d)>+now||d<=prev)throw Error("QUANT_PUBLIC_DATE");prev=d;
 for(const id of ids){const v=c[head.indexOf(id)];if(!v||v===".")continue;const n=Number(v);if(!Number.isFinite(n)||Math.abs(n)>100000||(id==="DTWEXBGS"||id==="OPHNFB"||id==="ULCNFB")&&n<=0)throw Error("QUANT_PUBLIC_VALUE");result[id].push({date:d,value:n});}}
 if(ids.some(id=>result[id].length<2))throw Error("QUANT_PUBLIC_EMPTY");
 return result;
}
export async function collectQuantPublic(cache:any,transport:typeof fetch,now:Date){
 const previous=cache?.quantPublic??{},next={...previous},status:Record<string,string>={};
 // One group per admitted official slot. A failed group waits 24h; a usable
 // group waits seven days. No credentials, ICE series, retry fanout or schedule.
 for(const [id,ids] of Object.entries(groups)){
  const p=previous[id],attempt=Date.parse(p?.attemptedAt??""),success=Date.parse(p?.successAt??"");
  if(Number.isFinite(success)&&+now-success<7*DAY||Number.isFinite(attempt)&&+now-attempt<DAY){status[id]="COOLDOWN";continue;}
  const url=new URL("https://fred.stlouisfed.org/graph/fredgraph.csv");url.searchParams.set("id",ids.join(","));url.searchParams.set("cosd","2006-01-01");url.searchParams.set("coed",now.toISOString().slice(0,10));
  try{const text=await boundedText(url,transport,{Accept:"text/csv"},650000,undefined,12000);const series=parseQuantPublic(text,ids,now);
  next[id]={attemptedAt:now.toISOString(),successAt:now.toISOString(),status:"UPDATED",series};status[id]="UPDATED";
  }catch(e){next[id]={...p,attemptedAt:now.toISOString(),status:officialFailure(e)};status[id]=next[id].status;}break;
 }
 const candidate={...cache,quantPublic:next};
 if(Buffer.byteLength(JSON.stringify(candidate))>6900000)return {cache,status:{...status,storage:"SIZE_LIMIT_RETAINED"}};
 return {cache:candidate,status};
}
