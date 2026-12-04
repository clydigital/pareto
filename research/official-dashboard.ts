import {mergeOfficial} from "../core/official-evidence.ts";
import {readModel} from "../web/read-model.ts";
// Project only the official cache. No private vault, portfolio or research draft.
export function officialDashboard(cache:unknown,now:Date){
 const o=mergeOfficial({},{},{},cache,now);
 return {...readModel({},now,{},{},{},{},o.macro,o.calendar,{},{},o.intelligence),brain:null,refreshReceipt:{},xWire:{status:"UNAVAILABLE",posts:[],attempts:[]},official:{positioning:o.positioning,changes:o.changes,receipt:o.receipt},hostedScope:"OFFICIAL_ONLY"};
}
