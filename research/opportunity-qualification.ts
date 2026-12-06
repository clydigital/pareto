import type {EquityEmaScan,EmaObservation} from "../core/bluebelly-equity-ema.ts";
import type {Momentum} from "../core/stoch-rsi.ts";
import type {RadarRead} from "../core/bluebelly-divergence-radar.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
export const OPPORTUNITY_VERSION="pareto-opportunity-qualification/1";
export const OPPORTUNITY_KINDS=["RECOVERY_TEST","BREAKDOWN_TEST","RELATIVE_STRENGTH","ROTATION_TEST","TIMEFRAME_CONFLICT"] as const;
type Kind=typeof OPPORTUNITY_KINDS[number];
type Row={symbol:string;group:string;status:string;session:string|null;sourceUrl:string|null;price:number|null;scan:EquityEmaScan|null;momentum:Momentum[];returns:Record<string,number|null>|null};
type Candidate={id:string;eventKey:string;symbol:string;kind:Kind;session:string;conditions:string[];nextTest:string;countercase:string;sourceUrls:string[];basis:string;evidence:"INDICATIVE_RESEARCH_ONLY";destination:"INVESTIGATION"|"POWER_STACK_RESEARCH";execution:"NOT_EVALUATED"};
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const positive=(x:unknown):x is number=>finite(x)&&x>0;
const pct=(x:number)=>x.toFixed(2)+"%";
const sectorSymbols=new Set(["XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY"]);
const benchmarks:Record<string,string>={TSLA:"XLY",TTWO:"XLC",XYL:"XLI",SMR:"SPY",GRAB:"SPY",NUKZ:"SPY",SMH:"QQQ",SOXX:"QQQ",RSP:"SPY",IWM:"SPY",QQQ:"SPY"};
// Only the current, already validated history adapter's exact source paths.
// No mixed vendor, bulk close-only, quote, or broker CFD vs cash comparisons.
function provider(r:Row){
 if(r.sourceUrl==="https://twelvedata.com/docs#time-series")return "twelve-data";
 if(r.sourceUrl==="https://finance.yahoo.com/quote/"+r.symbol+"/history/")return "yahoo-secondary";
 return null;
}
function current(r:Row,session:string|null){
 return !!session&&r.status==="INDICATIVE"&&r.session===session&&positive(r.price)&&!!provider(r)&&r.scan?.asOf===session&&r.scan.recentSessionQuality?.status==="VERIFIED"&&r.scan.recentSessionQuality.expectedSession===session;
}
function band(r:Row,frame:"D"|"W"|"M",period:number,session:string){
 const b=r.scan?.observations.filter(x=>x.frame===frame&&x.period===period&&x.asOf===session&&x.warmup==="READY")??[];
 if(b.length!==1)return null;const x=b[0];
 return positive(x.ema)&&positive(x.lower)&&positive(x.upper)&&x.lower<x.ema&&x.ema<x.upper&&/^\d{4}-\d{2}-\d{2}$/.test(x.anchorDay)&&x.anchorDay<=session&&(frame==="D"?x.anchorDay===session:x.anchorDay<session)?x:null;
}
function momentum(r:Row,frame:"D"|"W",session:string){
 const xs=r.momentum.filter(m=>m.frame===frame&&m.status==="INDICATIVE"&&m.asOf&&m.asOf<=session&&(frame==="D"?m.asOf===session:Date.parse(session)-Date.parse(m.asOf)<=7*86400000));
 if(xs.length!==1)return null;const m=xs[0];
 return finite(m.d)&&m.d>=0&&m.d<=100&&finite(m.k)&&m.k>=0&&m.k<=100&&finite(m.deltaD)&&m.d-m.deltaD>=-0.00001&&m.d-m.deltaD<=100.00001?m:null;
}
const level=(b:EmaObservation)=>b.frame+" "+b.period+" EMA/SD";
export function qualifyOpportunities(rows:readonly Row[],radar:RadarRead,now:Date){
 const session=expectedHomeEtfSession(now),counts=new Map<string,number>();
 for(const r of rows)counts.set(r.symbol,(counts.get(r.symbol)??0)+1);
 const accepted=rows.filter(r=>counts.get(r.symbol)===1&&current(r,session)),by=new Map(accepted.map(r=>[r.symbol,r]));
 const candidates:Candidate[]=[];
 const coverage={universe:counts.size,currentHistory:accepted.length,readyDaily:0,readyHigher:0,dailyMomentum:0,weeklyMomentum:0,matchedBenchmark:0,rotationQualified:0,excluded:counts.size-accepted.length};
 const excluded=rows.filter(r=>!by.has(r.symbol)).map(r=>({symbol:r.symbol,reason:counts.get(r.symbol)!>1?"DUPLICATE_IDENTITY":"CURRENT_VALIDATED_HISTORY_UNAVAILABLE"}));
 if(!session)return {version:OPPORTUNITY_VERSION,status:"UNAVAILABLE",session,coverage,candidates,shortlist:[],excluded};
 for(const r of accepted){
  const d20=band(r,"D",20,session),d50=band(r,"D",50,session),daily=momentum(r,"D",session),weekly=momentum(r,"W",session);
  const higher=[band(r,"W",20,session),band(r,"W",50,session),band(r,"M",20,session),band(r,"M",50,session),band(r,"D",200,session)].filter((b):b is EmaObservation=>!!b);
  if(d20&&d50)coverage.readyDaily++;if(higher.length)coverage.readyHigher++;if(daily)coverage.dailyMomentum++;if(weekly)coverage.weeklyMomentum++;
  const up=!!daily&&daily.deltaD!>0&&(daily.cross==="BULLISH"||daily.zoneChange==="LEFT_OVERSOLD"||daily.deltaD!>=10);
  const down=!!daily&&daily.deltaD!<0&&(daily.cross==="BEARISH"||daily.zoneChange==="LEFT_OVERBOUGHT"||daily.deltaD!<=-10);
  const supportive=higher.find(b=>r.price!>=b.lower&&r.price!>=b.ema);
  const adverse=higher.find(b=>r.price!<b.lower);
  const opposing=higher.find(b=>r.price!<b.ema);
  const reclaim=[d20,d50].find(b=>b&&r.price!>b.lower&&r.price!<=b.upper&&(
   (b.band==="inside"&&b.priorBand==="below_lower"&&b.windows["1"]?.lowerCross==="up")||
   (b.bandRespect?.status==="RESPECTED"&&b.bandRespect.lastRetest?.session===session&&b.bandRespect.lastRetest.direction==="support")));
  const breakdown=[d20,d50].find(b=>b&&r.price!<b.lower&&b.band==="below_lower"&&(
   (b.priorBand!==undefined&&b.priorBand!=="below_lower"&&b.windows["1"]?.lowerCross==="down")||
   b.closeHolds?.some(h=>h.boundary==="lower"&&h.direction==="down"&&h.status==="HOLD_CONFIRMED"&&h.consecutiveCloses===3)));
  const benchmarkSymbol=sectorSymbols.has(r.symbol)?"SPY":benchmarks[r.symbol],benchmark=benchmarkSymbol?by.get(benchmarkSymbol):null;
  const same=!!benchmark&&provider(benchmark)===provider(r)&&[3,5].every(n=>finite(r.returns?.[n])&&finite(benchmark.returns?.[n]));
  if(same)coverage.matchedBenchmark++;
  const rel3=same?r.returns![3]!-benchmark!.returns![3]!:null,rel5=same?r.returns![5]!-benchmark!.returns![5]!:null;
  const add=(kind:Kind,conditions:string[],nextTest:string,countercase:string,extraSources:string[]=[])=>{
   const destination=r.group==="Equities"?"POWER_STACK_RESEARCH":"INVESTIGATION";
   candidates.push({id:r.symbol+":"+kind+":"+session,eventKey:"technical:"+r.symbol+":"+session,symbol:r.symbol,kind,session,conditions,nextTest,countercase,sourceUrls:[...new Set([r.sourceUrl!,...extraSources])],basis:"Completed US sessions; provider close adjustment and chart parity unverified. Higher-period bands are prior completed anchors tested by daily close.",evidence:"INDICATIVE_RESEARCH_ONLY",destination,execution:"NOT_EVALUATED"});
  };
  // Explicit event/structure evidence, not oversold alone. A conflicting
  // higher timeframe prevents promotion into an aligned recovery candidate.
  if(reclaim&&up&&supportive&&!opposing&&!down){
   add("RECOVERY_TEST",[level(reclaim)+" lower-band re-entry or current support retest",level(supportive)+" anchor supportive","Daily Stoch RSI D improving: "+daily!.deltaD!.toFixed(2)+" pts"],"Check next completed close holds the reclaimed band and prior retest level; obtain fresh execution timeframe and catalyst context.","Failed retest, adverse higher-timeframe break, stretched entry or deterioration in credit/breadth can invalidate recovery.");
  }
  if(breakdown&&down){
   add("BREAKDOWN_TEST",[level(breakdown)+" lower-band break or newly confirmed three-close hold","Daily Stoch RSI D deteriorating: "+daily!.deltaD!.toFixed(2)+" pts",adverse?level(adverse)+" anchor also below lower band":"Higher-timeframe breakdown not established"],"Check persistence below the broken band and failed retest, then compare higher-timeframe support and macro context.","Close back inside band, short covering or intact higher-timeframe support may undermine the breakdown.");
  }
  const momentumConflict=!!daily&&!!weekly&&Math.abs(daily.deltaD!)>=5&&Math.abs(weekly.deltaD!)>=5&&Math.sign(daily.deltaD!)!==Math.sign(weekly.deltaD!);
  if((up&&opposing)||(down&&supportive)||momentumConflict){
   const why=[up&&opposing?"Daily momentum improves against "+level(opposing)+" resistance":null,down&&supportive?"Daily momentum deteriorates above "+level(supportive)+" anchor":null,momentumConflict?"Daily/weekly D-line changes oppose, each at least 5 pts":null].filter((x):x is string=>!!x);
   add("TIMEFRAME_CONFLICT",why,"Wait for completed higher-timeframe confirmation or a failed lower-timeframe move; verify next support/resistance.","Short-term reversal can become a genuine trend change; conflict is not an automatic countertrend entry.");
  }
  if(same&&rel3!>0&&rel5!>=2&&r.returns![5]!>0&&d50&&r.price!>d50.ema){
   add("RELATIVE_STRENGTH",[r.symbol+" versus "+benchmarkSymbol+": 3D "+rel3!.toFixed(2)+" pp; 5D "+rel5!.toFixed(2)+" pp","Positive absolute 5D return "+pct(r.returns![5]!), "Above ready 50D EMA"],"Check relative leadership persistence, earnings and valuation; avoid chasing extended bands.","Benchmark mismatch in business exposure, concentrated catalyst or multiple expansion can exaggerate relative strength.",[benchmark!.sourceUrl!]);
  }
  if(sectorSymbols.has(r.symbol)&&same){
   const check=radar.checks.find(c=>c.id===(r.symbol==="XLE"?"energy":r.symbol==="XLRE"?"duration":r.symbol.toLowerCase()+"-broad")&&c.historyAvailable&&c.asOf===session);
   const metric=(label:string)=>{const m=check?.metrics.filter(x=>x.label===label&&x.unit==="pp")??[];return m.length===1&&finite(m[0].value)?m[0].value:null;};
   const prior=metric("Prior 5"),latest=metric("Latest 5");
   // Rotation test is leadership reversal, not actual capital-flow evidence.
   // Require corresponding matched radar and independently consistent row return.
   if(prior!==null&&latest!==null&&prior<0&&latest>=2&&rel3!>0&&Math.abs(latest-rel5!)<=0.02){
    coverage.rotationQualified++;
    add("ROTATION_TEST",["Prior 5D relative return "+prior.toFixed(2)+" pp → latest "+latest.toFixed(2)+" pp","3D relative return "+rel3!.toFixed(2)+" pp; same-source SPY comparison"],"Confirm breadth within sector, constituent participation and subsequent relative closes; test earnings and macro drivers.","Sector concentration, rate sensitivity or temporary positioning can produce rotation-like prices without actual fund inflows.",[benchmark!.sourceUrl!]);
   }
  }
 }
 // Preserve every qualified condition; select at most one cue per instrument,
 // one from each available class first. This is research attention not a rank
 // of profitability, and does not replace the shared Investigation allocation.
 const priority:Kind[]=["TIMEFRAME_CONFLICT","RECOVERY_TEST","BREAKDOWN_TEST","ROTATION_TEST","RELATIVE_STRENGTH"];
 const sorted=[...candidates].sort((a,b)=>priority.indexOf(a.kind)-priority.indexOf(b.kind)||a.symbol.localeCompare(b.symbol));
 const selected:Candidate[]=[],used=new Set<string>();
 for(const k of priority){const a=sorted.find(x=>x.kind===k&&!used.has(x.symbol));if(a&&selected.length<4){selected.push(a);used.add(a.symbol);}}
 for(const a of sorted){if(selected.length>=4)break;if(!used.has(a.symbol)){selected.push(a);used.add(a.symbol);}}
 return {version:OPPORTUNITY_VERSION,status:accepted.length?"SHADOW_RESEARCH_ONLY":"UNAVAILABLE",session,coverage,candidates:sorted,shortlist:selected.map(x=>x.id),excluded:[...new Map(excluded.map(x=>[x.symbol,x])).values()]};
}
