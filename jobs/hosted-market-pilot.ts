import {fetchTwelveHistory,parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {fetchCompassQuote,parseCompassQuote,type CompassId} from "../collectors/compass-quotes.ts";
import {fetchTwelveQuote,parseTwelveQuote,type QuoteSymbol} from "../collectors/twelve-data-quote.ts";
import {twelveKey} from "../runtime/credentials.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
export const HISTORY=["SPY","QQQ","SMH","RSP","IWM","GLD"] as const;
export const COMPASS=["XAUUSD","USDJPY","EURUSD","SEMIS"] as const;
export const QUOTES=["TSLA","TTWO","XYL","SMR","NUKZ","GRAB"] as const;
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
export function marketInput(cache:unknown){
 const raw=obj(obj(obj(cache).entries)["market-pilot"]).value,p=obj(raw);
 const select=(v:unknown,keys:readonly string[])=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj(v),k)).map(k=>[k,obj(v)[k]]));
 return {history:select(p.history,HISTORY),compass:select(p.compass,[...COMPASS,"SPX"]),quotes:select(p.quotes,[...QUOTES,"SMH"]),cursor:Number.isSafeInteger(p.cursor)&&p.cursor>=0&&p.cursor<4?p.cursor:0};
}
const phases=[
 [["history","SPY"],["history","QQQ"],["history","SMH"],["compass","XAUUSD"],["compass","USDJPY"],["compass","EURUSD"]],
 [["history","RSP"],["history","IWM"],["history","GLD"],["compass","SEMIS"],["quote","TSLA"],["quote","TTWO"]],
 [["history","SPY"],["history","QQQ"],["history","SMH"],["quote","XYL"],["quote","SMR"],["quote","NUKZ"]],
 [["history","RSP"],["history","IWM"],["history","GLD"],["quote","GRAB"],["compass","USDJPY"],["compass","EURUSD"]]
] as const;
export async function collectHostedMarket(cache:unknown,env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date()){
 if(env.PARETO_MARKET_APPROVED!=="yes")return {cache,receipt:{status:"NOT_APPROVED",attempts:0,results:[]}};
 const c=obj(cache);if(c.version!==1||!c.entries||typeof c.entries!=="object")throw Error("Invalid official cache");
 const p=marketInput(c),key=twelveKey(env),results:{id:string;status:string}[]=[];let attempts=0,blocked=false;
 // Same fenced six-hour DB lease as official refresh. At most six Twelve Data
 // calls in one run, no retries or background scheduling. Separate provider quota.
 const bounded:typeof fetch=async(url,init)=>{
 const r=await transport(url,init);
 if(r.status===429||r.status===403||r.status===401)blocked=true;
 if(r.ok){try{const v=await r.clone().json();if(v?.status==="error"&&[401,403,429].includes(Number(v.code)))blocked=true;}catch{}}
 return r;
 };
 for(const [lane,s] of phases[p.cursor]){
 if(blocked){results.push({id:s,status:"DEFERRED_QUOTA"});continue;}
 if(!key){results.push({id:s,status:"NO_CREDENTIAL"});continue;}
 const now=clock();
 if(lane==="history"){try{const h=parseTwelveHistory(s as typeof HISTORY[number],p.history[s],now);if(h.status==="CURRENT"&&h.asOf===expectedHomeEtfSession(now)&&h.bars.length>=1000){results.push({id:s,status:"CACHED"});continue;}}catch{}}
 attempts++;
 try{
 if(lane==="history"){
 const sym=s as typeof HISTORY[number],next=await fetchTwelveHistory(sym,key,bounded,1000,clock),h=parseTwelveHistory(sym,next,clock());
 if(h.status!=="CURRENT")throw Error("History not current");
 // Only validated, completed bars; no arbitrary raw provider fields or secret URLs.
 const meta=next.payload as any;
 p.history[s]={provider:"Twelve Data",retrievedAt:next.retrievedAt,payload:{status:"ok",meta:{symbol:sym,interval:"1day",currency:"USD",type:"ETF",exchange_timezone:"America/New_York",mic_code:meta.meta.mic_code},values:h.bars.map(b=>({datetime:new Date(b.time*1000).toISOString().slice(0,10),open:b.open,high:b.high,low:b.low,close:b.close,...(b.volume===undefined?{}:{volume:b.volume})}))}};
 }else if(lane==="compass"){
 const id=s as CompassId,next=await fetchCompassQuote(id,key,bounded,clock),q=parseCompassQuote(id,next,clock()),old=parseCompassQuote(id,p.compass[id],clock());
 if(q.price===null||old.observedAt&&q.observedAt!<old.observedAt)throw Error("Quote not newer");
 p.compass[id]=next;if(id==="SEMIS")p.quotes.SMH=next;
 }else{
 const sym=s as QuoteSymbol,next=await fetchTwelveQuote(sym,key,bounded,clock),q=parseTwelveQuote(sym,next.payload,new Date(next.retrievedAt),clock()),raw=p.quotes[sym] as any,old=raw?parseTwelveQuote(sym,raw.payload,new Date(raw.retrievedAt),clock()):null;
 if(!q||old&&q.observedAt<old.observedAt)throw Error("Quote not newer");p.quotes[sym]=next;
 }
 results.push({id:s,status:"ACQUIRED"});
 }catch{results.push({id:s,status:"UNAVAILABLE"});}
 }
 p.cursor=(p.cursor+1)%phases.length;
 const next={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,clock(),c.entries["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(next))>1800000)return {cache,receipt:{status:"SIZE_LIMIT_RETAINED",attempts,results}};
 return {cache:next,receipt:{status:results.some(r=>r.status==="ACQUIRED")?"ACQUIRED":"NO_NEW_DATA",attempts,results}};
}
