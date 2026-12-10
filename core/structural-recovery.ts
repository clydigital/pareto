// Research diagnostics only. No qualification, forecast, weights or portfolio mutation.
import type {WatchBar} from "./pizzino-signal-watch.ts";
const pct=(a:number,b:number)=>100*(a/b-1);
type Duration={duration:number;event:boolean};
export function descriptiveSurvival(sample:readonly Duration[],horizon:number){
 const eligible=sample.filter(x=>Number.isInteger(x.duration)&&x.duration>=0);
 let risk=eligible.length,s=1,events=0,censored=0;
 for(const time of [...new Set(eligible.map(x=>x.duration))].sort((a,b)=>a-b)){
  if(time>horizon)break;
  const at=eligible.filter(x=>x.duration===time),deaths=at.filter(x=>x.event).length;
  if(risk>0)s*=1-deaths/risk;
  events+=deaths;censored+=at.length-deaths;risk-=at.length;
 }
 const supported=eligible.some(x=>x.duration>=horizon)||s===0;
 return {horizonSessions:horizon,n:eligible.length,events,censored,atRiskAfter:risk,estimate:eligible.length>=20&&supported?s:null,status:eligible.length<20?"INSUFFICIENT_SAMPLE":!supported?"HORIZON_UNSUPPORTED":"DESCRIPTIVE_UNVALIDATED",forecast:null};
}
export function observedEpisodes(closes:readonly number[],threshold:number){
 let peak=0,active:{peak:number;start:number;trough:number}|null=null;
 const sample:Duration[]=[];
 for(let i=1;i<closes.length;i++){
  if(active){active.trough=Math.min(active.trough,closes[i]);if(closes[i]>=closes[active.peak]){if(active.peak>0)sample.push({duration:i-active.start,event:true});active=null;peak=i;}}
  else if(closes[i]>=closes[peak])peak=i;
  else if(closes[i]<=closes[peak]*(1-threshold))active={peak,start:i,trough:closes[i]};
 }
 if(active&&active.peak>0)sample.push({duration:closes.length-1-active.start,event:false});
 return {thresholdPct:threshold*100,completed:sample.filter(x=>x.event).length,censored:sample.filter(x=>!x.event).length,activeAge:active?closes.length-1-active.start:null,survival:[20,60,120,252].map(h=>descriptiveSurvival(sample,h))};
}
export function weeklyDuration(weeks:readonly WatchBar[],period:number){
 if(weeks.length<5*period)return {period,status:"INSUFFICIENT_WARMUP",belowWeeks:null,position:null,ema:null};
 const alpha=2/(period+1);let ema=weeks[0].close,below=0;
 for(let i=1;i<weeks.length;i++){ema+=alpha*(weeks[i].close-ema);below=i+1>=5*period&&weeks[i].close<ema?below+1:0;}
 return {period,status:"READY",belowWeeks:below,position:weeks.at(-1)!.close<ema?"BELOW":"AT_OR_ABOVE",ema,lowerBound:below===weeks.length-5*period+1};
}
export function failedRallies(c:readonly number[],start:number){
 let low=c[start],rally=false,count=0,lastFailure:number|null=null;const indices:number[]=[];
 for(let j=start+1;j<c.length;j++){
  if(c[j]<low){if(rally){count++;lastFailure=j;indices.push(j);}low=c[j];rally=false;}
  else if(c[j]>=low*1.10)rally=true;
 }
 return {count,lastFailure,indices,openRally:rally,rule:"10% close rebound from running episode low, then a new closing low"};
}
export function accelerationAt(c:readonly number[],index:number){
 if(index<252)return null;
 const p=c[index],base=c[index-63],annual=c[index-252],avg=c.slice(index-199,index+1).reduce((s,x)=>s+x,0)/200;
 const return63=pct(p,base),return252=pct(p,annual),premium200=pct(p,avg);
 return {return63,return252,premium200,match:return63>=30&&return252>=50&&premium200>=25,rule:"63 bars >=30%, 252 bars >=50%, close >=25% above 200 SMA; exploratory"};
}
export function relativeOpportunity(bars:readonly WatchBar[],benchmark:readonly WatchBar[]){
 const byDate=new Map(benchmark.map(x=>[x.date,x.close])),matched=bars.filter(x=>byDate.has(x.date)),last=matched.at(-1);
 return [20,63,126,252].map(h=>{const base=matched.at(-h-1);if(!last||!base||last.date!==bars.at(-1)?.date)return {horizonMatchedSessions:h,assetPct:null,benchmarkPct:null,relativePct:null};const a=last.close/base.close,b=byDate.get(last.date)!/byDate.get(base.date)!;return {horizonMatchedSessions:h,assetPct:100*(a-1),benchmarkPct:100*(b-1),relativePct:pct(a,b)};});
}

