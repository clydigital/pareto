import {readCpiReleases} from "../web/cpi-release.js";
import {readFedDecision} from "../collectors/fed-policy-decision.ts";
import {etDate} from "../web/calendar-values.js";
import {MY_CYCLE_SPECS} from "../collectors/malaysia-cycle.ts";
import {petroleumSpecs} from "../collectors/eia-weekly.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "./bluebelly-us-equity-trading-calendar.ts";
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const num=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const day=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const stamp=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
export function safeSource(x:unknown):x is string{if(typeof x!=="string"||x.length>2048)return false;try{const u=new URL(x);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}}
const label=(x:unknown,n=180):x is string=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const rates=[["US02Y","US 2Y nominal","year2"],["US10Y","US 10Y nominal","year10"],["US30Y","US 30Y nominal","year30"]] as const;
type RateRow={date:string;year2:number;year10:number;year30:number;year5?:number};
export function parseNominal(raw:unknown,now:Date){
 const r=obj(raw),at=stamp(r.retrievedAt);
 if(!["FMP","US Treasury"].includes(String(r.provider))||!Number.isFinite(at)||at>+now||!Array.isArray(r.payload)||r.payload.length>1000)return null;
 const seen=new Set<string>(),rows:RateRow[]=[];
 for(const x of r.payload){const a=obj(x);if(!day(a.date)||Date.parse(a.date)>at||seen.has(a.date)||![a.year2,a.year10,a.year30].every(v=>num(v)&&v>=-5&&v<=30))return null;seen.add(a.date);rows.push({date:a.date,year2:a.year2 as number,year10:a.year10 as number,year30:a.year30 as number,...(num(a.year5)&&a.year5>=-5&&a.year5<=30?{year5:a.year5}:{})});}
 return {provider:r.provider as string,rows:rows.sort((a,b)=>a.date.localeCompare(b.date)),retrievedAt:r.retrievedAt as string};
}
const specs=[
 ["US_INITIAL_CLAIMS","Initial jobless claims","thousands","weekly"],["US_CONTINUING_CLAIMS","Continuing jobless claims","thousands","weekly"],["US_WAGE_GROWTH","Average hourly earnings YoY","percent","monthly"],["US_REAL_GDP","Real GDP growth · annualized QoQ","percent","quarterly"],["US_BUILDING_PERMITS","Building permits · annualized","thousands","monthly"],["US_CORPORATE_PROFITS","Corporate profits after tax YoY","percent","quarterly"],["US_LENDING_STANDARDS","Net banks tightening C&I lending standards · large and middle-market firms","percent","quarterly"],
 ["US05Y_REAL","US 5Y real yield","percent","daily"],["US07Y_REAL","US 7Y real yield","percent","daily"],["US20Y_REAL","US 20Y real yield","percent","daily"],["US30Y_REAL","US 30Y real yield","percent","daily"],["US05Y_BREAKEVEN","US 5Y breakeven inflation","percent","daily"],["US5Y5Y_INFLATION","US 5Y5Y forward inflation compensation","percent","daily"],["US05Y_NOMINAL","US 5Y nominal yield","percent","daily"],["US02Y_NOMINAL_MONTHLY","US 2Y nominal · monthly average","percent","monthly"],["US02Y_EXPECTED_INFLATION","US 2Y expected inflation · Cleveland Fed model","percent","monthly"],
 ["US10Y_REAL","US 10Y real yield","percent","daily"],["JP02Y","Japan 2Y government yield","percent","daily"],["DE02Y","Germany 2Y government yield","percent","daily"],
 ["US_CPI_YOY","US CPI YoY · calculated SA","percent","monthly"],["US_CORE_CPI_YOY","US core CPI YoY · calculated SA","percent","monthly"],["US_PCE_YOY","US PCE YoY","percent","monthly"],["US_CORE_PCE_YOY","US core PCE YoY","percent","monthly"],["US_PAYROLLS","US nonfarm payroll change","thousands","monthly"],["US_UNEMPLOYMENT","US unemployment","percent","monthly"],["US_ISM_MFG","US ISM manufacturing PMI","index","monthly"],["US_ISM_SERVICES","US ISM services PMI","index","monthly"],["US_PHILLY_ORDERS","Philadelphia Fed · current manufacturing new orders","index","monthly"],["US_PHILLY_FUTURE_ORDERS","Philadelphia Fed · future manufacturing new orders","index","monthly"],["US_DALLAS_SERVICES_REVENUE","Dallas Fed · current services revenue","index","monthly"],["US_DALLAS_SERVICES_FUTURE_REVENUE","Dallas Fed · future services revenue","index","monthly"],["EU_HICP_YOY","Euro area HICP YoY","percent","monthly"],["JP_CPI_YOY","Japan CPI YoY","percent","monthly"],["FED_UPPER","Fed target upper bound","percent","policy"],["ECB_DEPOSIT","ECB deposit rate","percent","policy"],["BOJ_POLICY","BOJ policy rate","percent","policy"],["US_HY_OAS","US high-yield OAS","percent","daily"],["US_CCC_OAS","US CCC & lower OAS","percent","daily"],["US10Y_BREAKEVEN","US 10Y breakeven inflation","percent","daily"],["FED_ASSETS","Fed total assets","usd_billions","weekly"],["US_TGA","Treasury General Account · weekly average","usd_billions","weekly"],["US_RESERVES","Reserve balances · weekly average","usd_billions","weekly"],["US_RRP","Overnight reverse repo","usd_billions","daily"],["US_CPI_MOM","US CPI MoM · SA","percent","monthly"],["US_CORE_CPI_MOM","US core CPI MoM · SA","percent","monthly"],["US_PCE_MOM","US PCE MoM","percent","monthly"],["US_CORE_PCE_MOM","US core PCE MoM","percent","monthly"],["US_PPI_MOM","US final demand PPI MoM · SA","percent","monthly"],["US_JOB_OPENINGS","US job openings","thousands","monthly"],["US_HIRES","US hires","thousands","monthly"],["US_SEPARATIONS","US separations","thousands","monthly"],["WTI_SPOT","WTI Cushing spot","usd_barrel","daily"],["BRENT_SPOT","Brent Europe spot","usd_barrel","daily"],["MY_USDMYR_BNM","USD/MYR · BNM 17:00 midpoint","myr_per_usd","mydaily"],["MY_SGDMYR_BNM","SGD/MYR · BNM 17:00 midpoint","myr_per_sgd","mydaily"],["MY_CPI_MOM","Malaysia CPI MoM","percent","monthly"],["MY_CPI_YOY","Malaysia CPI YoY","percent","monthly"],["MY_UNEMPLOYMENT","Malaysia unemployment","percent","monthly"],["MY_LABOUR_PARTICIPATION","Malaysia labour force participation","percent","monthly"],["MY_EMPLOYED","Malaysia employed persons","thousands","monthly"],...MY_CYCLE_SPECS,["US_IPI_YOY","US industrial production YoY · SA","percent","monthly"],["US_CAPACITY_UTIL","US capacity utilization · SA","percent","monthly"],["US_REAL_RETAIL_YOY","US real retail sales YoY · SA","percent","monthly"],["US_CORE_CAPGOODS_YOY","US core capital goods orders YoY · nominal SA","percent","monthly"],["US_M2_YOY","US M2 YoY · SA","percent","monthly"],["US_CI_LOANS_YOY","US commercial and industrial loans YoY · SA","percent","monthly"],["US_HOUSING_STARTS_YOY","US housing starts YoY · SA","percent","monthly"],...petroleumSpecs.map(s=>[...s,"weekly"] as const)
] as const;
type Datum={id:string;value:number;date:string;publishedAt:string;source:string;url:string;unit:string};
function parseExtra(raw:unknown,now:Date):Datum[]{
 if(!Array.isArray(raw)||raw.length>10000)return [];
 const rows:Datum[]=[];
 for(const x of raw){const r=obj(x),s=specs.find(s=>s[0]===r.id),t=stamp(r.publishedAt);
 if(!s||r.unit!==s[2]||!num(r.value)||!day(r.date)||!Number.isFinite(t)||t>+now||Date.parse(r.date)>t||!label(r.source)||!safeSource(r.url))continue;
 rows.push({id:s[0],value:r.value,date:r.date,publishedAt:r.publishedAt as string,source:r.source,url:r.url,unit:s[2]});}
 return rows;
}
const rounded=(n:number)=>Math.round(n*10000)/10000;
type Metric={id:string;label:string;value:number|null;unit:string;date:string|null;status:string;source:string;url:string|null;change1:number|null;change3:number|null;change5:number|null;changeUnit:string};
// Reference-month freshness is not retrieval freshness. Use only recent,
// source-identified official calendars with an explicit reference month.
// Calendar evidence describes the expected period, not an actual/first print.
export function expectedSlowReleaseMonth(id:string,raw:unknown,now:Date):string|null{
 const jolts=["US_JOB_OPENINGS","US_HIRES","US_SEPARATIONS"].includes(id),pce=["US_PCE_MOM","US_CORE_PCE_MOM","US_PCE_YOY","US_CORE_PCE_YOY"].includes(id);
 if(!jolts&&!pce)return null;
 const c=obj(raw),events=c.version===1&&Array.isArray(c.events)&&c.events.length<=500?c.events:[];
 const months=["January","February","March","April","May","June","July","August","September","October","November","December"];
 const candidates:{at:number,period:string}[]=[];
 for(const x of events){
  const e=obj(x),at=stamp(e.scheduledAt),checked=stamp(e.scheduleCheckedAt);
  if(e.region!=="US"||typeof e.title!=="string"||!safeSource(e.scheduleUrl)||!Number.isFinite(at)||!Number.isFinite(checked)||checked>+now||+now-checked>14*86400000||at<+now-90*86400000||at>+now+45*86400000)continue;
  const u=new URL(e.scheduleUrl);
  if(jolts?!(u.hostname==="www.bls.gov"&&/^(?:JOLTS|Job Openings and Labor Turnover)/i.test(e.title)):!(u.hostname==="www.bea.gov"&&/^Personal Income and Outlays(?:,|$)/i.test(e.title)))continue;
  const pattern=new RegExp("\\b("+months.join("|")+")\\s+(20\\d{2})\\b","gi");
  const found=[...new Set([...String(e.period??"").matchAll(pattern),...e.title.matchAll(pattern)].map(m=>m[2]+"-"+String(months.findIndex(n=>n.toLowerCase()===m[1].toLowerCase())+1).padStart(2,"0")+"-01"))];
  if(found.length!==1||!day(found[0])||Date.parse(found[0])>=at)continue;
  candidates.push({at,period:found[0]});
 }
 const past=candidates.filter(x=>x.at<=+now).map(x=>x.period).sort().at(-1);
 const next=candidates.filter(x=>x.at>+now).sort((a,b)=>a.at-b.at)[0];
 // A verified upcoming reference month can establish the preceding expected
 // month, but it cannot establish a release value or exact publication clock.
 const prev=next?new Date(Date.UTC(+next.period.slice(0,4),+next.period.slice(5,7)-2,1)).toISOString().slice(0,10):null;
 return [past,prev].filter((x):x is string=>typeof x==="string").sort().at(-1)??null;
}
function metric(id:string,label:string,rows:{date:string;value:number;source:string;url:string}[],now:Date,freq:string,calendar?:unknown):Metric{
 const sorted=[...rows].sort((a,b)=>a.date.localeCompare(b.date)),last=sorted.at(-1),expected=expectedHomeEtfSession(now);
 const expectedMonth=freq==="monthly"?expectedSlowReleaseMonth(id,calendar,now):null;
 const status=!last?"UNAVAILABLE":freq==="mydaily"?(+now-Date.parse(last.date+"T09:00:00Z")<=96*3600000?"LATEST_PUBLISHED_OBSERVATION":"STALE_OR_LAGGED"):freq==="daily"?(expected&&last.date>=expected?"LATEST_AVAILABLE":"STALE_OR_LAGGED"):freq==="weekly"?(+now-Date.parse(last.date)<=14*86400000?"LATEST_RELEASE":"STALE_OR_LAGGED"):freq==="quarterly"?(+now-Date.parse(last.date)<=185*86400000?"LATEST_RELEASE":"STALE_OR_LAGGED"):freq==="monthly"?(expectedMonth&&last.date<=expectedMonth?(last.date===expectedMonth?"LATEST_RELEASE":"STALE_OR_LAGGED"):(+now-Date.parse(last.date)<=62*86400000?"LATEST_RELEASE":"STALE_OR_LAGGED")):(+now-Date.parse(last.date)<=14*86400000?"LATEST_REPORTED_POLICY":"STALE_OR_LAGGED");
 const delta=(n:number)=>{
 if(!last||status==="STALE_OR_LAGGED"||freq!=="daily")return null;
 // Only calculate N-session changes when every intervening session is verified.
 // Foreign government yield series use different calendars: no guessed changes.
 if(["WTI_SPOT","BRENT_SPOT","US_RRP","JP02Y","DE02Y","US_JP_2Y","US_DE_2Y"].includes(id))return null;
 const recent:string[]=[];
 for(let t=Date.parse(last.date);recent.length<=n;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028")return null;if(scheduledUsEquityCloseHourET(d)!==null)recent.push(d);}
 const actual=sorted.slice(-n-1);if(actual.length!==n+1||actual.some((r,i)=>r.date!==recent[n-i]))return null;
 return rounded((last.value-actual[0].value)*(freq==="daily"?100:1));
 };
 return {id,label,value:last?.value??null,unit:"percent",date:last?.date??null,status,source:last?.source??"Not connected",url:last?.url??null,change1:delta(1),change3:delta(3),change5:delta(5),changeUnit:"bps"};
}

const LIQUIDITY_SPECS=[["FED_ASSETS","WALCL"],["US_TGA","WTREGEN"],["US_RRP","RRPONTSYD"],["US_RESERVES","WRESBAL"]] as const;
const liquidRound=(v:number)=>Math.round(v*1000)/1000;
// Weekly proxy uses Wednesday WALCL, week-average WTREGEN, and Wednesday RRP.
// All values already normalized to USD billions. WRESBAL is a cross-check, not a subtraction.
export function systemLiquidity(observations:Datum[],now:Date){
 const maps=LIQUIDITY_SPECS.map(([id,ticker])=>{
  const rows=new Map<string,Datum>(),conflicts=new Set<string>();
  for(const r of observations.filter(x=>x.id===id&&x.unit==="usd_billions"&&x.url==="https://fred.stlouisfed.org/series/"+ticker&&num(x.value)&&x.value>=0&&day(x.date)&&Number.isFinite(stamp(x.publishedAt))&&stamp(x.publishedAt)<=+now&&Date.parse(x.date)<=stamp(x.publishedAt)).sort((a,b)=>stamp(a.publishedAt)-stamp(b.publishedAt))){
   const p=rows.get(r.date);if(p&&p.publishedAt===r.publishedAt&&p.value!==r.value)conflicts.add(r.date);else if(!p||stamp(r.publishedAt)>stamp(p.publishedAt)){rows.set(r.date,r);conflicts.delete(r.date);}
  }
  for(const d of conflicts)rows.delete(d);return rows;
 });
 const [assets,tga,rrp,reserves]=maps;
 const history=[...assets.keys()].filter(d=>new Date(d).getUTCDay()===3&&tga.has(d)&&rrp.has(d)).sort().map(date=>{
  const a=assets.get(date)!.value,t=tga.get(date)!.value,r=rrp.get(date)!.value;
  return {date,assets:a,tga:t,rrp:r,net:liquidRound(a-t-r),reserves:reserves.get(date)?.value??null};
 });
 const last=history.at(-1)??null;
 const change=(weeks:number)=>{
  if(!last)return null;const target=new Date(Date.parse(last.date)-weeks*7*86400000).toISOString().slice(0,10),old=history.find(x=>x.date===target);
  if(!old)return null;
  const a=liquidRound(last.assets-old.assets),t=liquidRound(old.tga-last.tga),r=liquidRound(old.rrp-last.rrp);
  return {from:target,net:liquidRound(a+t+r),assets:a,tga:t,rrp:r,reserves:last.reserves===null||old.reserves===null?null:liquidRound(last.reserves-old.reserves)};
 };
 const sources=LIQUIDITY_SPECS.map(([id,ticker],i)=>{const latest=[...maps[i].values()].sort((a,b)=>a.date.localeCompare(b.date)).at(-1);return {id,ticker,date:latest?.date??null,value:latest?.value??null,observedAt:latest?.publishedAt??null};});
 return {version:1,basis:"WEDNESDAY_MIXED_BASIS_USD_BN",asOf:last?.date??null,status:!last?"UNAVAILABLE":+now-Date.parse(last.date)>9*86400000?"STALE_OR_LAGGED":"LATEST_STORED_WEEK",latest:last,changes:{w1:change(1),w4:change(4),w13:change(13)},history:history.slice(-52),sources};
}

export function macroConditions(raw:unknown,now:Date,calendar?:unknown){
 const input=obj(raw),nominal=parseNominal(input.nominal,now),extra=parseExtra(input.observations,now);
 // Verified policy directives can be known before their effective day. Never
 // relabel the announcement retrieval as a later observation or backtest vintage.
 const decision=readFedDecision(input.fedDecision,now);
 const effective=!!decision&&decision.effectiveDate<=etDate(+now);
 const mirror=extra.filter(r=>r.id==="FED_UPPER"&&r.url==="https://fred.stlouisfed.org/series/DFEDTARU").sort((a,b)=>a.date.localeCompare(b.date)||stamp(a.publishedAt)-stamp(b.publishedAt)).at(-1);
 let policyBasis="UNAVAILABLE";
 if(decision){
  if(!effective)policyBasis="ANNOUNCED_NOT_EFFECTIVE";
  else if(!mirror||mirror.date<decision.effectiveDate){
   extra.push({id:"FED_UPPER",value:decision.upper,date:decision.effectiveDate,publishedAt:decision.observedAt,source:"Federal Reserve implementation directive (observed by)",url:decision.implementationUrl,unit:"percent"});
   policyBasis="OFFICIAL_DIRECTIVE_MIRROR_LAG";
  }else policyBasis=mirror.value===decision.upper?"MIRROR_AGREES":"MIRROR_DISAGREES_REVIEW";
 }
 const url=nominal?.provider==="US Treasury"?"https://home.treasury.gov/treasury-daily-interest-rate-xml-feed":"https://financialmodelingprep.com/developer/docs/stable/treasury-rates";
 const source=nominal?.provider==="US Treasury"?"US Treasury":"FMP Treasury rates";
 const rows=nominal?.rows??[];
 const series=new Map<string,{date:string;value:number;source:string;url:string}[]>();
 for(const [id,,key] of rates)series.set(id,rows.map(r=>({date:r.date,value:r[key],source,url})));
 for(const [id] of specs){
 // Latest published revision per date, but conflicts on same timestamp fail closed.
 const byDate=new Map<string,Datum>();const conflicts=new Set<string>();
 for(const r of extra.filter(x=>x.id===id).sort((a,b)=>stamp(a.publishedAt)-stamp(b.publishedAt))){const p=byDate.get(r.date);if(p&&stamp(p.publishedAt)===stamp(r.publishedAt)&&p.value!==r.value)conflicts.add(r.date);else if(!p||stamp(p.publishedAt)<stamp(r.publishedAt)){byDate.set(r.date,r);conflicts.delete(r.date);}}
 series.set(id,[...byDate.values()].filter(r=>!conflicts.has(r.date)).sort((a,b)=>a.date.localeCompare(b.date)));
 }
 const fiveNominal=new Map((series.get("US05Y_NOMINAL")??[]).map(r=>[r.date,r]));
 for(const r of rows)if(num(r.year5))fiveNominal.set(r.date,{date:r.date,value:r.year5,source,url});
 series.set("US05Y_NOMINAL",[...fiveNominal.values()]);
 const derived=[["US_REAL_10_5","US 10Y − 5Y real yield","US10Y_REAL","US05Y_REAL"],["US_REAL_30_10","US 30Y − 10Y real yield","US30Y_REAL","US10Y_REAL"],["US05Y_BREAKEVEN_PROXY","US 5Y nominal − real (proxy)","US05Y_NOMINAL","US05Y_REAL"],["US_10_2","US 10Y − 2Y","US10Y","US02Y"],["US_30_2","US 30Y − 2Y","US30Y","US02Y"],["US10Y_BREAKEVEN_PROXY","US 10Y nominal − real (proxy)","US10Y","US10Y_REAL"],["US_JP_2Y","US − Japan 2Y","US02Y","JP02Y"],["US_DE_2Y","US − Germany 2Y","US02Y","DE02Y"]] as const;
 for(const [id,,a,b] of derived){const right=new Map((series.get(b)??[]).map(r=>[r.date,r]));series.set(id,(series.get(a)??[]).flatMap(x=>{const y=right.get(x.date);return y?[{date:x.date,value:rounded(x.value-y.value),source:x.source+" / "+y.source,url:x.url}]:[];}));}
 const monthlyRight=new Map((series.get("US02Y_EXPECTED_INFLATION")??[]).map(r=>[r.date,r]));
 const monthlyReal=(series.get("US02Y_NOMINAL_MONTHLY")??[]).flatMap(x=>{const y=monthlyRight.get(x.date);return y?[{date:x.date,value:rounded(x.value-y.value),source:x.source+" / "+y.source,url:y.url}]:[];});
 const be5=new Map((series.get("US05Y_BREAKEVEN_PROXY")??[]).map(r=>[r.date,r]));
 const forward=(series.get("US10Y_BREAKEVEN_PROXY")??[]).flatMap(x=>{const y=be5.get(x.date);return y&&x.value>-100&&y.value>-100?[{date:x.date,value:rounded(100*(Math.pow(Math.pow(1+x.value/100,10)/Math.pow(1+y.value/100,5),.2)-1)),source:"Matched Treasury nominal-minus-real · forward proxy",url:x.url}]:[];});
 const metrics=[metric("US02Y_REAL_EST","US 2Y estimated real rate · monthly proxy",monthlyReal,now,"monthly"),metric("US5Y5Y_INFLATION_PROXY","US 5Y5Y inflation · Treasury-derived proxy",forward,now,"daily"),...rates.map(([id,l])=>metric(id,l,series.get(id)??[],now,"daily")),...derived.map(([id,l])=>metric(id,l,series.get(id)??[],now,"daily")),...specs.map(([id,l,unit,freq])=>({...metric(id,l,series.get(id)??[],now,freq,calendar),unit,changeUnit:unit==="usd_billions"?"USD bn":"bps"}))];
 return {metrics,cpiReleases:readCpiReleases(input.cpiReleases,+now),fedPolicyDecision:decision?{...decision,effective,basisStatus:policyBasis,mirror:mirror?{value:mirror.value,date:mirror.date,observedAt:mirror.publishedAt}:null}:null,liquidity:systemLiquidity(extra,now),coverage:{available:metrics.filter(m=>m.value!==null&&m.status!=="STALE_OR_LAGGED").length,recovered:metrics.filter(m=>m.value!==null).length,lagged:metrics.filter(m=>m.value!==null&&m.status==="STALE_OR_LAGGED").length,missing:metrics.filter(m=>m.value===null).length,total:metrics.length},note:"Published observations, not live bond quotes. JOLTS/PCE freshness uses explicit reference months from recently checked official schedules where available; schedule freshness is not first-print verification. FRED current-vintage observations are known by retrieval time, not exact original release timestamps or backtest vintages. Spreads require matching dates. Nominal-minus-real is an inflation-compensation proxy, not pure inflation expectations."};
}
