// Keyless public endpoints. Owner-private derived discovery only, not trading signals.
const HOUR=3600000, LIMIT=512*1024;
export const SOCIAL_SOURCES={tradestie:"https://tradestie.com/api/v1/apps/reddit",apewisdom:"https://apewisdom.io/api/v1.0/filter/all-stocks/page/1"} as const;
type Provider=keyof typeof SOCIAL_SOURCES;
const symbol=(v:unknown)=>typeof v==="string"&&/^[A-Z][A-Z0-9.\-]{0,11}$/.test(v)?v:null;
const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&/^-?\d+(\.\d+)?$/.test(v)?Number(v):null;
const count=(v:unknown)=>{const n=num(v);return n!==null&&Number.isSafeInteger(n)&&n>=0?n:null;};
type Row={symbol:string;direction?:string;score?:number;comments?:number;attention?:string};
export function parseSocial(provider:Provider,raw:any):Row[]{
 const input=provider==="tradestie"?raw:raw?.current_page===1?raw.results:null;
 if(!Array.isArray(input)||input.length>(provider==="tradestie"?50:100))throw Error("INVALID_SCHEMA");
 const seen=new Set<string>(),out:Row[]=[];
 for(const r of input){const s=symbol(r?.ticker);if(!s||seen.has(s))continue;
 if(provider==="tradestie"){const score=num(r.sentiment_score),comments=count(r.no_of_comments),direction=typeof r.sentiment==="string"?r.sentiment.toUpperCase():"";if(score===null||Math.abs(score)>1||comments===null||!["BULLISH","BEARISH","NEUTRAL"].includes(direction))continue;out.push({symbol:s,direction,score,comments});}
 else{const mentions=count(r.mentions),prior=count(r.mentions_24h_ago),rank=count(r.rank);if(mentions===null||rank===null||rank<1||rank>100)continue;out.push({symbol:s,attention:prior===null?"UNCOMPARED":mentions>prior?"RISING":mentions<prior?"FALLING":"UNCHANGED"});}
 seen.add(s);
 }
 if(input.length&&!out.length)throw Error("INVALID_ROWS");return out;
}
async function bounded(r:Response){if(!r.body||Number(r.headers.get("content-length"))>LIMIT)throw Error("SIZE");const reader=r.body.getReader(),dec=new TextDecoder();let bytes=0,s="";try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.byteLength;if(bytes>LIMIT)throw Error("SIZE");s+=dec.decode(x.value,{stream:true});}return JSON.parse(s+dec.decode());}finally{await reader.cancel().catch(()=>{});}}
const clock=(v:unknown,now:Date)=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=+now+60000?v:null;
function validRetained(provider:Provider,rows:any):Row[]{if(!Array.isArray(rows))return [];return rows.slice(0,provider==="tradestie"?50:100).flatMap(r=>{const s=symbol(r?.symbol);if(!s)return [];if(provider==="apewisdom")return ["RISING","FALLING","UNCHANGED","UNCOMPARED"].includes(r.attention)?[{symbol:s,attention:r.attention}]:[];const score=num(r.score),comments=count(r.comments);return score!==null&&Math.abs(score)<=1&&comments!==null&&["BULLISH","BEARISH","NEUTRAL"].includes(r.direction)?[{symbol:s,score,comments,direction:r.direction}]:[];});}
export async function collectKeylessSocial(cache:any,transport:typeof fetch,now:Date){
 const previous=cache.keylessSocial??{},next:any={version:1},statuses:Record<string,string>={};
 for(const provider of Object.keys(SOCIAL_SOURCES) as Provider[]){
  const prev=previous[provider]??{},attempt=clock(prev.attemptedAt,now),success=clock(prev.successAt,now);
  const rows=success&&+now-Date.parse(success)<=24*HOUR?validRetained(provider,prev.rows):[];
  if(attempt&&+now-Date.parse(attempt)<6*HOUR||typeof prev.blockedUntil==="string"&&Date.parse(prev.blockedUntil)>+now&&Date.parse(prev.blockedUntil)<=+now+7*24*HOUR){next[provider]={status:prev.status,attemptedAt:attempt,successAt:success,blockedUntil:prev.blockedUntil??null,rows};statuses[provider]="COOLDOWN";continue;}
  let status="FAILED",fresh=rows,successAt=success,blockedUntil:string|null=null;
  try{const r=await transport(SOCIAL_SOURCES[provider],{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(8000)});
   if(r.status===429||r.status===401||r.status===403){status=r.status===429?"RATE_LIMITED":"ACCESS_DENIED";const retry=r.headers.get("retry-after"),seconds=retry&&/^\d+$/.test(retry)?Number(retry):0;blockedUntil=new Date(+now+Math.min(7*24*HOUR,Math.max(24*HOUR,seconds*1000,retry?Date.parse(retry)-+now||0:0))).toISOString();}
   else if(r.ok){fresh=parseSocial(provider,await bounded(r));successAt=now.toISOString();status=fresh.length?"UPDATED":"EMPTY";}
   else status="HTTP_FAILED";
  }catch(e){const name=e instanceof Error?e.name:"",message=e instanceof Error?e.message:"";status=name==="TimeoutError"||name==="AbortError"?"TIMEOUT":["INVALID_SCHEMA","INVALID_ROWS","SIZE"].includes(message)?message:"NETWORK_OR_PARSE_FAILED";}
  next[provider]={status,attemptedAt:now.toISOString(),successAt,blockedUntil,rows:fresh};statuses[provider]=status;
 }
 const candidate={...cache,keylessSocial:next};return Buffer.byteLength(JSON.stringify(candidate))<=4800000?{cache:candidate,statuses}:{cache,statuses:{tradestie:"SIZE_LIMIT",apewisdom:"SIZE_LIMIT"}};
}
export function readKeylessSocial(cache:any,now:Date){
 const data=cache?.keylessSocial;return Object.fromEntries((Object.keys(SOCIAL_SOURCES) as Provider[]).map(p=>{const v=data?.version===1?data[p]:null,s=clock(v?.successAt,now),fresh=s!==null&&+now-Date.parse(s)<=24*HOUR;return [p,{status:!v?"UNAVAILABLE":!fresh&&s?"STALE":v.status,attemptedAt:clock(v?.attemptedAt,now),successAt:s,sourceObservedAt:null,sourceUrl:p==="tradestie"?"https://tradestie.com/apps/reddit/api/":"https://apewisdom.io/api/",rows:fresh?validRetained(p,v.rows):[]}];}));
}