// Landmark matching is descriptive, not an estimated live probability. Prior episodes
// are examined at the same elapsed age and observed maximum depth band, never at final trough.
export function landmarkRecovery(closes:readonly number[],threshold=.10,horizons:readonly number[]=[20,60,120,252]){
 const valid=closes.length>1&&closes.every(x=>Number.isFinite(x)&&x>0);
 const empty=(status:string)=>({status,age:null,depthBand:null,nAge:0,nMatched:0,rows:[],forecast:null});
 if(!valid||threshold<=0||threshold>=1)return empty("INVALID_INPUT");
 let peak=0,active:{peak:number;start:number}|null=null;
 const prior:{peak:number;start:number;end:number}[]=[];
 for(let i=1;i<closes.length;i++){
  if(active){if(closes[i]>=closes[active.peak]){if(active.peak>0)prior.push({...active,end:i});active=null;peak=i;}}
  else if(closes[i]>=closes[peak])peak=i;
  else if(closes[i]<=closes[peak]*(1-threshold))active={peak,start:i};
 }
 if(!active)return empty("NO_ACTIVE_EPISODE");
 if(active.peak===0)return empty("BOUNDARY_PEAK");
 const last=closes.length-1,age=last-active.start;
 const depth=(p:number,s:number,e:number)=>100*(1-Math.min(...closes.slice(s,e+1))/closes[p]);
 const band=(x:number)=>Math.min(50,Math.floor((x+1e-9)/10)*10);
 const currentBand=band(depth(active.peak,active.start,last));
 const aged=prior.filter(e=>e.end-e.start>age);
 const matched=aged.filter(e=>band(depth(e.peak,e.start,e.start+age))===currentBand);
 const rows=horizons.map(h=>{
  let underwater=0,newLow=0,reclaim=0,midpointEligible=0,firstLow=0,firstMid=0,neither=0;
  for(const e of matched){const j=e.start+age,stop=Math.min(e.end,j+h),low=Math.min(...closes.slice(e.start,j+1)),mid=(closes[e.peak]+low)/2;
   const below=closes[j]<mid;if(below)midpointEligible++;
   let lowAt=-1,midAt=-1;
   for(let k=j+1;k<=stop;k++){if(lowAt<0&&closes[k]<low)lowAt=k;if(below&&midAt<0&&closes[k]>=mid)midAt=k;}
   if(e.end>j+h)underwater++;if(lowAt>=0)newLow++;if(midAt>=0)reclaim++;
   if(below){if(lowAt>=0&&(midAt<0||lowAt<midAt))firstLow++;else if(midAt>=0)firstMid++;else neither++;}
  }
  return {horizonSessions:h,n:matched.length,stillUnderwater:underwater,freshLow:newLow,midpointEligible,midpointReclaims:reclaim,firstLow,firstMidpoint:firstMid,neither,forecast:null,status:matched.length<20?"INSUFFICIENT_SAMPLE":"DESCRIPTIVE_UNVALIDATED"};
 });
 return {status:matched.length<20?"INSUFFICIENT_SAMPLE":"DESCRIPTIVE_UNVALIDATED",age,depthBand:currentBand,nAge:aged.length,nMatched:matched.length,rows,forecast:null};
}
export type CashYieldPoint={date:string;value:number};
const DAY=86400000;
// Previous observation, carried forward up to seven calendar days. Current vintage,
// 3-month constant-maturity annualized yield, hypothetical accrual only, not bill total return.
export function cashCarryOpportunity(bars:readonly WatchBar[],yields:readonly CashYieldPoint[]){
 const nullRow=(h:number)=>({horizonBars:h,assetPct:null,cashCarryPct:null,relativePct:null,status:"UNAVAILABLE"});
 const out=[20,63,126,252];
 if(yields.length<2||yields.some((x,i)=>!Number.isFinite(Date.parse(x.date))||!Number.isFinite(x.value)||x.value< -5||x.value>30||(i>0&&x.date<=yields[i-1].date)))return out.map(nullRow);
 return out.map(h=>{const start=bars.at(-h-1),end=bars.at(-1);if(!start||!end)return nullRow(h);
  const a=Date.parse(start.date),b=Date.parse(end.date);if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)return nullRow(h);
  let log=0,j=0;
  for(let day=a;day<b;day+=DAY){while(j+1<yields.length&&Date.parse(yields[j+1].date)<day)j++;const lag=(day-Date.parse(yields[j].date))/DAY;if(lag<1||lag>7)return nullRow(h);log+=Math.log1p(yields[j].value/100)/365;}
  const asset=end.close/start.close,cash=Math.exp(log);
  return {horizonBars:h,assetPct:100*(asset-1),cashCarryPct:100*(cash-1),relativePct:pct(asset,cash),status:"HYPOTHETICAL_CURRENT_VINTAGE"};
 });
}

// Running-low midpoint episodes are evaluated using only observations available at each bar.
// The level is fixed at the moment of each reclaim to detect subsequent loss of that level.
export function reclaimQuality(closes:readonly number[],peakIndex:number,start:number){
 if(!Number.isInteger(peakIndex)||!Number.isInteger(start)||peakIndex<0||start<=peakIndex||start>=closes.length||closes.some(x=>!Number.isFinite(x)||x<=0))return null;
 const peak=closes[peakIndex];let low=closes[start],level:number|null=null,streak=0,reclaims=0,failures=0,lastReclaim:number|null=null,lastFailure:number|null=null,failedThenNewLow=0,failedLow:number|null=null;
 for(let i=start+1;i<closes.length;i++){const p=closes[i];
  if(failedLow!==null&&p<failedLow){failedThenNewLow++;failedLow=null;}
  if(level!==null){if(p<level){failures++;lastFailure=i;failedLow=low;level=null;streak=0;}else streak++;}
  low=Math.min(low,p);
  if(level===null&&p>=(peak+low)/2&&closes[i-1]<(peak+low)/2){level=(peak+low)/2;streak=1;reclaims++;lastReclaim=i;}
 }
 const movingMidpoint=(peak+low)/2;
 return {reclaims,failures,failedThenNewLow,lastReclaim,lastFailure,heldBars:streak,fixedReclaimLevel:level,movingMidpoint,status:level===null?"NOT_HELD":streak>=5?"HELD_5_BARS":"EARLY_RECLAIM",measurementOnly:true};
}
