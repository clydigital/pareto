import {safeSource} from "./macro-conditions.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const str=(x:unknown,n:number):x is string=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const keys=new Set(["revenue","net_income","operating_income","diluted_eps","free_cash_flow","operating_cash_flow","capital_expenditure","cash_and_equivalents","long_term_debt","short_term_debt","gross_margin_pct","inventory","accounts_receivable","core_ffo_per_share","core_ffo_guidance_mid","same_property_noi_growth_pct","blended_rent_growth_pct","home_sales_gross_margin_pct"]);
const date=(x:unknown,now:Date)=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=+now;
export function readEarningsArchive(raw:unknown,now:Date){
 const rows=Array.isArray(raw)&&raw.length<=500?raw:[];
 const valid=rows.flatMap(x=>{
  const r=obj(x);
  if(!str(r.ticker,16)||!(/^[A-Z][A-Z0-9.-]{0,15}$/).test(r.ticker)||!str(r.company_name,120)||!str(r.fiscal_period,60)||!keys.has(r.metric_key)||!str(r.accounting_basis,80)||!str(r.period_basis,60)||!str(r.unit,30)||typeof r.value_numeric!=="number"||!Number.isFinite(r.value_numeric)||Math.abs(r.value_numeric)>1e16||!safeSource(r.source_url)||!date(r.captured_at,now))return [];
  const filing=typeof r.filing_day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(r.filing_day)&&date(r.filing_day,now)?r.filing_day:null;
  const released=date(r.released_at,now)&&Date.parse(r.released_at)<=Date.parse(r.captured_at)?r.released_at:null;
  // Keep filing day separate from an unknown exact release time.
  return [{ticker:r.ticker,company_name:r.company_name,fiscal_period:r.fiscal_period,filing_day:filing,released_at:released,result_status:str(r.result_status,30)?r.result_status:"unknown",metric_key:r.metric_key,accounting_basis:r.accounting_basis,period_basis:r.period_basis,value_numeric:r.value_numeric,unit:r.unit,source_url:r.source_url,captured_at:r.captured_at}];
 });
 const unique=[...new Map(valid.map(r=>[JSON.stringify(r),r])).values()];
 return {status:unique.length?"ARCHIVED_VERIFIED_METRICS":"UNAVAILABLE",rows:unique,issuers:new Set(unique.map(r=>r.ticker)).size,limitation:"Individual archived metrics were verified upstream. Filing review may be partial; filing day is not release timestamp. No current valuation or re-verification inferred."};
}
