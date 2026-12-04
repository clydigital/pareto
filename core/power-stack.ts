import {QUOTE_SYMBOLS,type CurrentQuote} from "../collectors/twelve-data-quote.ts";
import type {Momentum} from "./stoch-rsi.ts";
import type {EquityEmaScan} from "./bluebelly-equity-ema.ts";
import type {FourHRead} from "./bluebelly-4h-levels.ts";
import {safeSource} from "./macro-conditions.ts";
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const str=(x:unknown,max=200):x is string=>typeof x==="string"&&!!x.trim()&&x.length<=max;
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=1e12;
const time=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
const dated=(x:unknown,now:Date)=>Number.isFinite(time(x))&&time(x)<=+now;
type MarketRow={symbol:string;quote:CurrentQuote|null;price:number|null;session:string|null;status:string;scan:EquityEmaScan|null;momentum:Momentum[];fourHour?:FourHRead};
type Instrument={id:string;symbol:string;name:string;market:"US"|"MY";currency:"USD"|"MYR";category:string;holding:{quantity:number;averageCost:number}|null;watch:boolean};
function instrument(raw:unknown):Instrument|null{
 const x=obj(raw);
 if(!str(x.symbol,24)||!(/^[A-Z0-9][A-Z0-9.-]*$/.test(x.symbol))||!["US","MY"].includes(String(x.market))||x.id!==x.market+":"+x.symbol||x.currency!==(x.market==="US"?"USD":"MYR")||!str(x.name,100)||!str(x.category,60)||typeof x.watch!=="boolean")return null;
 const h=obj(x.holding);if(x.holding!==null&&(!positive(h.quantity)||!positive(h.averageCost)))return null;
 if(x.holding===null&&!x.watch)return null;
 return {id:x.id as string,symbol:x.symbol,name:x.name,market:x.market as Instrument["market"],currency:x.currency as Instrument["currency"],category:x.category,watch:x.watch,holding:x.holding===null?null:{quantity:h.quantity as number,averageCost:h.averageCost as number}};
}
function valuation(raw:unknown,i:Instrument,now:Date){
 const x=obj(raw);if(x.instrumentId!==i.id||x.currency!==i.currency||!positive(x.low)||!positive(x.base)||!positive(x.high)||x.low>x.base||x.base>x.high||!dated(x.asOf,now)||!Number.isFinite(time(x.reviewBy))||time(x.reviewBy)<=time(x.asOf)||!str(x.method,200)||!str(x.assumptions,400)||!safeSource(x.sourceUrl))return null;
 return {instrumentId:i.id,currency:i.currency,low:x.low,base:x.base,high:x.high,asOf:x.asOf as string,reviewBy:x.reviewBy as string,method:x.method,assumptions:x.assumptions,sourceUrl:x.sourceUrl,status:time(x.reviewBy)>+now?"CURRENT":"REVIEW_DUE"};
}
function consideration(raw:unknown,i:Instrument,now:Date){
 const x=obj(raw);if(x.instrumentId!==i.id||!["CONSIDER_BUY","CONSIDER_TRIM","HOLD","WAIT"].includes(String(x.action))||!dated(x.asOf,now)||!Number.isFinite(time(x.reviewBy))||time(x.reviewBy)<=time(x.asOf)||time(x.reviewBy)-time(x.asOf)>7*86400000||!str(x.thesis,300)||!str(x.countercase,300)||!str(x.trigger,300)||!safeSource(x.sourceUrl))return null;
 return {instrumentId:i.id,action:String(x.action),asOf:x.asOf as string,reviewBy:x.reviewBy as string,thesis:x.thesis,countercase:x.countercase,trigger:x.trigger,sourceUrl:x.sourceUrl,status:time(x.reviewBy)>+now?"CURRENT":"REVIEW_DUE"};
}
function latest<T extends {asOf:string}>(items:T[]):T|null{
 const a=items.sort((x,y)=>time(y.asOf)-time(x.asOf)),last=a[0];
 return !last||a.some(x=>x!==last&&time(x.asOf)===time(last.asOf)&&JSON.stringify(x)!==JSON.stringify(last))?null:last;
}
export function powerStack(raw:unknown,rows:readonly MarketRow[],now:Date){
 const p=obj(raw),valid=p.version===1&&dated(p.asOf,now)&&Array.isArray(p.instruments)&&p.instruments.length<=200;
 const supplied=valid?(p.instruments as unknown[]):[],instruments=supplied.map(instrument),ids=new Set<string>();
 const invalid=!valid||instruments.some(i=>!i||ids.has(i.id)||!ids.add(i.id));
 const base=invalid?[]:instruments as Instrument[];
 const values=Array.isArray(p.valuations)&&p.valuations.length<=1000?p.valuations:[];
 const ideas=Array.isArray(p.considerations)&&p.considerations.length<=1000?p.considerations:[];
 const decisions=Array.isArray(p.decisions)&&p.decisions.length<=1000?p.decisions:[];
 const items=base.map(i=>{
 const r=i.market==="US"&&i.currency==="USD"?rows.find(r=>r.symbol===i.symbol):undefined;
 // Exact US listing only. No substitution of other exchange, FX conversions or proxies.
 const q=r?.quote&&r.quote.status!=="STALE"?r.quote:null;
 const historical=r?.status==="INDICATIVE"&&r.price!==null?r.price:null;
 const price=q?.price??historical??null,priceAsOf=q?.observedAt??(historical!==null?r?.session??null:null);
 const priceStatus=q?.status??(historical!==null?"COMPLETED_CLOSE":"UNAVAILABLE");
 const v=latest(values.map(x=>valuation(x,i,now)).filter((x):x is NonNullable<ReturnType<typeof valuation>>=>!!x));
 const c=latest(ideas.map(x=>consideration(x,i,now)).filter((x):x is NonNullable<ReturnType<typeof consideration>>=>!!x));
 const h=i.holding,invested=h?h.quantity*h.averageCost:null,marketValue=h&&price!==null?h.quantity*price:null;
 const pnl=marketValue!==null&&invested!==null?marketValue-invested:null;
 return {...i,price,changePct:q?.changePct??null,priceAsOf,priceStatus,priceSource:q?.source??(historical!==null?"Provider completed close":null),invested,marketValue,pnl,pnlPct:pnl!==null&&invested!==null?100*pnl/invested:null,valuation:v,upsidePct:v?.status==="CURRENT"&&price!==null?100*(v.base/price-1):null,consideration:c,attention:c?.status==="CURRENT"?c.action:"UNASSESSED",momentum:r?.momentum??[],ema:r?.scan?.observations.filter(x=>x.warmup==="READY")??[],fourHour:r?.fourHour?.status==="INDICATIVE"?r.fourHour:null};
 });
 const totals=["USD","MYR"].map(currency=>{
 const held=items.filter(i=>i.currency===currency&&i.holding),priced=held.filter(i=>i.marketValue!==null);
 return {currency,holdings:held.length,priced:priced.length,invested:held.reduce((s,i)=>s+i.invested!,0),markedValue:priced.length?priced.reduce((s,i)=>s+i.marketValue!,0):null,pnl:priced.length?priced.reduce((s,i)=>s+i.pnl!,0):null,complete:held.length>0&&priced.length===held.length};
 }).filter(x=>x.holdings>0);
 const history=decisions.flatMap(x=>{const d=obj(x);if(!str(d.id,100)||!items.some(i=>i.id===d.instrumentId)||!["BUY","SELL","HOLD","WAIT"].includes(String(d.action))||!dated(d.decidedAt,now)||d.userConfirmed!==true||!str(d.note,300))return [];return [{id:d.id,instrumentId:d.instrumentId as string,action:String(d.action),decidedAt:d.decidedAt as string,note:d.note}];});
 const counts=new Map<string,number>();for(const d of history)counts.set(d.id,(counts.get(d.id)??0)+1);
 return {status:invalid?(Object.keys(p).length?"INVALID_INPUT":"NOT_CONNECTED"):"READY",asOf:valid&&!invalid?p.asOf as string:null,items,totals,history:history.filter(d=>counts.get(d.id)===1).sort((a,b)=>time(b.decidedAt)-time(a.decidedAt)),coverage:{held:items.filter(i=>i.holding).length,priced:items.filter(i=>i.holding&&i.price!==null).length,assessed:items.filter(i=>i.attention!=="UNASSESSED").length}};
}
export function portfolioQuotePriority(raw:unknown,now:Date):QuoteSymbolLike[]{
 const p=powerStack(raw,[],now);return [...new Set(p.items.filter(i=>i.market==="US"&&(QUOTE_SYMBOLS as readonly string[]).includes(i.symbol)).sort((a,b)=>Number(!!b.holding)-Number(!!a.holding)).map(i=>i.symbol))] as QuoteSymbolLike[];
}
type QuoteSymbolLike=typeof QUOTE_SYMBOLS[number];
