import {readFundamentals,readIntelligence} from "../core/fundamentals-intelligence.ts";
import {powerStack} from "../core/power-stack.ts";
import {macroConditions} from "../core/macro-conditions.ts";
import {readCalendar} from "../contracts/economic-calendar.ts";
import {technicalChanges} from "../core/technical-changes.ts";
import {equityMomentum,emptyMomentum} from "../core/stoch-rsi.ts";
import {readFourHour,FOUR_H_UNIVERSE} from "../collectors/four-hour.ts";
import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {readCompassQuotes} from "../collectors/compass-quotes.ts";
import {readBiases} from "../contracts/market-bias.ts";
import {QUOTE_SYMBOLS,parseTwelveQuote,type CurrentQuote} from "../collectors/twelve-data-quote.ts";
import {PILOT_ETFS,HISTORY_SYMBOLS,parseEtfHistory,type History,type HistorySymbol,type PilotEtf} from "../collectors/us-etf-history.ts";
import {analyzeHistory} from "../core/history-analytics.ts";
import {analyzeEtfDivergences} from "../core/history-divergence.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
const labels:Record<string,string>={SPY:"S&P 500",RSP:"Equal-weight S&P",QQQ:"Nasdaq 100",IWM:"Russell 2000",SMH:"Semiconductors",SOXX:"Semiconductors",GLD:"Gold ETF",UUP:"Dollar ETF",XLB:"Materials",XLC:"Communication",XLE:"Energy",XLF:"Financials",XLI:"Industrials",XLK:"Technology",XLP:"Staples",XLRE:"Real estate",XLU:"Utilities",XLV:"Healthcare",XLY:"Discretionary",SHY:"Short Treasuries",IEF:"Intermediate Treasuries",TLT:"Long Treasuries",TIP:"Inflation-linked bonds",HYG:"High-yield bonds",LQD:"Investment-grade bonds"};
export function readModel(input:unknown,now:Date,quoteInput:unknown={},biasInput:unknown={},compassInput:unknown={},fourHourInput:unknown={},macroInput:unknown={},calendarInput:unknown={},portfolioInput:unknown={},fundamentalsInput:unknown={},intelligenceInput:unknown={}){
 const supplied=input&&typeof input==="object"&&!Array.isArray(input)?input as Record<string,unknown>:{};
 const histories:History[]=[];
 const fourRaw=fourHourInput&&typeof fourHourInput==="object"&&!Array.isArray(fourHourInput)?fourHourInput as Record<string,unknown>:{};
 const fourHour=FOUR_H_UNIVERSE.map(s=>readFourHour(s,fourRaw[s],now));
 const quoteRows=quoteInput&&typeof quoteInput==="object"&&!Array.isArray(quoteInput)?quoteInput as Record<string,unknown>:{};
 const rows=QUOTE_SYMBOLS.map(symbol=>{
  const group=symbol.startsWith("XL")?"Sectors":["SHY","IEF","TLT","TIP","HYG","LQD"].includes(symbol)?"Bonds":["GLD","UUP"].includes(symbol)?"Macro proxies":["SMH","SOXX","NUKZ"].includes(symbol)?"Themes":(PILOT_ETFS as readonly string[]).includes(symbol)||symbol==="DIA"?"Indices":symbol==="IGV"?"Themes":"Equities";
  const raw=Object.hasOwn(quoteRows,symbol)?quoteRows[symbol] as {payload?:unknown;retrievedAt?:string}|null:null;
 const quote:CurrentQuote|null=raw&&typeof raw.retrievedAt==="string"?parseTwelveQuote(symbol,raw.payload,new Date(raw.retrievedAt),now):null;
 const blank={momentum:[emptyMomentum("D","History unavailable"),emptyMomentum("W","History unavailable")],fourHour:fourHour.find(x=>x.symbol===symbol),symbol,label:labels[symbol]??symbol,quote,group,price:null as number|null,session:null as string|null,sourceUrl:null as string|null,status:"UNAVAILABLE",reason:"No authorised local observation",closeHistory:[] as {date:string;close:number}[],returns:null as ReturnType<typeof analyzeHistory>["returns"],scan:null as ReturnType<typeof analyzeHistory>["scan"]};
  if(!(HISTORY_SYMBOLS as readonly string[]).includes(symbol)||!Object.hasOwn(supplied,symbol))return blank;
  try{
   const raw=supplied[symbol];
   const h=raw&&typeof raw==="object"&&"provider" in raw&&raw.provider==="Twelve Data"?parseTwelveHistory(symbol as HistorySymbol,raw,now):parseEtfHistory(raw,symbol as PilotEtf,now);
   if(h.status==="CURRENT"&&(PILOT_ETFS as readonly string[]).includes(symbol))histories.push(h);
   const a=analyzeHistory(h,now);
   return {...blank,momentum:equityMomentum(h,now),price:h.bars.at(-1)!.close,session:h.asOf,sourceUrl:h.sourceUrl,status:h.status==="CURRENT"?"INDICATIVE":h.status,reason:h.status==="CURRENT"?a.reason:"Incomplete or stale completed sessions",closeHistory:a.returns&&h.bars.length>=4?h.bars.slice(-4).map(b=>({date:new Date(b.time*1000).toISOString().slice(0,10),close:b.close})):[],returns:a.returns,scan:a.scan};
  }catch{return {...blank,reason:"Source payload failed validation"};}
 });
 const biases=readBiases(biasInput,now);const current=biases.flatMap(b=>b.horizons).filter(h=>h.status==="CURRENT");
 const compassQuotes=readCompassQuotes(compassInput,now);
 const portfolio=powerStack(portfolioInput,rows,now);
 return {version:1,biases,fourHour,portfolio,fundamentals:readFundamentals(fundamentalsInput,now),intelligence:readIntelligence(intelligenceInput,now),macro:macroConditions(macroInput,now),calendar:readCalendar(calendarInput,now),technicalChanges:technicalChanges(rows,fourHour,now),compassQuotes,compassQuoteCoverage:{available:compassQuotes.filter(q=>q.status==="RECENT"||q.status==="LAST_SESSION").length,total:6},generatedAt:now.toISOString(),expectedSession:expectedHomeEtfSession(now),rows,radar:analyzeEtfDivergences(histories,now,macroInput).radar,coverage:{available:rows.filter(x=>x.status==="INDICATIVE").length,total:HISTORY_SYMBOLS.filter(s=>(QUOTE_SYMBOLS as readonly string[]).includes(s)).length},quoteCoverage:{available:rows.filter(r=>r.quote&&r.quote.status!=="STALE").length,total:rows.length},researchStatus:current.length===18?"CURRENT":current.length?"PARTIAL":"UNAVAILABLE",researchCoverage:{current:current.length,total:18},portfolioStatus:portfolio.status};
}
