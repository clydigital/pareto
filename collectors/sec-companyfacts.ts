import {boundedText} from "./official-sources.ts";
// Exact AI16 US registrants; Tesla is an explicitly adjacent read-through, not an AI16 member.
// Non-US and private issuers are not silently represented by US GAAP proxies.
export const SEC_FACT_ISSUERS={
 NVDA:["0001045810","NVIDIA","AI hardware"],MSFT:["0000789019","Microsoft","AI software / cloud"],
 GOOGL:["0001652044","Alphabet","AI software / cloud"],AMZN:["0001018724","Amazon","AI software / cloud"],
 META:["0001326801","Meta Platforms","AI software / cloud"],ORCL:["0001341439","Oracle","AI software / cloud"],
 CRWV:["0001769628","CoreWeave","AI software / cloud"],AMD:["0000002488","Advanced Micro Devices","AI hardware"],
 MU:["0000723125","Micron Technology","AI hardware"],AVGO:["0001730168","Broadcom","AI hardware"],
 TSLA:["0001318605","Tesla","Non-AI technology"],
 AAPL:["0000320193","Apple","Consumer technology"],JPM:["0000019617","JPMorgan Chase","Banking"],
 WMT:["0000104169","Walmart","Consumer staples"],COST:["0000909832","Costco","Consumer staples"],
 XOM:["0000034088","Exxon Mobil","Energy"],CAT:["0000018230","Caterpillar","Industrials"],
 LLY:["0000059478","Eli Lilly","Healthcare"],V:["0001403161","Visa","Payments"],
 TTWO:["0000946581","Take-Two Interactive","Interactive entertainment"],XYL:["0001524472","Xylem","Water infrastructure"]
} as const;
type Symbol=keyof typeof SEC_FACT_ISSUERS;
const day=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const obj=(x:any)=>x&&typeof x==="object"&&!Array.isArray(x)?x:{};
// SEC XBRL companyfacts contains filing dates, not publication timestamps.
// Conservative next-day cutoff (05:00 UTC = midnight EST, or 01:00 EDT).
const availableAfter=(date:string)=>new Date(Date.parse(date)+29*3600000).toISOString();
const days=(a:string,b:string)=>(Date.parse(b)-Date.parse(a))/86400000+1;
const tags={REVENUE:["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet"],NET_INCOME:["NetIncomeLoss"],GROSS_PROFIT:["GrossProfit"],OPERATING_INCOME:["OperatingIncomeLoss"],OCF:["NetCashProvidedByUsedInOperatingActivities"],CAPEX:["PaymentsToAcquirePropertyPlantAndEquipment"],CASH:["CashAndCashEquivalentsAtCarryingValue"],DEBT_CURRENT:["LongTermDebtCurrent"],DEBT_NONCURRENT:["LongTermDebtNoncurrent"]} as const;
type Fact={start?:string;end:string;filed:string;accn:string;form:string;val:number;tag:string};
type Metric={id:string;value:number;unit:string;currency?:string;basis:string;period:string;publishedAt:string;observedAt:string;source:string;url:string;definition:string};
function facts(raw:any,aliases:readonly string[],now:Date,instant=false):Fact[]{
 const byKey=new Map<string,Fact>(),conflicts=new Set<string>();
 // One tag per accession/period, prefer explicitly ordered synonymous tags only.
 for(const tag of aliases){
  const rows=obj(obj(raw[tag]).units).USD;
  if(!Array.isArray(rows)||rows.length>30000)continue;
  for(const r of rows){
   if(!day(r?.end)||!day(r.filed)||r.filed<r.end||Date.parse(availableAfter(r.filed))>+now||typeof r.val!=="number"||!Number.isFinite(r.val)||Math.abs(r.val)>1e16||typeof r.accn!=="string"||!/^\d{10}-\d{2}-\d{6}$/.test(r.accn)||!["10-K","10-Q","10-K/A","10-Q/A"].includes(r.form))continue;
   if(instant?r.start!=null:!day(r.start)||r.start>r.end)continue;
   const f:Fact={...(instant?{}:{start:r.start}),end:r.end,filed:r.filed,accn:r.accn,form:r.form,val:r.val,tag};
   const key=[f.start??"",f.end,f.accn].join("|"),prior=byKey.get(key);
   if(!prior)byKey.set(key,f);
   else if(prior.tag===tag&&prior.val!==f.val)conflicts.add(key);
  }
 }
 return [...byKey.entries()].filter(([k])=>!conflicts.has(k)).map(([,v])=>v);
}
const latest=(rows:Fact[])=>[...rows].sort((a,b)=>b.end.localeCompare(a.end)||b.filed.localeCompare(a.filed)||b.accn.localeCompare(a.accn))[0];
function same(f:Fact,g:Fact){return f.start===g.start&&f.end===g.end&&f.accn===g.accn;}
export function parseSecCompanyFacts(symbol:Symbol,payload:unknown,now:Date){
 const [cik,name,theme]=SEC_FACT_ISSUERS[symbol],p=obj(payload),gaap=obj(obj(p.facts)["us-gaap"]);
 if(String(p.cik).padStart(10,"0")!==cik||!Object.keys(gaap).length)throw Error("SEC companyfacts identity mismatch");
 const series=Object.fromEntries(Object.entries(tags).map(([id,t])=>[id,facts(gaap,t,now,["CASH","DEBT_CURRENT","DEBT_NONCURRENT"].includes(id))])) as Record<string,Fact[]>;
 const metrics:Metric[]=[];
 const add=(id:string,f:Fact,basis:string,value:number,definition:string,unit="currency")=>{
  if(!Number.isFinite(value)||Math.abs(value)>1e16)return;
  const url="https://www.sec.gov/Archives/edgar/data/"+Number(cik)+"/"+f.accn.replaceAll("-","")+"/"+f.accn+"-index.html";
  metrics.push({id,value,unit,...(unit==="currency"?{currency:"USD"}:{}),basis,period:f.start?f.start+" to "+f.end:f.end,publishedAt:availableAfter(f.filed),observedAt:now.toISOString(),source:"SEC EDGAR · "+f.form+" · filed "+f.filed,url,definition:definition+"; filing date only; conservative next-day availability cutoff, not filing time."});
 };
 // Annual and discrete quarterly anchors are never mixed with YTD or trailing periods.
 for(const [basis,min,max] of [["QUARTER",75,105],["FY",350,385]] as const){
  const revenue=latest(series.REVENUE.filter(f=>f.start&&days(f.start,f.end)>=min&&days(f.start,f.end)<=max));if(!revenue)continue;
  add("REVENUE",revenue,basis,revenue.val,"Reported consolidated revenue ("+revenue.tag+")");
  for(const id of ["NET_INCOME","GROSS_PROFIT","OPERATING_INCOME","OCF","CAPEX"]){
   const f=series[id].find(x=>same(x,revenue));if(f)add(id,f,basis,f.val,"Reported consolidated "+f.tag);
  }
  const ocf=series.OCF.find(x=>same(x,revenue)),capex=series.CAPEX.find(x=>same(x,revenue));
  if(ocf&&capex&&capex.val>=0){const fcf=ocf.val-capex.val;add("FCF",revenue,basis,fcf,"Operating cash flow less reported property/plant/equipment payments");if(revenue.val>0)add("FCF_MARGIN",revenue,basis,100*fcf/revenue.val,"Free cash flow / revenue","percent");}
  for(const [id,numerator] of [["GROSS_MARGIN","GROSS_PROFIT"],["OPERATING_MARGIN","OPERATING_INCOME"]]){const n=series[numerator].find(f=>same(f,revenue));if(n&&revenue.val>0)add(id,revenue,basis,100*n.val/revenue.val,n.tag+" / revenue","percent");}
  const candidates=series.REVENUE.filter(f=>f.start&&Math.abs(days(f.start,f.end)-days(revenue.start!,revenue.end))<=10&&Date.parse(revenue.end)-Date.parse(f.end)>=350*86400000&&Date.parse(revenue.end)-Date.parse(f.end)<=385*86400000&&f.accn===revenue.accn);
  if(candidates.length===1&&candidates[0].val>0)add("REVENUE_GROWTH",revenue,basis,100*(revenue.val/candidates[0].val-1),"Same-filing comparable period revenue growth","percent");
 }
 const cash=latest(series.CASH);if(cash)add("CASH",cash,"POINT_IN_TIME",cash.val,"Cash and cash equivalents at period end");
 // Match both long-term-debt components to one filing and balance-sheet date. Not total debt.
 const debt=latest(series.DEBT_NONCURRENT.filter(f=>series.DEBT_CURRENT.some(g=>same(f,g)&&g.val>=0)&&f.val>=0));
 if(debt){const current=series.DEBT_CURRENT.find(g=>same(debt,g))!;add("LONG_TERM_DEBT",debt,"POINT_IN_TIME",debt.val+current.val,"Current plus noncurrent long-term debt; not total borrowing or lease liabilities");}
 if(!metrics.length)throw Error("No admitted SEC facts");
 return {id:"US:"+symbol,name,theme,currency:"USD",metrics};
}
export async function fetchSecCompanyFacts(symbol:Symbol,contact:string,transport:typeof fetch,now:Date){
 if(!contact.includes("@")||contact.length>200)throw Error("SEC contact required");
 const u=new URL("https://data.sec.gov/api/xbrl/companyfacts/CIK"+SEC_FACT_ISSUERS[symbol][0]+".json");
 return parseSecCompanyFacts(symbol,JSON.parse(await boundedText(u,transport,{"User-Agent":contact,accept:"application/json"},16000000)),now);
}
