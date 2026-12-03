import {createHash,randomUUID} from "node:crypto";
import {fetchEtfHistory,PILOT_ETFS,type History,type PilotEtf} from "../collectors/us-etf-history.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {analyzeHistory} from "../core/history-analytics.ts";
import {analyzeEtfDivergences} from "../core/history-divergence.ts";
export type Candle={id:string;symbol:string;source:string;basis:string;session:string;retrieved_at:string;close:number;open:number|null;high:number|null;low:number|null;volume:number|null};
export type Receipt={id:string;as_of:string;expected_session:string;status:"COMPLETE"|"PARTIAL"|"UNAVAILABLE";receipt:{requested:string[];results:{symbol:string;status:string;bars:number;ids:string[];reason:string|null}[];analysis:unknown;radar:unknown}};
export type Batch={run:Receipt;candles:Candle[]};
export function plan(symbols:readonly string[],now:Date,days=1830){
 const expected=expectedHomeEtfSession(now);
 if(!expected||!Number.isInteger(days)||days<30||days>3650||!symbols.length||symbols.length>3||new Set(symbols).size!==symbols.length||symbols.some(s=>!(PILOT_ETFS as readonly string[]).includes(s)))throw Error("Invalid bounded collection plan");
 return {symbols:symbols as readonly PilotEtf[],expected,days};
}
function candles(h:History):Candle[]{
 return h.bars.map(b=>{
  const content={symbol:h.symbol,source:h.source,basis:h.basis,session:new Date(b.time*1000).toISOString().slice(0,10),close:b.close,open:b.open??null,high:b.high??null,low:b.low??null,volume:b.volume??null};
  return {id:createHash("sha256").update(JSON.stringify(content)).digest("hex"),...content,retrieved_at:h.retrievedAt};
 });
}
export async function collect(symbols:readonly string[],now:Date,transport:typeof fetch,days=1830):Promise<Batch>{
 const p=plan(symbols,now,days),histories:History[]=[],all:Candle[]=[],results:Receipt["receipt"]["results"]=[];
 for(const s of p.symbols){
  try{
   const h=await fetchEtfHistory(s,now,transport,p.days);
   if(h.status!=="CURRENT"){results.push({symbol:s,status:h.status,bars:0,ids:[],reason:"Session coverage not current"});continue;}
   const cs=candles(h);all.push(...cs);histories.push(h);results.push({symbol:s,status:"COLLECTED",bars:cs.length,ids:cs.map(c=>c.id),reason:null});
  }catch{results.push({symbol:s,status:"UNAVAILABLE",bars:0,ids:[],reason:"Provider or validation failure"});}
 }
 return {candles:all,run:{id:randomUUID(),as_of:now.toISOString(),expected_session:p.expected,status:histories.length===symbols.length?"COMPLETE":histories.length?"PARTIAL":"UNAVAILABLE",receipt:{requested:[...symbols],results,analysis:histories.map(h=>({symbol:h.symbol,result:analyzeHistory(h,now)})),radar:analyzeEtfDivergences(histories,now)}}};
}
