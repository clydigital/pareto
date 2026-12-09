import {RADAR_PAIRS,type RadarRead,type RadarCheck} from "../core/bluebelly-divergence-radar.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
export const RELATIONSHIP_VERSION="pareto-market-relationships/1";
// Existing radar owns measurement, calendar alignment and trigger thresholds.
// This registry adds conditional interpretation, never a second signal engine.
const families:Record<string,{expectation:string;rival:string;assets:string[];lens:string}>={
 Rotation:{expectation:"In a broadening risk-on recovery cyclical leadership and participation should improve, not merely headline index prices.",rival:"Sector-specific earnings, valuation, constituent concentration or positioning may explain relative performance without capital-flow proof.",assets:["SPX"],lens:"CAPITAL_COMPETITION"},
 AI:{expectation:"Funded AI demand and sustainable cash conversion should support relevant supplier and customer leadership over time.",rival:"Share shifts, multiple compression, concentration and financing stress can coexist with strong realized demand.",assets:["NDX","SEMIS"],lens:"DEMAND_PROFITABILITY"},
 Participation:{expectation:"A sustainable broad recovery should include equal-weight and smaller-cap participation, improving breadth and orderly credit.",rival:"Large-cap earnings leadership, differing sector weights and funding sensitivity can produce narrow gains without systemic stress.",assets:["SPX","NDX"],lens:"CAPITAL_COMPETITION"},
 Consumer:{expectation:"Improving underlying consumer demand should be supported by discretionary participation and actual volumes, not just concentrated headline ETF gains.",rival:"Mega-cap weights, tariff effects, discounting or company-specific earnings can distort the sector comparison.",assets:["SPX"],lens:"DEMAND_PROFITABILITY"},
 Credit:{expectation:"A durable equity recovery should coexist with stable or narrowing credit spreads; duration-adjusted credit evidence matters.",rival:"HYG/LQD duration and composition differ; a price gap is not an OAS change. Rate shocks and issuer concentration can dominate.",assets:["SPX","NDX"],lens:"ECONOMIC_TRANSMISSION"},
 Rates:{expectation:"Restrictive real rates and financing costs generally constrain long-duration valuations, conditional on earnings and the origin of the yield move.",rival:"Growth expectations, inflation, term premium, pre-event pricing and duration differences can dominate.",assets:["SPX","NDX","XAUUSD"],lens:"ECONOMIC_TRANSMISSION"},
 Commodities:{expectation:"Cyclical industrial demand and monetary hedging can diverge; physical demand and inventories should corroborate any growth interpretation.",rival:"Futures rolls, supply disruptions, FX, positioning and ETF structure can move the proxies independently.",assets:["XAUUSD"],lens:"DEMAND_PROFITABILITY"},
 "FX / metals":{expectation:"Higher real yields and a stronger dollar typically constrain gold; relative policy repricing can support currency carry, all else equal.",rival:"Hedging, positioning, priced-in policy, safe-haven demand and proxy composition can override conventional relationships.",assets:["XAUUSD","USDJPY","EURUSD"],lens:"ECONOMIC_TRANSMISSION"},
 Energy:{expectation:"Energy earnings should reflect physical balances and product margins; financial crude and related equity prices need not move together.",rival:"Refining margins, inventories, supply risk, company hedging and demand shifts can break the headline crude relationship.",assets:["SPX"],lens:"DEMAND_PROFITABILITY"},
 Liquidity:{expectation:"Broad deleveraging should transmit across independent risk assets, credit and volatility rather than one isolated price series.",rival:"Asset-specific positioning, differing market hours and options hedging may explain the discrepancy.",assets:["SPX","NDX"],lens:"TIMING_EXHAUSTION"}
};
const mixed={
 "gold-real-yield":{a:"gold-proxy",b:"us10y-real",unit:"bp",minPrice:1.5,minLevel:10,expected:"Gold generally faces pressure from rising real yields, conditional on USD and hedging demand.",rival:"Dollar weakness, defensive demand, short covering and positioning may override the rate channel."},
 "equities-volatility":{a:"spx-proxy",b:"vix",unit:"vol pts",minPrice:1.5,minLevel:2,expected:"Equity advances ordinarily coexist with easing implied volatility; rising volatility may flag hedging pressure.",rival:"Event-risk hedges, option positioning and volatility term structure may explain co-movement."},
 "equities-hy":{a:"spx-proxy",b:"hy-oas",unit:"bp",minPrice:1.5,minLevel:15,expected:"A sustainable equity rebound normally requires credit spreads not to widen materially.",rival:"Credit-sector composition, liquidity, isolated borrower stress and differing observation clocks can weaken the link."}
} as const;
const day=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))?x:null;
const value=(c:RadarCheck,label:string,unit:string)=>{const m=c.metrics.filter(x=>x.label===label&&x.unit===unit);return m.length===1&&Number.isFinite(m[0].value)?m[0].value:null;};
const mixedRule=(id:string)=>Object.hasOwn(mixed,id)?mixed[id as keyof typeof mixed]:null;
export function relationshipDefinition(c:RadarCheck){
 const pair=RADAR_PAIRS.find(p=>p.id===c.id),m=mixedRule(c.id),family=families[c.family];
 if(!family)return null;
 // Explicit source identities retain proxy distinctions. Dynamic sector,
 // breadth, OAS and curve checks continue to use the original radar IDs.
 const instruments=pair?[pair.a,pair.b]:m?[m.a,m.b]:c.id==="yield-curve"?["us2y","us30y"]:c.id.startsWith("breadth-")?[c.id.slice(8)]:c.id.endsWith("-broad")?[c.id.slice(0,-6),"spx-proxy"]:[c.id];
 return {id:c.id,family:c.family,title:c.title,instruments,expectation:m?.expected??family.expectation,countercase:m?.rival??family.rival,nextTest:c.nextTest,affectedAssets:family.assets,lens:family.lens,method:m?"MATCHED_NATIVE_UNITS":"EXISTING_RADAR",threshold:m?{pricePercent:m.minPrice,level:m.minLevel,levelUnit:m.unit}:pair?{relativeGapPP:pair.threshold}:null,expectationBasis:"CONDITIONAL_HEURISTIC_NOT_FROZEN_FORECAST"};
}
export function reviewRelationships(radar:RadarRead,now:Date){
 const expected=expectedHomeEtfSession(now),seen=new Set<string>();
 const records=radar.checks.slice(0,100).flatMap(c=>{
  const d=relationshipDefinition(c);if(!d||seen.has(c.id))return [];seen.add(c.id);
  const asOf=day(c.asOf),current=!!expected&&asOf===expected;
  const sources=c.sources.filter(s=>{try{const u=new URL(s.url);return u.protocol==="https:"&&!u.username&&!u.password&&!Array.from(u.searchParams.keys()).some(k=>/token|api.?key|password|secret|signature|credential|auth/i.test(k));}catch{return false;}});
  const leads=radar.leads.filter(l=>(l.id===c.id||l.id===c.id+"-corr")&&l.asOf===asOf);
  const m=mixedRule(c.id),price=m?value(c,"5D price return","%"):null,level=m?value(c,"5D level change",m.unit):null;
  const tension=!!m&&price!==null&&level!==null&&price*level>0&&Math.abs(price)>=m.minPrice&&Math.abs(level)>=m.minLevel;
  const usable=!!asOf&&c.historyAvailable&&sources.length>0;
  const shortWindow=current&&c.windowBasis==="BULK_COMPLETED_CLOSE"&&sources.length>0&&c.windows.some(w=>w.asOf===expected&&[w.left,w.right,w.gap].every(Number.isFinite));
  const status=shortWindow&&!usable?"SHORT_WINDOW_ONLY":!usable?"UNAVAILABLE":!current?"DATED_ONLY":m&&tension&&leads.length?"CONDITIONAL_TENSION":!m&&leads.length?"MEASURED_CHANGE":"NO_TRIGGER";
  // A same-direction heuristic is not a verified event contradiction.
  // No invented event time or primary-source receipt IDs; source day precision.
  const observations=usable?c.metrics.filter(x=>Number.isFinite(x.value)).slice(0,24):[];
  return [{...d,asOf,expectedSession:expected,status,sources,observations,windows:usable||shortWindow?c.windows:[],observedSummary:leads.map(l=>l.summary).join(" ").slice(0,800),candidateEventKey:asOf?"relationship:"+c.id+":"+asOf:null,evidenceClass:"INDICATIVE_MEASUREMENT",rights:"LOCAL_ONLY",nextAction:status==="CONDITIONAL_TENSION"||status==="MEASURED_CHANGE"?"INVESTIGATE":["UNAVAILABLE","DATED_ONLY","SHORT_WINDOW_ONLY"].includes(status)?"CHECK_COVERAGE":"NO_ACTION"}];
 });
 // Preserve one lead per relationship, diversify families, at most four
 // candidate questions. Actual attention allocation happens after research
 // qualification; do not reserve a contradiction slot on heuristic alone.
 const candidates=records.filter(r=>r.nextAction==="INVESTIGATE").sort((a,b)=>Number(b.status==="CONDITIONAL_TENSION")-Number(a.status==="CONDITIONAL_TENSION")||a.id.localeCompare(b.id));
 const familiesSeen=new Set<string>(),first= candidates.filter(r=>{if(familiesSeen.has(r.family))return false;familiesSeen.add(r.family);return true;});
 const shortlist=[...first,...candidates.filter(r=>!first.includes(r))].slice(0,4).map(r=>r.id);
 return {version:RELATIONSHIP_VERSION,asOf:now.toISOString(),expectedSession:expected,records,shortlist,coverage:{total:records.length,current:records.filter(r=>!["UNAVAILABLE","DATED_ONLY","SHORT_WINDOW_ONLY"].includes(r.status)).length,shortWindowCurrent:records.filter(r=>r.status==="SHORT_WINDOW_ONLY").length,dated:records.filter(r=>r.status==="DATED_ONLY").length,missing:records.filter(r=>r.status==="UNAVAILABLE").length,candidates:candidates.length},status:"SHADOW_LOCAL_ONLY"};
}
