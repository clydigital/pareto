import {boundedText} from "./official-sources.ts";
type Job={series:string;transform:string;ref:string;prior:string;date:string;key:string};
export function parseCalendarVintage(job:Job,p:any,now:Date){
 if(p?.units!==job.transform||p.realtime_start!==job.date||p.realtime_end!==job.date||Number(p.output_type)!==1||!Array.isArray(p.observations)||p.observations.length>2)throw Error("Vintage response mismatch");
 const seen=new Set<string>(),observations:{date:string;value:number}[]=[];
 for(const r of p.observations){if(![job.ref,job.prior].includes(r?.date)||seen.has(r.date)||r.realtime_start!==job.date||r.realtime_end!==job.date)throw Error("Vintage identity mismatch");seen.add(r.date);if(r.value===".")continue;if(typeof r.value!=="string"||!r.value.trim()||!Number.isFinite(Number(r.value)))throw Error("Invalid vintage value");observations.push({date:r.date,value:Number(r.value)});}
 return {key:job.key,series:job.series,transform:job.transform,ref:job.ref,date:job.date,retrievedAt:now.toISOString(),observations};
}
export async function fetchCalendarVintage(job:Job,key:string,transport:typeof fetch,now:Date){
 const u=new URL("https://api.stlouisfed.org/fred/series/observations");
 for(const [k,v] of Object.entries({series_id:job.series,api_key:key,file_type:"json",units:job.transform,output_type:"1",realtime_start:job.date,realtime_end:job.date,observation_start:job.prior,observation_end:job.ref,limit:"10"}))u.searchParams.set(k,v);
 return parseCalendarVintage(job,JSON.parse(await boundedText(u,transport,{accept:"application/json"},20000)),now);
}
