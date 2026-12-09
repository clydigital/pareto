import {PRICE_RADAR_RULES,type RadarRead,type RadarWindow} from "./bluebelly-divergence-radar.ts";
import type {readBulkMarket} from "../collectors/massive-bulk-market.ts";
const aliases:Record<string,string>={"spx-proxy":"SPY",ndx:"QQQ",russell:"IWM","gold-proxy":"GLD",dxy:"UUP",copper:"CPER",csi300:"ASHR",silver:"SLV",jpy:"FXY","btc-proxy":"IBIT"};
const sym=(id:string)=>aliases[id]??id.toUpperCase();
const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const round=(x:number)=>Math.round(x*100)/100;
// A complete grouped-close tape already contains valid 1/3/5-session
// returns. Recover these comparisons without requiring long EMA histories.
// Never splice provider windows, qualify a long-history test or create leads.
export function recoverBulkRadarWindows(radar:RadarRead,bulk:ReturnType<typeof readBulkMarket>,expected:string|null):RadarRead{
 if(!expected||bulk.session!==expected||bulk.sessions[0]!==expected)return radar;
 const by=new Map(bulk.rows.map(r=>[r.symbol,r]));
 const rules=new Map(PRICE_RADAR_RULES.map(r=>[r.id,r]));
 let changed=false;
 const checks=radar.checks.map(c=>{
  const rule=rules.get(c.id);if(!rule||c.historyAvailable&&c.asOf===expected||c.metrics.length||[1,3,5].every(n=>c.windows.some(w=>w.asOf===expected&&w.window===n+"D")))return c;
  const a=by.get(sym(rule.a) as typeof bulk.rows[number]["symbol"]),b=by.get(sym(rule.b) as typeof bulk.rows[number]["symbol"]);
  if(!a||!b||a.session!==expected||b.session!==expected||a.source!==bulk.source||b.source!==bulk.source||a.status!=="COMPLETED_CLOSE"||b.status!=="COMPLETED_CLOSE")return c;
  const windows:RadarWindow[]=([1,3,5] as const).flatMap(n=>{
   const x=a.returns[n],y=b.returns[n];if(!finite(x)||!finite(y))return [];
   return [{window:(n+"D") as RadarWindow["window"],left:round(x),right:round(y),gap:round(x-y),asOf:expected}];
  });
  if(!windows.length||c.windows.filter(w=>w.asOf===expected).length>=windows.length)return c;
  changed=true;
  return {...c,windows,asOf:expected,historyAvailable:false,leftLabel:a.symbol,rightLabel:b.symbol,latestSourceDates:{left:expected,right:expected},sources:[{label:bulk.source,url:bulk.sourceUrl}],windowBasis:"BULK_COMPLETED_CLOSE" as const};
 });
 return changed?{...radar,checks,limitations:[...radar.limitations,"Short-window fallback uses same-source Massive unadjusted completed closes. It does not qualify 11-session history, correlation, breadth or divergence leads."]}:radar;
}
