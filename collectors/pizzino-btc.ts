import {boundedText,officialFailure} from "./official-sources.ts";
import {parsePizzinoBtc} from "../core/pizzino-signal-watch.ts";
const DAY=86400000;
export async function collectPizzinoBtc(cache:any,transport:typeof fetch,now:Date){
 const old=cache?.pizzinoBtc??{},day=now.toISOString().slice(0,10),attempt=Date.parse(old.attemptedAt??"");
 // At most one attempt per UTC day in the existing admitted collection, never a new job.
 if(Number.isFinite(attempt)&&new Date(attempt).toISOString().slice(0,10)===day)return {cache,status:"COOLDOWN"};
 const attemptedAt=now.toISOString();
 try{
 const url=new URL("https://data-api.binance.vision/api/v3/klines");url.searchParams.set("symbol","BTCUSDT");url.searchParams.set("interval","1d");url.searchParams.set("limit","300");url.searchParams.set("endTime",String(Math.floor(+now/DAY)*DAY-1));
 const raw=JSON.parse(await boundedText(url,transport,{Accept:"application/json"},150000,undefined,10000));const bars=parsePizzinoBtc(raw,now);
 if(bars.length<255||bars.at(-1)!.date!==new Date(+now-DAY).toISOString().slice(0,10))throw Error("BTC_INCOMPLETE");
 const candidate={...cache,pizzinoBtc:{provider:"Binance spot BTCUSDT",attemptedAt,successAt:attemptedAt,raw}};
 if(Buffer.byteLength(JSON.stringify(candidate))>6900000)return {cache:{...cache,pizzinoBtc:{...old,attemptedAt}},status:"SIZE_LIMIT_RETAINED"};
 return {cache:candidate,status:"UPDATED"};
 }catch(e){return {cache:{...cache,pizzinoBtc:{...old,attemptedAt}},status:officialFailure(e)};}
}
