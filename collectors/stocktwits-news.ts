// Licensed news discovery only; no article bodies, posts, credentials or raw responses retained.
export const STOCKTWITS_NEWS_URL="https://api-gw-prd.stocktwits.com/api-middleware/external/news/full-articles";
const HOUR=3600000, MAX_BYTES=8*1024*1024, MAX_ROWS=40;
const date=(v:unknown,now:Date)=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=+now+60000?new Date(v).toISOString():null;
function safeUrl(v:unknown){
 if(typeof v!=="string"||v.length>600)return null;
 try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&["stocktwits.com","www.stocktwits.com"].includes(u.hostname)&&u.pathname.startsWith("/news-articles/")?u.origin+u.pathname:null;}catch{return null;}
}
type NewsRow={id:string;url:string;title:string;publishedAt:string|null;retrievedAt:string};
export function parseStocktwitsNews(raw:any,now:Date):NewsRow[]{
 if(raw?.version!=="https://jsonfeed.org/version/1.1"||!Array.isArray(raw.items))throw Error("INVALID_FEED");
 const rows:NewsRow[]=[],ids=new Set<string>(),urls=new Set<string>();
 for(const item of raw.items.slice(0,250)){
  const url=safeUrl(item?.url),id=item?.id,title=item?.title;
  if(!url||typeof id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(id)||typeof title!=="string"||!title.trim()||title.length>500||ids.has(id)||urls.has(url))continue;
  ids.add(id);urls.add(url);
  rows.push({id,url,title:title.trim(),publishedAt:date(item.date_published,now),retrievedAt:now.toISOString()});
 }
 if(raw.items.length&&!rows.length)throw Error("INVALID_ITEMS");
 return rows.slice(0,MAX_ROWS);
}
function retained(cache:any,now:Date):NewsRow[]{
 const rows=cache?.stocktwitsNews?.rows;
 if(!Array.isArray(rows))return [];
 return rows.filter((x:any)=>x&&safeUrl(x.url)===x.url&&typeof x.title==="string"&&x.title.length<=500&&typeof x.id==="string"&&date(x.retrievedAt,now)&&+now-Date.parse(x.retrievedAt)<=72*HOUR).slice(0,MAX_ROWS).map((x:any)=>({id:x.id,url:x.url,title:x.title,publishedAt:date(x.publishedAt,now),retrievedAt:date(x.retrievedAt,now)!}));
}
async function boundedJson(r:Response){
 const len=Number(r.headers.get("content-length"));if(len>MAX_BYTES||!r.body)throw Error("SIZE_LIMIT");
 const reader=r.body.getReader(),decoder=new TextDecoder();let bytes=0,body="";
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BYTES)throw Error("SIZE_LIMIT");body+=decoder.decode(value,{stream:true});}return JSON.parse(body+decoder.decode());}
 finally{await reader.cancel().catch(()=>{});}
}
export async function collectStocktwitsNews(cache:any,env:Record<string,string|undefined>,transport:typeof fetch,now:Date){
 // The owner must confirm API entitlement and private metadata retention separately.
 if(env.PARETO_STOCKTWITS_NEWS_APPROVED!=="yes"){
  const {stocktwitsNews:_,...rest}=cache;return {cache:rest,status:"NOT_APPROVED"};
 }
 if(!env.STOCKTWITS_API_USERNAME||!env.STOCKTWITS_API_PASSWORD)return {cache,status:"ACCESS_REQUIRED"};
 const prev=cache.stocktwitsNews??{},last=date(prev.attemptedAt,now);
 if(last&&+now-Date.parse(last)<6*HOUR)return {cache,status:"COOLDOWN"};
 const until=date(prev.blockedUntil,new Date(+now+7*24*HOUR));if(until&&Date.parse(until)>+now)return {cache,status:"COOLDOWN"};
 const rows=retained(cache,now);
 let status="FAILED",next=rows,success=date(prev.successAt,now),blockedUntil:string|null=null;
 try{
  const auth=Buffer.from(env.STOCKTWITS_API_USERNAME+":"+env.STOCKTWITS_API_PASSWORD,"utf8").toString("base64");
  const r=await transport(STOCKTWITS_NEWS_URL,{method:"GET",headers:{Authorization:"Basic "+auth,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
  if(r.status===401||r.status===403){status="ACCESS_DENIED";blockedUntil=new Date(+now+24*HOUR).toISOString();}
  else if(r.status===429){status="RATE_LIMITED";const retry=r.headers.get("retry-after"),seconds=retry&&/^\d+$/.test(retry)?Number(retry):0;blockedUntil=new Date(+now+Math.min(7*24*HOUR,Math.max(6*HOUR,seconds*1000,retry?Date.parse(retry)-+now||0:0))).toISOString();}
  else if(r.ok){const incoming=parseStocktwitsNews(await boundedJson(r),now),ids=new Set(incoming.map(x=>x.id)),urls=new Set(incoming.map(x=>x.url));next=[...incoming,...rows.filter(x=>!ids.has(x.id)&&!urls.has(x.url))].slice(0,MAX_ROWS);success=now.toISOString();status=incoming.length?"UPDATED":"EMPTY";}
  else status="HTTP_FAILED";
 }catch{status="FAILED";}
 const stocktwitsNews={version:1,status,attemptedAt:now.toISOString(),successAt:success,blockedUntil,rows:next};
 const candidate={...cache,stocktwitsNews};
 return Buffer.byteLength(JSON.stringify(candidate))<=6800000?{cache:candidate,status}:{cache,status:"SIZE_LIMIT"};
}
export function readStocktwitsNews(cache:any,now:Date){
 const p=cache?.stocktwitsNews;if(p?.version!==1)return {status:"UNAVAILABLE",rows:[],attemptedAt:null,successAt:null};
 const successAt=date(p.successAt,now);
 return {status:successAt&&+now-Date.parse(successAt)>24*HOUR?"STALE":p.status,rows:retained(cache,now),attemptedAt:date(p.attemptedAt,now),successAt};
}
