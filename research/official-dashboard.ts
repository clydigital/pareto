import {readOfficialYieldDifferentials} from "../collectors/sovereign-yield-history.ts";
import {readKeylessMacro} from "../collectors/keyless-macro.ts";
import {readKeylessSocial} from "../collectors/keyless-social.ts";
import {readIndustryRss} from "../collectors/industry-rss.ts";
import {readStocktwitsNews} from "../collectors/stocktwits-news.ts";
import {readOfficialExtensions} from "../collectors/official-extensions.ts";
import {readPublicOpportunities} from "../collectors/public-opportunities.ts";
import {readEcbReference} from "../collectors/ecb-reference-fx.ts";
import {mergeIndexBreadthRadar} from "../collectors/index-breadth.ts";
import {indexResearchRead} from "./index-research.ts";
import {collectionWatchdog} from "./collection-watchdog.ts";
import {quantReadiness} from "../core/quant-readiness.ts";
import {retrospectiveQuant} from "../core/quant-retro-cache.ts";
import {quantCacheMeasurement} from "../core/quant-cache-measurement.ts";
import {recoverBulkRadarWindows} from "../core/bulk-radar-windows.ts";
import {attachCalendarValues} from "../web/calendar-values.js";
import {mergeCalendarBootstrap} from "../web/calendar-bootstrap.js";
import {readHostedX} from "../jobs/hosted-x-wire.ts";
import {marketInput} from "../jobs/hosted-market-pilot.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {readModel} from "../web/read-model.ts";
import {readBulkMarket} from "../collectors/massive-bulk-market.ts";
import {matchedBeta,estimateCapitalCost} from "../core/capital-cost.ts";
import {SEC_FACT_ISSUERS} from "../collectors/sec-companyfacts.ts";
import {readEarningsArchive} from "../core/earnings-archive.ts";
import {PRIORITY_HISTORY_SYMBOLS,type HistorySymbol} from "../collectors/us-etf-history.ts";
import {SHARED_US_SYMBOLS} from "../web/shared-market.js";
import {projectCloseBridge} from "../core/close-bridge.ts";
import {dailyUniverse} from "../core/universe-daily.ts";
import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {analyzeHistory} from "../core/history-analytics.ts";
import {equityMomentum} from "../core/stoch-rsi.ts";
// Project only the official cache. No private vault, portfolio or research draft.
export function officialDashboard(cache:unknown,now:Date){
 const o=mergeOfficial({},{},{},cache,now);
 const m=marketInput(cache),quant=quantReadiness(m.history,now),hasMarket=Object.keys(m.history).length+Object.keys(m.compass).length+Object.keys(m.quotes).length>0;
 const model=readModel(m.history,now,m.quotes,{},m.compass,m.fourHour,o.macro,o.calendar,{},o.fundamentals,o.intelligence);
 const rawFund=(cache as any)?.fundamentalsReceipt;
 const ids=Object.keys(SEC_FACT_ISSUERS),us=model.fundamentals.companies.filter(c=>ids.includes(c.id.slice(3))&&c.id.startsWith("US:")&&c.metrics.length);
 const validResults=Array.isArray(rawFund?.results)?rawFund.results.filter((r:any)=>r&&(r.id==="sec-companyfacts"||ids.some(id=>r.id==="sec-facts-"+id))&&["CONTACT_REQUIRED","NOT_DUE","UPDATED","UNCHANGED","CACHED","UNAVAILABLE","RETAINED_UNAVAILABLE","DEFERRED_TIME_BUDGET","CACHE_BUDGET_DEFERRED"].includes(r.status)).map((r:any)=>({id:r.id,status:r.status})):[];
 const fundamentalsCollection={expected:ids.length,covered:us.length,missing:ids.filter(id=>!us.some(c=>c.id==="US:"+id)),asOf:typeof rawFund?.asOf==="string"&&Number.isFinite(Date.parse(rawFund.asOf))&&Date.parse(rawFund.asOf)<=+now?rawFund.asOf:null,results:validResults,status:validResults.some((r:any)=>r.status==="CONTACT_REQUIRED")?"CONTACT_REQUIRED":us.length===ids.length?"COVERED":us.length?"PARTIAL":"UNAVAILABLE"};
 const verifiedHistory=(symbol:string)=>{const record=(m.history as any)[symbol];if(record?.adjustmentRequested!=="splits"||!["DIRECT_TIME_SERIES_EXPLICIT_ADJUST","VERIFIED_SPLIT_INCREMENTAL"].includes(record?.provenance)||record.reconciliationRequired)return null;try{return parseTwelveHistory(symbol as HistorySymbol,record,now).bars;}catch{return null;}};
 const benchmark=verifiedHistory("SPY"),erp=(cache as any)?.entries?.["us-equity-risk-premium"]?.value,rf=model.macro.metrics.find(r=>r.id==="US10Y");
 const capitalCost=model.fundamentals.companies.filter(c=>c.currency==="USD"&&c.theme!=="Banking").map(c=>{const hist=verifiedHistory(c.id.slice(3)),beta=hist&&benchmark&&model.expectedSession?matchedBeta(hist,benchmark,model.expectedSession):null,last=hist?.at(-1),close=last?{value:last.close,session:new Date(last.time*1000).toISOString().slice(0,10),source:"Twelve Data · private split-verified completed close"}:undefined;return estimateCapitalCost(c,rf,erp,beta,model.expectedSession??"",now,close);});
 const bulkMarket=readBulkMarket(cache,now);
 const rows=model.rows.map(r=>{
  const b=bulkMarket.rows.find(x=>x.symbol===r.symbol);
  if(!b||b.close===null||r.status==="INDICATIVE"&&r.session===model.expectedSession&&r.returns)return r;
  // Return-only fallback; no promotion to ready technical history or live quote.
  return {...r,price:b.close,session:b.session,closeHistory:b.closeHistory,returns:b.returns,sourceUrl:bulkMarket.sourceUrl,status:"INDICATIVE",reason:"Massive completed close only; technical history unavailable or stale",scan:null,momentum:r.momentum.map(x=>({...x,status:"UNAVAILABLE" as const,k:null,d:null}))};
 });
 // Compact private technical evidence for additional investment symbols. Keep the core radar denominator stable.
 const sharedHistoryRows=PRIORITY_HISTORY_SYMBOLS.flatMap(symbol=>{try{
  const h=parseTwelveHistory(symbol,m.history[symbol],now),a=analyzeHistory(h,now);
  if(!a.scan||!a.returns||h.asOf!==model.expectedSession)return [];
  return [{symbol,price:h.bars.at(-1)!.close,session:h.asOf,sourceUrl:h.sourceUrl,returns:a.returns,closeHistory:h.bars.slice(-4).map(b=>({date:new Date(b.time*1000).toISOString().slice(0,10),close:b.close})),scan:{asOf:a.scan.asOf,recentSessionQuality:a.scan.recentSessionQuality,observations:a.scan.observations.map(o=>({frame:o.frame,period:o.period,asOf:o.asOf,ema:o.ema,lower:o.lower,upper:o.upper,multiplier:o.multiplier,warmup:o.warmup,sampleCount:o.sampleCount}))},momentum:equityMomentum(h,now)}];
 }catch{return [];}});
 const sharedBridgeRows=SHARED_US_SYMBOLS.flatMap(symbol=>{try{const h=parseTwelveHistory(symbol as HistorySymbol,m.history[symbol],now);const b=projectCloseBridge(h,bulkMarket,now);return b?[b]:[];}catch{return [];}});
 return {...model,macro:{...model.macro,yieldDifferentials:readOfficialYieldDifferentials(cache,now)},fundamentalsCollection,capitalCost,keylessMacro:readKeylessMacro(cache,now),keylessSocial:readKeylessSocial(cache,now),stocktwitsNews:readStocktwitsNews(cache,now),industryRss:readIndustryRss(cache,now),officialExtensions:readOfficialExtensions(cache,now),publicOpportunities:readPublicOpportunities(cache,now),ecbReference:readEcbReference(cache,now),universeDaily:dailyUniverse(m.history,bulkMarket,now,(cache as any)?.higherPeriodHistory),indexResearch:indexResearchRead(rows,model.expectedSession),sharedHistoryRows,sharedBridgeRows,quantReadiness:quant,quantMeasurement:quantCacheMeasurement(m.history,now,quant),quantRetrospective:retrospectiveQuant(m.history,cache,now,model.expectedSession),radar:mergeIndexBreadthRadar(recoverBulkRadarWindows(model.radar,bulkMarket,model.expectedSession),cache,now),calendar:attachCalendarValues(mergeCalendarBootstrap(model.calendar,+now),model.macro,o.macro.observations,Object.entries((cache as any)?.entries??{}).filter(([key])=>key.startsWith("calendar-vintage-")).map(([,v])=>(v as any).value),+now,+now),rows,priceCoverage:{available:rows.filter(r=>r.price!==null&&r.session===model.expectedSession).length,total:rows.length},bulkMarket,earningsArchive:readEarningsArchive((cache as any)?.earningsArchive,now),bulkReceipt:(cache as any)?.bulkReceipt??null,brain:null,refreshReceipt:(cache as any)?.collectionHealth??{},marketReceipt:(cache as any)?.marketReceipt??null,officialReceipt:(cache as any)?.officialReceipt??(cache as any)?.receipt??null,automation:(cache as any)?.automation??null,collectionWatchdog:collectionWatchdog((cache as any)?.scheduledCollection,now),xWire:readHostedX(cache,now),official:{positioning:o.positioning,changes:o.changes,receipt:o.receipt},hostedScope:hasMarket||bulkMarket.coveredSessions>0?"MARKET_AND_OFFICIAL":"OFFICIAL_ONLY"};
}
