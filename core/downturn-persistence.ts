import {observedEpisodes,weeklyDuration,failedRallies,accelerationAt,relativeOpportunity,landmarkRecovery,cashCarryOpportunity,reclaimQuality,type CashYieldPoint} from "./structural-recovery.ts";
// Close-based, observed-history research diagnostic; never an ATH or forecast claim.
import {calculateEmaBand} from "./ema-sd-levels.ts";
import type {WatchBar} from "./pizzino-signal-watch.ts";
export const DOWNTURN_PROTOCOL="QUANT-RETRO-DOWNTURN-PERSISTENCE-v1";
const DAY=86400000;
const days=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/DAY);
const pct=(a:number,b:number)=>100*(a/b-1);
const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/a.length;
type Episode={peak:number;peakIndex:number;start:number;trough:number;troughIndex:number;midpointIndex:number|null;end:number|null};
export function downturnPersistence(bars:readonly WatchBar[],benchmark:readonly WatchBar[]=[],cashYields:readonly CashYieldPoint[]=[]){
 if(bars.length<252||bars.some((b,i)=>!Number.isFinite(b.close)||b.close<=0||!Number.isFinite(Date.parse(b.date))||(i>0&&b.date<=bars[i-1].date)))return null;
 const c=bars.map(b=>b.close),i=c.length-1,p=c[i];let peak=0,active:Episode|null=null;const finished:Episode[]=[];
 for(let j=1;j<c.length;j++){
  if(active){
   if(c[j]<active.trough){active.trough=c[j];active.troughIndex=j;}
   if(active.midpointIndex===null&&c[j]>=(active.peak+active.trough)/2)active.midpointIndex=j;
   if(c[j]>=active.peak){active.end=j;finished.push(active);active=null;peak=j;}
  }else if(c[j]>=c[peak])peak=j;
  else if(c[j]<=.9*c[peak])active={peak:c[peak],peakIndex:peak,start:j,trough:c[j],troughIndex:j,midpointIndex:null,end:null};
 }
 const ep=active,age=ep?i-ep.start:0,window=c.slice(-252),observedPeak=ep?.peak??c[peak],trough=ep?.trough??p,mid=(observedPeak+trough)/2;
 const sma200=mean(c.slice(-200)),prior200=mean(c.slice(-220,-20)),sma100=mean(c.slice(-100)),prior100=mean(c.slice(-120,-20));
 const recent=c.slice(-20),prior=c.slice(-40,-20),lowerHigh=Math.max(...recent)<Math.max(...prior),lowerLow=Math.min(...recent)<Math.min(...prior);
 const belowMidpoint=!!ep&&p<mid,negativeTrend=p<sma200&&sma200<prior200,negativeMomentum=p<c[i-63],weakness=[belowMidpoint,negativeTrend,negativeMomentum,lowerHigh,lowerLow].filter(Boolean).length;
 const priorRange=c.slice(-61,-1),rangeHigh=Math.max(...priorRange),rangeLow=Math.min(...priorRange),rangeWidth=pct(rangeHigh,rangeLow),breakout=p>rangeHigh,accumulation=!!ep&&rangeWidth<=15&&i-ep.troughIndex>=20;
 // Use prior completed calendar weeks only; the last observed week is conservatively excluded.
 const monday=(d:string)=>{const t=Date.parse(d);return t-((new Date(t).getUTCDay()+6)%7)*DAY;};
 const weekly=new Map<number,WatchBar>();for(const b of bars)if(monday(b.date)<monday(bars[i].date))weekly.set(monday(b.date),b);
 const weeks=[...weekly.values()],band=calculateEmaBand(weeks.map(b=>b.close),20,1),weeklyClose=weeks.at(-1)?.close;
 const weekly20=band&&weeklyClose!=null?{asOf:weeks.at(-1)!.date,ema:band.ema,lower:band.lower,upper:band.upper,status:band.status,position:weeklyClose<band.lower?"BELOW":weeklyClose>band.upper?"ABOVE":"INSIDE"}:null;
 const trailingYear=bars.findLast(b=>Date.parse(b.date)<=Date.parse(bars[i].date)-365*DAY);
 const momentum12mPct=trailingYear?pct(p,trailingYear.close):null;
 const weeklyDurations=[20,50,100,200].map(n=>weeklyDuration(weeks,n));
 const failures=ep?failedRallies(c,ep.start):null;
 const blowOff=ep?accelerationAt(c,ep.peakIndex):accelerationAt(c,peak);
 const survivalResearch=[.10,.20,.30].map(n=>observedEpisodes(c,n));
 const opportunity=relativeOpportunity(bars,benchmark);
 const cashOpportunity=cashCarryOpportunity(bars,cashYields);
 const landmark=landmarkRecovery(c);
 const rq=ep?reclaimQuality(c,ep.peakIndex,ep.start):null;
 const recoveryQuality=rq?{...rq,lastReclaimDate:rq.lastReclaim===null?null:bars[rq.lastReclaim].date,lastFailureDate:rq.lastFailure===null?null:bars[rq.lastFailure].date,weeklyTrendConfirmation:weekly20?.status==="READY"?weekly20.position!=="BELOW":null,annualMomentumConfirmation:momentum12mPct===null?null:momentum12mPct>0}:null;
 const state=!ep?"NO_ACTIVE_10PCT_DRAWDOWN":belowMidpoint&&weakness>=4?"PERSISTENT_DOWNTURN":accumulation?"ACCUMULATION_CANDIDATE":belowMidpoint?"COUNTERTREND_OR_UNCONFIRMED":breakout&&p>sma200&&sma100>prior100?"STRUCTURAL_REPAIR_CANDIDATE":"MIDPOINT_RECLAIM_UNCONFIRMED";
 // Prior non-overlapping completed episodes only; exclude initial boundary peak and condition on age.
 // Full peak recovery, not midpoint; a tiny sample is not a probability. Current episode never used.
 const cohort=ep?finished.filter(e=>e.peakIndex>0&&e.end!==null&&e.end-e.start>age):[];
 const persistence=[20,60,120].map(h=>({horizonSessions:h,n:cohort.length,stillUnderwater:cohort.filter(e=>e.end!-e.start>age+h).length,status:cohort.length>=20?"DESCRIPTIVE_ONLY":"INSUFFICIENT_SAMPLE"}));
 const benchmarkMap=new Map(benchmark.map(b=>[b.date,b.close]));const aligned=bars.filter(b=>benchmarkMap.has(b.date));const last=aligned.at(-1),base=aligned.at(-64);const relative63=last&&base&&last.date===bars[i].date?pct(last.close/base.close,benchmarkMap.get(last.date)!/benchmarkMap.get(base.date)!):null;
 const year=Number(bars[i].date.slice(0,4)),q3Year=bars[i].date.slice(5,7)>="10"?year:year-1;
 const h1=bars.filter(b=>b.date>=q3Year+"-01-01"&&b.date<q3Year+"-07-01"),q3=bars.filter(b=>b.date>=q3Year+"-07-01"&&b.date<q3Year+"-10-01");
 const q3LowerHigh=bars[0].date<=q3Year+"-01-01"&&h1.length>=100&&q3.length>=50?Math.max(...q3.map(b=>b.close))<Math.max(...h1.map(b=>b.close)):null;
 return {protocol:DOWNTURN_PROTOCOL,state,measurementOnly:true,asOf:bars[i].date,historyStart:bars[0].date,historyBars:bars.length,peakDate:bars[ep?.peakIndex??peak].date,peak:observedPeak,peakBoundaryLimited:(ep?.peakIndex??peak)===0,drawdownPct:pct(p,observedPeak),rolling252DrawdownPct:pct(p,Math.max(...window)),underwaterDays:days(bars[ep?.peakIndex??peak].date,bars[i].date),episodeAgeSessions:ep?age:null,trough,troughDate:bars[ep?.troughIndex??i].date,daysSinceTrough:days(bars[ep?.troughIndex??i].date,bars[i].date),midpoint:ep?mid:null,recoveredPct:ep?100*(p-trough)/(observedPeak-trough):null,firstMidpointDate:ep?.midpointIndex!=null?bars[ep.midpointIndex].date:null,weaknessCount:ep?weakness:null,negativeTrend,negativeMomentum,lowerHigh,lowerLow,sma100,sma200,weekly20,weeklyDurations,momentum12mPct,relative63Pct:relative63,failedRecovery:failures?{count:failures.count,lastFailureDate:failures.lastFailure===null?null:bars[failures.lastFailure].date,openRally:failures.openRally,rule:failures.rule}:null,blowOff,survivalResearch,opportunity,cashOpportunity,landmark,recoveryQuality,forecastStatus:"UNVALIDATED",accumulation,breakout,rangeWidthPct:rangeWidth,q3Year,q3LowerHigh,completedEpisodes:finished.length,persistence,limitations:["Observed close peak, not lifetime ATH","Legacy age-matched completed counts are biased; separate descriptive KM includes observed right censoring, not a current conditional forecast","No CPI, total-return, or verified macro adjustment in this diagnostic"]};
}
