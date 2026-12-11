// Owner-authorized, noncommercial diagnostic only. No raw data, account
// details, price-derived signals, API URLs, artifacts or persistent writes.
const symbols=["5347.KLSE","6742.KLSE","5141.KLSE"] as const;
const day=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
const numeric=(x:unknown)=>typeof x==="number"||typeof x==="string"&&x.trim()?Number(x):NaN;
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
export function remainingDaily(raw:unknown,now:Date){
 const u=obj(raw),used=numeric(u.apiRequests),limit=numeric(u.dailyRateLimit),today=now.toISOString().slice(0,10);
 if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(limit)||limit<1)return null;
 // Without a last-use date, subtract the reported count rather than reset it.
 // A missing date can never increase remaining capacity relative to the count.
 const date=u.apiRequestsDate;
 if(date===null||date===undefined||date==="")return Math.max(0,Math.min(20,limit)-used);
 if(!day(date)||String(date)>today)return null;
 return Math.max(0,Math.min(20,limit)-(date===today?used:0));
}
export function inspectBursaHistory(raw:unknown,from:string,to:string){
 if(!Array.isArray(raw)||!raw.length||raw.length>370)return "INVALID_RESPONSE";
 const seen=new Set<string>();let previous="";
 for(const x of raw){
  const r=obj(x),d=r.date;
  if(!day(d)||typeof d!=="string"||d<from||d>to||seen.has(d)||d<=previous)return "INVALID_RESPONSE";
  const p=[r.open,r.high,r.low,r.close,r.adjusted_close];
  if(!p.every(v=>typeof v==="number"&&Number.isFinite(v)&&v>0)||typeof r.volume!=="number"||!Number.isFinite(r.volume)||r.volume<0)return "INVALID_RESPONSE";
  const [o,h,l,c]=p as number[];
  if(l>Math.min(o,c)||h<Math.max(o,c)||h<l)return "INVALID_RESPONSE";
  previous=d;seen.add(d);
 }
 // 3x sample threshold only; this is not actual EMA convergence or freshness.
 return raw.length>=150?"HISTORY_DEPTH_D20_D50_CANDIDATE":raw.length>=60?"HISTORY_DEPTH_D20_CANDIDATE":"SHORT_HISTORY";
}
export async function probeEodhd(env:NodeJS.ProcessEnv,transport:typeof fetch,now=new Date(),accept?:(symbol:string,raw:unknown)=>void){
 const key=env.EODHD_API_KEY?.trim(),checks:{name:string;status:string}[]=[];
 if(!key)return [{name:"EODHD",status:"NO_CREDENTIAL"}];
 if(env.PARETO_PILOT_APPROVED!=="yes")return [{name:"EODHD",status:"NOT_APPROVED"}];
 async function get(path:string,params:Record<string,string>={}){
  const u=new URL("https://eodhd.com/api/"+path);
  u.searchParams.set("api_token",key!);u.searchParams.set("fmt","json");
  for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
  try{
   const r=await transport(u,{redirect:"error",signal:AbortSignal.timeout(15000),headers:{accept:"application/json"}});
   if(!r.ok){await r.body?.cancel().catch(()=>{});return {status:r.status===401?"AUTH_REJECTED":r.status===403?"ENTITLEMENT_DENIED":r.status===429?"RATE_LIMIT":"HTTP_UNAVAILABLE",data:null};}
   const reader=r.body?.getReader();if(!reader)return {status:"INVALID_RESPONSE",data:null};
   let bytes=0,body="";const decoder=new TextDecoder();
   try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>512000)return {status:"INVALID_RESPONSE",data:null};body+=decoder.decode(part.value,{stream:true});}return {status:"READABLE",data:JSON.parse(body+decoder.decode())};}
   finally{await reader.cancel().catch(()=>{});}
  }catch{return {status:"UNAVAILABLE",data:null};}
 }
 const u=await get("user"),left=remainingDaily(u.data,now);
 if(u.status!=="READABLE"||left===null)return [{name:"EODHD account",status:u.status==="READABLE"?"QUOTA_UNVERIFIED":u.status}];
 checks.push({name:"EODHD account",status:left>=8?"AUTHENTICATED_BUDGET_OK":"AUTHENTICATED_BUDGET_LOW"});
 if(left<8)return checks; // preserve >=5 ordinary daily credits, never use bonus
 // End at previous MYT calendar day, no current incomplete daily candle.
 const local=new Date(+now+8*3600000),end=new Date(+local-86400000),to=end.toISOString().slice(0,10),from=new Date(+end-364*86400000).toISOString().slice(0,10);
 for(const symbol of symbols){
  const r=await get("eod/"+symbol,{from,to,period:"d",order:"a"});
  const status=r.status==="READABLE"?inspectBursaHistory(r.data,from,to):r.status;
  checks.push({name:symbol,status});
  if(!["HISTORY_DEPTH_D20_D50_CANDIDATE","HISTORY_DEPTH_D20_CANDIDATE","SHORT_HISTORY"].includes(status))break;
  if(accept)accept(symbol,r.data);
  // Optional diagnostic calculation: report qualification categories, not prices,
  // bands, oscillator values, underlying history or account details.
  if(env.PARETO_EODHD_TECHNICAL_PROBE==="yes"){
   const {bursaPersonalHistory}=await import("../collectors/eodhd-bursa-personal.ts");
   const x=bursaPersonalHistory(symbol,r.data,now);
   checks.push({name:symbol+" technical",status:!x?"HISTORY_VALIDATION_FAILED":x.ageDays>6?"AGED_HISTORY":x.frames[0].bands[1].warmup==="READY"?"D20_D50_WARMUP_READY_CALENDAR_UNVERIFIED":x.frames[0].bands[0].warmup==="READY"?"D20_READY_D50_SHORT_CALENDAR_UNVERIFIED":"SHORT_WARMUP_CALENDAR_UNVERIFIED"});
  }
 }
 return checks;
}
