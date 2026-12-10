// Separate monthly retrospective experiment. No live signal, order or rank mutation.
export type MonthlyPoint={month:string;value:number};
const idx=(s:string)=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;
const valid=(a:readonly MonthlyPoint[],positive=true,contiguous=true)=>a.length>0&&a.every((p,i)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month)&&Number.isFinite(p.value)&&(!positive||p.value>0)&&(i===0||(contiguous?idx(p.month)===idx(a[i-1].month)+1:idx(p.month)>idx(a[i-1].month))));
export const DCA_PROTOCOL="QUANT-RETRO-DCA-CONFIRMATION-MONTHLY-v1";

// Separate sensitivity protocol. Evaluate a frozen 50% level after a first reclaim.
// At least two consecutive observations hold it; the latest 10-month SMA must rise
// versus the preceding month's 10-month SMA. No current execution-bar information.
export const SUSTAINED_PROTOCOL="QUANT-RETRO-DCA-SUSTAINED-RECLAIM-MONTHLY-v1";
export function sustainedReclaimSignal(closes:readonly number[],peak:number,start:number,end:number){
 if(!Number.isInteger(peak)||!Number.isInteger(start)||!Number.isInteger(end)||peak<0||start<=peak||end<start||end>=closes.length)return null;
 let low=closes[start],level:number|null=null,held=0;
 for(let i=start+1;i<=end;i++){
  const p=closes[i];
  if(level!==null&&p<level){level=null;held=0;}
  low=Math.min(low,p);
  const mid=(closes[peak]+low)/2;
  if(level===null&&p>=mid&&closes[i-1]<mid){level=mid;held=1;}
  else if(level!==null)held++;
  if(held>=2&&i>=10&&p>closes[i-10])return i;
 }
 return null;
}

export function monthlyDcaStudy(asset:readonly MonthlyPoint[],cpi:readonly MonthlyPoint[],yields:readonly MonthlyPoint[],benchmark:readonly MonthlyPoint[]=[],includeSustained=false){
 if(!valid(asset)||!valid(cpi,true,false)||!valid(yields,false,false)||yields.some(p=>p.value< -5||p.value>30)||benchmark.length&&!valid(benchmark))throw Error("INVALID_MONTHLY_SERIES");
 const cp=new Map(cpi.map(p=>[idx(p.month),p.value])),rates=new Map(yields.map(p=>[idx(p.month),p.value])),bm=new Map(benchmark.map(p=>[idx(p.month),p.value]));
 const close=asset.map(p=>p.value),episodes:{peak:number;start:number;end:number|null}[]=[];let peak=0,active:{peak:number;start:number;end:number|null}|null=null;
 for(let i=1;i<close.length;i++){if(active){if(close[i]>=close[active.peak]){active.end=i;episodes.push(active);active=null;peak=i;}}else if(close[i]>=close[peak])peak=i;else if(close[i]<=close[peak]*.8)active={peak,start:i,end:null};}
 if(active)episodes.push(active);
 const horizons=[12,36,60],thresholds=[.382,.5,.618],fee=.0005,results:any[]=[];
 for(const h of horizons){let nextEligible=0;const rows:any[]=[];let boundary=0,overlap=0,censored=0,missing=0;
  for(const e of episodes){if(e.peak===0){boundary++;continue;}if(e.start<nextEligible){overlap++;continue;}const end=e.start+h;if(end>=asset.length){censored++;continue;}
   const month=idx(asset[e.start].month);if(!cp.has(month+h)||Array.from({length:12},(_,i)=>month+i+1).some(k=>!cp.has(k))||Array.from({length:h},(_,i)=>month+i-1).some(k=>!rates.has(k))){missing++;continue;}
   nextEligible=end+1;
   const rules=[{id:"DCA",ratio:null,units:0,cash:0,entry:null as string|null},{id:"CASH",ratio:null,units:0,cash:0,entry:null as string|null},...thresholds.map(r=>({id:"RECLAIM_"+Math.round(r*1000),ratio:r,units:0,cash:0,entry:null as string|null})),...(includeSustained?[{id:"SUSTAINED_500_SMA10",ratio:null,units:0,cash:0,entry:null as string|null}]:[])];
   const benchmarkReady=Array.from({length:12},(_,i)=>month+i+1).every(k=>bm.has(k))&&bm.has(month+h);let bmUnits=0,realContributed=0,low=close[e.start];
   for(let i=e.start+1;i<=end;i++){
    const k=idx(asset[i].month),prior=close[i-1];low=Math.min(low,prior);
    for(const rule of rules){rule.cash*=Math.pow(1+rates.get(k-2)!/100,1/12);if(i<=e.start+12)rule.cash+=100;
     const enter=rule.id==="DCA"||(rule.id==="SUSTAINED_500_SMA10"&&(rule.entry!==null||sustainedReclaimSignal(close,e.peak,e.start,i-1)!==null))||(rule.ratio!==null&&(rule.entry!==null||prior>=low+rule.ratio*(close[e.peak]-low)));
     if(enter&&rule.cash>0){if(rule.entry===null)rule.entry=asset[i].month;rule.units+=rule.cash*(1-fee)/close[i];rule.cash=0;}}
    if(i<=e.start+12){realContributed+=100*cp.get(month+h)!/cp.get(k)!;if(benchmarkReady)bmUnits+=100*(1-fee)/bm.get(k)!;}
   }
   const result=rules.map(r=>{const wealth=r.units*close[end]*(1-fee)+r.cash;return {id:r.id,entry:r.entry,nominalReturnPct:100*(wealth/1200-1),realReturnPct:100*(wealth/realContributed-1),wealth};});
   if(benchmarkReady){const wealth=bmUnits*bm.get(month+h)!*(1-fee);result.push({id:"BENCHMARK_DCA",entry:asset[e.start+1].month,nominalReturnPct:100*(wealth/1200-1),realReturnPct:100*(wealth/realContributed-1),wealth});}
   rows.push({peak:asset[e.peak].month,trigger:asset[e.start].month,end:asset[end].month,result});
  }
  const summary=["DCA","CASH","RECLAIM_382","RECLAIM_500","RECLAIM_618",...(includeSustained?["SUSTAINED_500_SMA10"]:[]),"BENCHMARK_DCA"].map(id=>{const x=rows.flatMap(r=>r.result.filter((s:any)=>s.id===id));const mean=(v:number[])=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null;const paired=rows.flatMap(r=>{const a=r.result.find((v:any)=>v.id===id),b=r.result.find((v:any)=>v.id==="DCA");return a&&b?[a.realReturnPct-b.realReturnPct]:[];});return {id,n:x.length,meanRealPct:mean(x.map((v:any)=>v.realReturnPct)),meanNominalPct:mean(x.map((v:any)=>v.nominalReturnPct)),betterThanDca:paired.filter(x=>x>0).length,pairedN:paired.length};});
  results.push({horizonMonths:h,n:rows.length,boundary,overlap,censored,missing,summary,rows});
 }
 return {protocol:DCA_PROTOCOL,sensitivityProtocol:includeSustained?SUSTAINED_PROTOCOL:null,status:"MEASURED_UNQUALIFIED",sampleStart:asset[0].month,sampleEnd:asset.at(-1)!.month,feePerSide:fee,contribution:100,contributionMonths:12,results};
}
