import {marketInput} from "../jobs/hosted-market-pilot.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {readModel} from "../web/read-model.ts";
// Project only the official cache. No private vault, portfolio or research draft.
export function officialDashboard(cache:unknown,now:Date){
 const o=mergeOfficial({},{},{},cache,now);
 const m=marketInput(cache),hasMarket=Object.keys(m.history).length+Object.keys(m.compass).length+Object.keys(m.quotes).length>0;
 return {...readModel(m.history,now,m.quotes,{},m.compass,{},o.macro,o.calendar,{},{},o.intelligence),brain:null,refreshReceipt:(cache as any)?.collectionHealth??{},marketReceipt:(cache as any)?.marketReceipt??null,officialReceipt:(cache as any)?.officialReceipt??(cache as any)?.receipt??null,automation:(cache as any)?.automation??null,xWire:{status:"UNAVAILABLE",posts:[],attempts:[]},official:{positioning:o.positioning,changes:o.changes,receipt:o.receipt},hostedScope:hasMarket?"MARKET_AND_OFFICIAL":"OFFICIAL_ONLY"};
}
