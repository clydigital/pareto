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
