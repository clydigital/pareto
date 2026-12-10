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
const tags={REVENUE:["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet"],NET_INCOME:["NetIncomeLoss"],GROSS_PROFIT:["GrossProfit"],OPERATING_INCOME:["OperatingIncomeLoss"],OCF:["NetCashProvidedByUsedInOperatingActivities"],CAPEX:["PaymentsToAcquirePropertyPlantAndEquipment"],CASH:["CashAndCashEquivalentsAtCarryingValue"],DEBT_CURRENT:["LongTermDebtCurrent"],DEBT_NONCURRENT:["LongTermDebtNoncurrent"],SHORT_DEBT:["ShortTermBorrowings"],LT_FAIR_VALUE:["LongTermDebtFairValue"],SHARES:["CommonStockSharesOutstanding"],EQUITY:["StockholdersEquity"],PRETAX:["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"],TAX:["IncomeTaxExpenseBenefit"],EPS:["EarningsPerShareDiluted"],DA:["DepreciationDepletionAndAmortization","DepreciationAndAmortization"],DEPRECIATION:["Depreciation"],AMORTIZATION:["AmortizationOfIntangibleAssets"],INTEREST:["InterestExpense"]} as const;
type Fact={start?:string;end:string;filed:string;accn:string;form:string;val:number;tag:string};
type Metric={id:string;value:number;unit:string;currency?:string;basis:string;period:string;publishedAt:string;observedAt:string;source:string;url:string;definition:string};
function facts(raw:any,aliases:readonly string[],now:Date,instant=false,unit="USD"):Fact[]{
 const byKey=new Map<string,Fact>(),conflicts=new Set<string>();
 // One tag per accession/period, prefer explicitly ordered synonymous tags only.
 for(const tag of aliases){
  const rows=obj(obj(raw[tag]).units)[unit];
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
 const series=Object.fromEntries(Object.entries(tags).map(([id,t])=>[id,facts(gaap,t,now,["CASH","DEBT_CURRENT","DEBT_NONCURRENT","EQUITY","SHORT_DEBT","LT_FAIR_VALUE","SHARES"].includes(id),id==="EPS"?"USD/shares":id==="SHARES"?"shares":"USD")])) as Record<string,Fact[]>;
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
  // Discrete cash flow or exact fiscal-start cumulative subtraction; retain current filing as anchor.
  const cf=(id:string,r:Fact):number|null=>{const exact=series[id].find(x=>same(x,r));if(exact)return exact.val;if(!r.start||days(r.start,r.end)>105)return null;const prevEnd=new Date(Date.parse(r.start)-86400000).toISOString().slice(0,10),y=series[id].filter(x=>x.accn===r.accn&&x.end===r.end&&x.start&&x.start<r.start!&&days(x.start,x.end)<=385);if(y.length!==1)return null;const p=series[id].filter(x=>x.start===y[0].start&&x.end===prevEnd&&x.filed<r.filed).sort((a,b)=>b.filed.localeCompare(a.filed));if(!p.length||p.some(x=>x.filed===p[0].filed&&x.val!==p[0].val))return null;return y[0].val-p[0].val;};
  const ocf=cf("OCF",revenue),capex=cf("CAPEX",revenue),fcf=ocf!==null&&capex!==null&&capex>=0?ocf-capex:null;
  const cashBasis="Discrete or same fiscal-start cumulative difference; prior filing when derived";
  for(const [id,v] of [["OCF",ocf],["CAPEX",capex]] as const)if(v!==null&&(id!=="CAPEX"||v>=0)&&!series[id].some(x=>same(x,revenue)))add(id,revenue,basis,v,cashBasis);
  const combined=cf("DA",revenue),depr=cf("DEPRECIATION",revenue),amort=cf("AMORTIZATION",revenue);
  const da=combined!==null&&combined>=0&&(amort===null||combined>=amort)?combined:depr!==null&&depr>=0&&amort!==null&&amort>=0?depr+amort:null;
  if(da!==null&&da>=0){add("DA",revenue,basis,da,"Reported combined D&A or matched depreciation plus intangible amortization; "+cashBasis);if(da>0&&capex!==null&&capex>=0)add("CAPEX_DA",revenue,basis,capex/da,"Cash PP&E capex / reported D&A; not maintenance capex","multiple");}
  if(ocf!==null&&ocf>0&&fcf!==null)add("FCF_OCF",revenue,basis,100*fcf/ocf,"Cash FCF / operating cash flow","percent");
  if(capex!==null&&capex>=0&&revenue.val>0)add("CAPEX_REVENUE",revenue,basis,100*capex/revenue.val,"Cash PP&E capex / revenue; "+cashBasis,"percent");
  if(fcf!==null){add("FCF",revenue,basis,fcf,"OCF less cash PP&E capex; "+cashBasis);if(revenue.val>0)add("FCF_MARGIN",revenue,basis,100*fcf/revenue.val,"Cash FCF / revenue","percent");}
  for(const [id,numerator] of [["GROSS_MARGIN","GROSS_PROFIT"],["OPERATING_MARGIN","OPERATING_INCOME"]]){const n=series[numerator].find(f=>same(f,revenue));if(n&&revenue.val>0)add(id,revenue,basis,100*n.val/revenue.val,n.tag+" / revenue","percent");}
  const candidates=series.REVENUE.filter(f=>f.start&&Math.abs(days(f.start,f.end)-days(revenue.start!,revenue.end))<=10&&Date.parse(revenue.end)-Date.parse(f.end)>=350*86400000&&Date.parse(revenue.end)-Date.parse(f.end)<=385*86400000&&f.accn===revenue.accn);
  if(candidates.length===1&&candidates[0].val>0)add("REVENUE_GROWTH",revenue,basis,100*(revenue.val/candidates[0].val-1),"Same-filing comparable period revenue growth","percent");
  if(candidates.length===1&&candidates[0].val>0&&revenue.val>0){
   const p=candidates[0],get=(id:string,r:Fact)=>series[id].find(x=>same(x,r))?.val??null,pc=cf("CAPEX",p),po=cf("OCF",p),pf=pc!==null&&pc>=0&&po!==null?po-pc:null;
   const yoy=(id:string,v:number|null,old:number|null,definition:string)=>{if(v!==null&&old!==null&&old>0)add(id,revenue,basis,100*(v/old-1),definition,"percent");};
   yoy("EPS_GROWTH",get("EPS",revenue),get("EPS",p),"GAAP diluted EPS YoY; positive comparable base");
   yoy("FCF_GROWTH",fcf,pf,"Cash FCF YoY; positive comparable base; growth is not cash level");
   yoy("CAPEX_GROWTH",capex!==null&&capex>=0?capex:null,pc!==null&&pc>=0?pc:null,"Cash PP&E capex YoY");
   const delta=(id:string,v:number|null,old:number|null,definition:string)=>{if(v!==null&&old!==null)add(id,revenue,basis,100*(v/revenue.val-old/p.val),definition,"percent");};
   delta("GROSS_MARGIN_CHANGE",get("GROSS_PROFIT",revenue),get("GROSS_PROFIT",p),"Gross margin YoY change in percentage points");
   delta("FCF_MARGIN_CHANGE",fcf,pf,"Cash FCF margin YoY change in percentage points");
   delta("CAPEX_REVENUE_CHANGE",capex!==null&&capex>=0?capex:null,pc!==null&&pc>=0?pc:null,"Cash capex intensity YoY change in percentage points");
   if(basis==="FY"){
    const cap=(date:string)=>{const v=["EQUITY","DEBT_CURRENT","DEBT_NONCURRENT","CASH"].map(id=>series[id].find(x=>x.end===date&&x.accn===revenue.accn)?.val);if(v.some(x=>x===undefined)||v.slice(1).some(x=>x!<0))return null;const z=v[0]!+v[1]!+v[2]!-v[3]!;return z>0?z:null;};
    const n=(r:Fact)=>{const op=get("OPERATING_INCOME",r),pre=get("PRETAX",r),tax=get("TAX",r);return op!==null&&pre!==null&&pre>0&&tax!==null&&tax>=0&&tax<=pre?op*(1-tax/pre):null;};
    const begin=cap(new Date(Date.parse(revenue.start!)-86400000).toISOString().slice(0,10)),finish=cap(revenue.end),np=n(revenue),prior=n(p);
    const debtAt=(date:string)=>{const x=series.DEBT_CURRENT.find(f=>f.end===date&&f.accn===revenue.accn)?.val,y=series.DEBT_NONCURRENT.find(f=>f.end===date&&f.accn===revenue.accn)?.val;return x!==undefined&&y!==undefined&&x>=0&&y>=0?x+y:null;};
    const db=debtAt(new Date(Date.parse(revenue.start!)-86400000).toISOString().slice(0,10)),de=debtAt(revenue.end),interest=get("INTEREST",revenue);
    if(db!==null&&de!==null&&db>0){add("LONG_TERM_DEBT_GROWTH",revenue,basis,100*(de/db-1),"Annual change in current + noncurrent long-term debt, not total debt","percent");if(interest!==null&&interest>=0)add("HISTORICAL_DEBT_COST_PROXY",revenue,basis,100*interest/((db+de)/2),"Reported interest expense / average long-term debt; historical proxy, not marginal borrowing rate","percent");}
    if(begin!==null&&finish!==null&&np!==null){add("NOPAT_PROXY",revenue,basis,np,"Operating income after reported effective tax; estimated NOPAT");add("INVESTED_CAPITAL_PROXY",revenue,basis,(begin+finish)/2,"Average equity + matched long-term debt minus cash; excludes separately reported leases/short borrowing");add("ROIC_PROXY",revenue,basis,100*np/((begin+finish)/2),"Annual NOPAT / average equity + long-term debt minus cash; excludes separate leases and short borrowing","percent");if(prior!==null&&finish>begin)add("INCREMENTAL_ROIC_PROXY",revenue,basis,100*(np-prior)/(finish-begin),"Annual change in NOPAT / positive change in period-end capital; not project ROIC; excludes separate leases and short borrowing","percent");}
   }
  }
 }
 const cash=latest(series.CASH),lastRevenue=latest(series.REVENUE),reference=[cash?.end,lastRevenue?.end].filter(Boolean).sort().at(-1)??"";
 // A successful scrape does not make an ancient balance-sheet fact current.
 const currentBalance=(f:Fact)=>Date.parse(f.end)>=Date.parse(reference)-120*86400000;
 if(cash&&currentBalance(cash))add("CASH",cash,"POINT_IN_TIME",cash.val,"Cash and cash equivalents at period end");
 // Match both long-term-debt components to one filing and balance-sheet date. Not total debt.
 const debt=latest(series.DEBT_NONCURRENT.filter(f=>series.DEBT_CURRENT.some(g=>same(f,g)&&g.val>=0)&&f.val>=0));
 if(debt&&currentBalance(debt)){const current=series.DEBT_CURRENT.find(g=>same(debt,g))!;add("LONG_TERM_DEBT",debt,"POINT_IN_TIME",debt.val+current.val,"Current plus noncurrent long-term debt; not total borrowing or lease liabilities");}
 // Require explicit short-term borrowing fact; absence does not mean zero.
 const totalDebt=latest(series.DEBT_NONCURRENT.filter(f=>f.val>=0&&series.DEBT_CURRENT.some(g=>same(f,g)&&g.val>=0)&&series.SHORT_DEBT.some(g=>same(f,g)&&g.val>=0)));
 if(totalDebt&&currentBalance(totalDebt)){const current=series.DEBT_CURRENT.find(g=>same(totalDebt,g))!,short=series.SHORT_DEBT.find(g=>same(totalDebt,g))!;add("DEBT",totalDebt,"POINT_IN_TIME",totalDebt.val+current.val+short.val,"Book long-term debt including current maturities plus explicitly reported short-term borrowings; excludes separately reported leases");}
 const fair=latest(series.LT_FAIR_VALUE.filter(f=>f.val>=0));if(fair&&currentBalance(fair))add("LONG_TERM_DEBT_FAIR_VALUE",fair,"POINT_IN_TIME",fair.val,"Reported fair value of long-term debt at balance-sheet date; not live total debt value");
 const dei=obj(obj(p.facts).dei),cover=latest(facts(dei,["EntityCommonStockSharesOutstanding"],now,true,"shares").filter(f=>f.val>0)),balanceShares=latest(series.SHARES.filter(f=>f.val>0));
 const shares=latest([cover,balanceShares].filter((f):f is Fact=>!!f));
 if(shares&&currentBalance(shares))add("COMMON_SHARES",shares,"POINT_IN_TIME",shares.val,"Reported common shares outstanding ("+shares.tag+"); share-class identity requires separate validation","shares");
 if(!metrics.length)throw Error("No admitted SEC facts");
 return {id:"US:"+symbol,name,theme,currency:"USD",metrics};
}
export async function fetchSecCompanyFacts(symbol:Symbol,contact:string,transport:typeof fetch,now:Date){
 if(!contact.includes("@")||contact.length>200)throw Error("SEC contact required");
 const u=new URL("https://data.sec.gov/api/xbrl/companyfacts/CIK"+SEC_FACT_ISSUERS[symbol][0]+".json");
 return parseSecCompanyFacts(symbol,JSON.parse(await boundedText(u,transport,{"User-Agent":contact,accept:"application/json"},16000000)),now);
}
