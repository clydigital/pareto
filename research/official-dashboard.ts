import {collectionWatchdog} from "./collection-watchdog.ts";
import {quantReadiness} from "../core/quant-readiness.ts";
import {recoverBulkRadarWindows} from "../core/bulk-radar-windows.ts";
import {attachCalendarValues} from "../web/calendar-values.js";
import {mergeCalendarBootstrap} from "../web/calendar-bootstrap.js";
import {readHostedX} from "../jobs/hosted-x-wire.ts";
import {marketInput} from "../jobs/hosted-market-pilot.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {readModel} from "../web/read-model.ts";
import {readBulkMarket} from "../collectors/massive-bulk-market.ts";
import {readEarningsArchive} from "../core/earnings-archive.ts";
// Project only the official cache. No private vault, portfolio or research draft.
export function officialDashboard(cache:unknown,now:Date){
 const o=mergeOfficial({},{},{},cache,now);
 const m=marketInput(cache),hasMarket=Object.keys(m.history).length+Object.keys(m.compass).length+Object.keys(m.quotes).length>0;
 const model=readModel(m.history,now,m.quotes,{},m.compass,m.fourHour,o.macro,o.calendar,{},o.fundamentals,o.intelligence);
 const bulkMarket=readBulkMarket(cache,now);
 const rows=model.rows.map(r=>{
  const b=bulkMarket.rows.find(x=>x.symbol===r.symbol);
  if(!b||b.close===null||r.status==="INDICATIVE"&&r.session===model.expectedSession&&r.returns)return r;
  // Return-only fallback; no promotion to ready technical history or live quote.
  return {...r,price:b.close,session:b.session,closeHistory:b.closeHistory,returns:b.returns,sourceUrl:bulkMarket.sourceUrl,status:"INDICATIVE",reason:"Massive completed close only; technical history unavailable or stale",scan:null,momentum:r.momentum.map(x=>({...x,status:"UNAVAILABLE" as const,k:null,d:null}))};
 });
 return {...model,quantReadiness:quantReadiness(m.history,now),radar:recoverBulkRadarWindows(model.radar,bulkMarket,model.expectedSession),calendar:attachCalendarValues(mergeCalendarBootstrap(model.calendar,+now),model.macro,o.macro.observations,Object.entries((cache as any)?.entries??{}).filter(([key])=>key.startsWith("calendar-vintage-")).map(([,v])=>(v as any).value),+now,+now),rows,priceCoverage:{available:rows.filter(r=>r.price!==null&&r.session===model.expectedSession).length,total:rows.length},bulkMarket,earningsArchive:readEarningsArchive((cache as any)?.earningsArchive,now),bulkReceipt:(cache as any)?.bulkReceipt??null,brain:null,refreshReceipt:(cache as any)?.collectionHealth??{},marketReceipt:(cache as any)?.marketReceipt??null,officialReceipt:(cache as any)?.officialReceipt??(cache as any)?.receipt??null,automation:(cache as any)?.automation??null,collectionWatchdog:collectionWatchdog((cache as any)?.scheduledCollection,now),xWire:readHostedX(cache,now),official:{positioning:o.positioning,changes:o.changes,receipt:o.receipt},hostedScope:hasMarket||bulkMarket.coveredSessions>0?"MARKET_AND_OFFICIAL":"OFFICIAL_ONLY"};
}
