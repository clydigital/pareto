// Pure retrospective kernels. No acquisition, signal ledger or portfolio writes.
export type Point={date:string,value:number};
export type Bar={date:string,open:number,low:number,close:number};
type Event={index:number,group:string};
const DAY=86400000;
const validDate=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export const shift=(d:string,n:number)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10);
const week=(d:string)=>shift(d,-((new Date(d).getUTCDay()+6)%7));
const month=(d:string,n:number)=>{const x=new Date(d);const y=x.getUTCFullYear(),m=x.getUTCMonth()+n;return new Date(Date.UTC(y,m,Math.min(x.getUTCDate(),new Date(Date.UTC(y,m+1,0)).getUTCDate()))).toISOString().slice(0,10)};
const ordered=<T extends {date:string}>(a:T[])=>a.length<=20000&&a.every((x,i)=>validDate(x.date)&&(!i||a[i-1].date<x.date));
const barsValid=(a:Bar[])=>ordered(a)&&a.every(x=>[x.open,x.low,x.close].every(v=>Number.isFinite(v)&&v>0)&&x.low<=Math.min(x.open,x.close));
const pointsValid=(a:Point[])=>ordered(a)&&a.every(x=>Number.isFinite(x.value));
const avg=(a:number[])=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const rounded=(x:number|null)=>x===null?null:Math.round(x*10000)/10000;
function stats(a:number[],excess:number[]=[],adverse:number[]=[]){
 const n=a.length,w=a.filter(x=>x>0).length,p=n?w/n:0,z=1.96,den=n?1+z*z/n:1,mid=n?(p+z*z/(2*n))/den:0,half=n?z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den:0,s=a.slice().sort((x,y)=>x-y);
 return {n,positive:w,mean:rounded(avg(a)),median:n?rounded((s[Math.floor((n-1)/2)]+s[Math.floor(n/2)])/2):null,worst:n?rounded(s[0]):null,meanExcess:rounded(avg(excess)),benchmarkN:excess.length,meanAdverse:rounded(avg(adverse)),wilson95:n?[rounded(Math.max(0,mid-half)),rounded(Math.min(1,mid+half))]:null,smallSample:n<30};
}
function validWindow(b:Bar[],start:number,end:number){return end<b.length&&start>=0&&b.slice(start+1,end+1).every((x,i)=>Date.parse(x.date)-Date.parse(b[start+i].date)<=4*DAY);}
function sessionOutcomes(b:Bar[],events:Event[],benchmark?:Bar[],fixedGroups?:string[]){
 const bm=new Map(benchmark?.map(x=>[x.date,x])??[]);
 return [5,20,60].map(horizon=>({horizon,unit:"sessions",groups:(fixedGroups??[...new Set(events.map(x=>x.group))]).map(group=>{
  let last=-1,overlap=0,censored=0,gaps=0;const returns:number[]=[],adverse:number[]=[],excess:number[]=[];
  for(const e of events.filter(x=>x.group===group)){
   const i=e.index+1,j=e.index+horizon;if(j>=b.length){censored++;continue;}if(i<=last){overlap++;continue;}if(!validWindow(b,e.index,j)){gaps++;continue;}
   const r=100*(b[j].close/b[i].open-1)-.1;returns.push(r);adverse.push(Math.min(0,100*(Math.min(...b.slice(i,j+1).map(x=>x.low))/b[i].open-1)));
   const p=bm.get(b[i].date),q=bm.get(b[j].date);if(p&&q)excess.push(r-(100*(q.close/p.open-1)-.1));last=j;
  }
  return {group,overlap,censored,gaps,...stats(returns,excess,adverse)};
 })}));
}
const completedWeeks=<T extends {date:string}>(a:T[],cutoff:string)=>{
 const m=new Map<string,number>();a.forEach((x,i)=>{if(x.date<=cutoff)m.set(week(x.date),i)});
 // A week is complete only after its calendar Sunday (conservative for Friday closes).
 return [...m.entries()].filter(([w])=>shift(w,6)<cutoff).map(([w,index])=>({w,index}));
};
export function capitulation(qqq:Bar[],spy:Bar[]){
 if(!barsValid(qqq)||!barsValid(spy)||qqq.length<3)throw Error("INVALID_HISTORY");
 const events:Event[]=[];let ema=qqq[0].close;const regimes:string[]=[];
 for(let i=0;i<qqq.length;i++){ema=i===0?qqq[i].close:ema+(qqq[i].close-ema)*2/201;regimes.push(i>=1000?(qqq[i].close>=ema?"ABOVE_200_EMA":"BELOW_200_EMA"):"UNKNOWN_REGIME");}
 let lastCandidate:string|null=null;
 for(let i=2;i<qqq.length;i++){const f=qqq[i-1],m=qqq[i];if(new Date(f.date).getUTCDay()!==5||new Date(m.date).getUTCDay()!==1||shift(f.date,3)!==m.date||!validWindow(qqq,i-2,i))continue;
 const hit=f.close/qqq[i-2].close-1<=-.025&&m.close/f.close-1<=-.015;const group=hit?"CAPITULATION":"OTHER_MONDAYS";events.push({index:i,group},{index:i,group:group+"_"+regimes[i-1]});if(hit)lastCandidate=m.date;}
 return {lastCandidate,outcomes:sessionOutcomes(qqq,events,spy)};
}
// Both exact OAS and proxy inputs are explicit. Exact OAS observations MUST
// carry first-public-availability timestamps; the caller must verify rights.
export type Spread={date:string,value:number,availableOn:string};
export function creditEquity(spy:Bar[],qqq:Bar[],credit:Spread[],cutoff:string,basis:"OAS_BP"|"HYG_LQD_RATIO"){
 if(!barsValid(spy)||!barsValid(qqq)||!pointsValid(credit)||credit.some(x=>!validDate(x.availableOn)||x.availableOn<x.date||x.availableOn>cutoff)||!validDate(cutoff))throw Error("INVALID_INPUT");
 const map=new Map(credit.map(x=>[x.date,x]));const events:Event[]=[];let latest:{date:string,group:string}|null=null;
 const qIndex=new Map(qqq.map((x,i)=>[x.date,i]));const qEvents:Event[]=[];
 for(const {index:i} of completedWeeks(spy,cutoff)){if(i<20||!validWindow(spy,i-20,i))continue;const a=map.get(spy[i-20].date),b=map.get(spy[i].date);if(!a||!b)continue;
 const rising=spy[i].close>spy[i-20].close;const change=basis==="OAS_BP"?b.value-a.value:100*(b.value/a.value-1);
 if(!Number.isFinite(change)||basis==="HYG_LQD_RATIO"&&(a.value<=0||b.value<=0))continue;
 const group=!rising?"OTHER_WEEKS":basis==="OAS_BP"?(change>=25?"WIDENING":change<=-25?"EASING":"FLAT"):(change<=-1?"PROXY_WEAKENING":change>=1?"PROXY_STRENGTHENING":"PROXY_FLAT");
 const available=[a.availableOn,b.availableOn,spy[i].date].sort().at(-1)!;
 // Date-only publication clock: entry strictly after availability date.
 let entry=spy.findIndex((x,j)=>j>i&&x.date>available);const k=entry<0?spy.length-1:entry-1;
 const qi=qIndex.get(spy[k].date);events.push({index:k,group},{index:k,group:"ALL_ELIGIBLE_WEEKS"});if(qi!==undefined)qEvents.push({index:qi,group},{index:qi,group:"ALL_ELIGIBLE_WEEKS"});
 latest={date:spy[i].date,group};}
 events.sort((a,b)=>a.index-b.index);qEvents.sort((a,b)=>a.index-b.index);
 return {latest,basis,spy:sessionOutcomes(spy,events),qqq:sessionOutcomes(qqq,qEvents,spy)};
}
export function dollarStreak(points:Point[],cutoff:string){
 if(!pointsValid(points)||points.some(x=>x.value<=0)||!validDate(cutoff))throw Error("INVALID_DOLLAR_HISTORY");
 const w=completedWeeks(points,cutoff);const rows=w.map(x=>({...x,...points[x.index]}));let streak=0,lastCandidate:string|null=null;const events:Event[]=[];
 // Current-vintage observation-to-observation test, not executable returns.
 for(let i=1;i<rows.length;i++){if(shift(rows[i-1].w,7)!==rows[i].w){streak=0;continue;}streak=rows[i].value>rows[i-1].value?streak+1:0;
 if(streak===6){events.push({index:i,group:"SIX_UP_WEEKS"});lastCandidate=rows[i].date;}
 else if(streak<6)events.push({index:i,group:"OTHER_WEEKS"});}
 return {lastCandidate,latest:rows.at(-1)?.date??null,streak,outcomes:[1,4,12].map(horizon=>({horizon,unit:"weeks",groups:["SIX_UP_WEEKS","OTHER_WEEKS"].map(group=>{
 let end=-1,overlap=0,censored=0,gaps=0;const returns:number[]=[];
 for(const e of events.filter(x=>x.group===group)){const j=e.index+horizon;if(j>=rows.length){censored++;continue;}if(e.index<end){overlap++;continue;}if(shift(rows[e.index].w,7*horizon)!==rows[j].w){gaps++;continue;}
 returns.push(100*(rows[j].value/rows[e.index].value-1));end=j;}
 return {group,overlap,censored,gaps,...stats(returns)};
 })}))};
}
export type MacroEvent={quarter:string,availableOn:string,productivity:number,ulc:number,targetNow:number,target90d:number};
const lastAt=(a:Point[],date:string,maxDays=7)=>{for(let i=a.length-1;i>=0;i--)if(a[i].date<=date)return Date.parse(date)-Date.parse(a[i].date)<=maxDays*DAY?a[i]:null;return null;};
export function productivity(events:MacroEvent[],outcomes:Record<string,Point[]>,cutoff:string,basis:"REVISED_QUARTER_END"|"RELEASE_VINTAGE"){
 if(!validDate(cutoff)||!ordered(events.map(e=>({date:e.availableOn})))||new Set(events.map(e=>e.quarter)).size!==events.length||events.some(e=>!validDate(e.quarter)||e.availableOn<e.quarter||e.availableOn>cutoff||![e.productivity,e.ulc,e.targetNow,e.target90d].every(Number.isFinite))||Object.values(outcomes).some(a=>!pointsValid(a)))throw Error("INVALID_MACRO_INPUT");
 const eligible=events.filter(e=>e.targetNow-e.target90d>=.25-1e-9);
 const isHit=(e:MacroEvent)=>e.productivity>=3&&e.ulc<=0;
 return {basis,eligible:eligible.length,events:eligible.filter(isHit).length,latestCandidate:eligible.filter(isHit).at(-1)?.availableOn??null,
 outcomes:[3,6,12].map(horizon=>({horizon,unit:"months",series:Object.entries(outcomes).map(([id,rows])=>({id,unit:"bp",groups:["PRODUCTIVITY_BOOM","OTHER_TIGHTENING","ALL_TIGHTENING"].map(group=>{
 let end="",overlap=0,censored=0,gaps=0;const values:number[]=[];
 for(const e of eligible.filter(e=>group==="ALL_TIGHTENING"||(isHit(e)?group==="PRODUCTIVITY_BOOM":group==="OTHER_TIGHTENING"))){const until=month(e.availableOn,horizon);if(until>cutoff){censored++;continue;}if(e.availableOn<end){overlap++;continue;}
 const a=lastAt(rows,e.availableOn),b=lastAt(rows,until);if(!a||!b){gaps++;continue;}values.push(100*(b.value-a.value));end=until;}
 return {group,overlap,censored,gaps,...stats(values)};
 })}))}))};
}
// Revised BLS index levels and daily Fed target ranges. This deliberately
// uses quarter-end observation anchors, not actual historical release dates.
export function revisedProductivityEvents(p:Point[],u:Point[],lo:Point[],hi:Point[],cutoff:string){
 if([p,u,lo,hi].some(a=>!pointsValid(a)))throw Error("INVALID_MACRO_SERIES");
 const um=new Map(u.map(x=>[x.date,x.value]));const result:MacroEvent[]=[];
 for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],end=shift(month(b.date,3),-1);if(month(a.date,3)!==b.date||end>cutoff||a.value<=0||b.value<=0)continue;
 const x=um.get(a.date),y=um.get(b.date);if(x===undefined||y===undefined||x<=0||y<=0)continue;
 const old=shift(end,-90),l1=lastAt(lo,end),h1=lastAt(hi,end),l0=lastAt(lo,old),h0=lastAt(hi,old);if(!l1||!h1||!l0||!h0)continue;
 result.push({quarter:b.date,availableOn:end,productivity:100*((b.value/a.value)**4-1),ulc:100*((y/x)**4-1),targetNow:(l1.value+h1.value)/2,target90d:(l0.value+h0.value)/2});
 }return result;
}

export const LEADERSHIP_SYMBOLS=["SPY","SMH","XLF","XLY","XLP","IWM","RSP"] as const;
export const LEADERSHIP_CREDIT_SYMBOLS=[...LEADERSHIP_SYMBOLS,"HYG","LQD"] as const;
const LEADERSHIP_PAIRS=[["SMH","SPY"],["XLF","SPY"],["XLY","XLP"],["IWM","SPY"],["RSP","SPY"]] as const;
const leadershipGroups=["BROAD","MIXED","NARROW"];
const creditGroups=["PROXY_WEAKENING","PROXY_FLAT","PROXY_STRENGTHENING"];
// Registered exploratory version; reuse native histories, never an OAS substitute.
// Each historical endpoint requires a common 21-session window, and future
// outcomes cannot extend beyond the supplied completed-session cutoff.
export function leadershipRebound(history:Record<string,Bar[]>,cutoff:string,includeCredit=false){
 if(!validDate(cutoff))throw Error("INVALID_CUTOFF");
 const symbols=includeCredit?LEADERSHIP_CREDIT_SYMBOLS:LEADERSHIP_SYMBOLS;
 const aligned:Record<string,Bar[]>={};
 for(const s of symbols){const b=history[s];if(!b||!barsValid(b))throw Error("INVALID_LEADERSHIP_HISTORY");aligned[s]=b.filter(x=>x.date<=cutoff);}
 const spy=aligned.SPY;if(spy.length<252||symbols.some(s=>aligned[s].length<21))throw Error("INSUFFICIENT_LEADERSHIP");
 const map=new Map(symbols.map(s=>[s,new Map(aligned[s].map(x=>[x.date,x]))]));
 const scoreAt=(i:number)=>{
  if(i<251||!validWindow(spy,i-251,i))return null;
  const window=spy.slice(i-20,i+1);
  if(symbols.some(s=>window.some(b=>!map.get(s)!.has(b.date))))return null;
  const a=spy[i-20].date,d=spy[i].date,close=spy[i].close;
  const ret=(s:string)=>100*(map.get(s)!.get(d)!.close/map.get(s)!.get(a)!.close-1);
  const relative=LEADERSHIP_PAIRS.map(([l,r])=>({pair:l+"/"+r,changePp:rounded(ret(l)-ret(r)),positive:ret(l)>ret(r)}));
  const score=relative.filter(x=>x.positive).length,group=score>=4?"BROAD":score<=1?"NARROW":"MIXED";
  const spy20=ret("SPY"),above200=close>=spy.slice(i-199,i+1).reduce((sum,b)=>sum+b.close,0)/200;
  const drawdown=100*(close/Math.max(...spy.slice(i-251,i+1).map(b=>b.close))-1);
  const creditChange=includeCredit?100*((map.get("HYG")!.get(d)!.close/map.get("LQD")!.get(d)!.close)/(map.get("HYG")!.get(a)!.close/map.get("LQD")!.get(a)!.close)-1):null;
  const credit=creditChange===null?null:creditChange<=-1?"PROXY_WEAKENING":creditChange>=1?"PROXY_STRENGTHENING":"PROXY_FLAT";
  return {index:i,date:d,score,group,relative,spy20:rounded(spy20),above200,drawdown:rounded(drawdown),rebound:spy20>0&&!above200,drawdownRebound:spy20>0&&drawdown<=-5,credit,creditChange:rounded(creditChange)};
 };
 const weeks=completedWeeks(spy,cutoff),observed=weeks.flatMap(({index})=>{const x=scoreAt(index);return x?[x]:[];});
 let latestAlignedDay:ReturnType<typeof scoreAt>=null;
 for(let i=spy.length-1;i>=251;i--){const x=scoreAt(i);if(x){latestAlignedDay=x;break;}}
 const latestCompletedWeek=observed.at(-1)??null;
 // Same eligible weeks for all groups of the credit interaction; the
 // unconditional comparator is restricted to this same rebound regime.
 const groups=includeCredit?[...leadershipGroups.flatMap(l=>creditGroups.map(c=>l+"_"+c)),...leadershipGroups,...creditGroups,"ALL_REBOUNDS"]:[...leadershipGroups,"ALL_REBOUNDS"];
 function outcomes(rows:typeof observed){
  const events:Event[]=rows.flatMap(x=>[{index:x.index,group:x.group},{index:x.index,group:"ALL_REBOUNDS"},...(includeCredit&&x.credit?[{index:x.index,group:x.credit},{index:x.index,group:x.group+"_"+x.credit}]:[])]);
  return sessionOutcomes(spy,events,undefined,groups);
 }
 const primary=observed.filter(x=>x.rebound);
 return {basis:includeCredit?"LEADERSHIP_HYG_LQD_PRICE_RATIO":"ETF_RELATIVE_PRICE_LEADERSHIP",eligibleWeeks:observed.length,excludedWeeks:weeks.filter(x=>x.index>=251).length-observed.length,reboundWeeks:primary.length,latestAlignedDay,latestCompletedWeek,
  outcomes:outcomes(primary),...(includeCredit?{}:{allWeeks:outcomes(observed),drawdownRebounds:outcomes(observed.filter(x=>x.drawdownRebound))})};
}


export const MOOD_SYMBOLS=["SPY","RSP","IWM","SMH","QQQ","XLY","XLP","HYG","LQD"] as const;
const moodGroups=["OFF_TO_MIXED","MIXED_TO_ON","OFF_TO_ON","ON_TO_MIXED","MIXED_TO_OFF","ON_TO_OFF","UNCHANGED_ON","UNCHANGED_MIXED","UNCHANGED_OFF","ALL_ELIGIBLE","ALL_TRANSITIONS","SPY_NEG_TO_NONNEG","SPY_POS_TO_NONPOS"];
// Complete matched sessions only. The caller supplies the verified calendar.
export function moodTransitions(history:Record<string,Bar[]>,cutoff:string,session:(d:string)=>boolean|null){
 if(!validDate(cutoff))throw Error("INVALID_CUTOFF");
 const inputs=MOOD_SYMBOLS.map(s=>{const a=history[s];if(!a||!barsValid(a))throw Error("INVALID_MOOD_HISTORY");return a.filter(x=>x.date<=cutoff);});
 if(inputs.some(a=>a.length<8))throw Error("INSUFFICIENT_MOOD");
 const start=inputs.map(a=>a[0].date).sort().at(-1)!,end=inputs.map(a=>a.at(-1)!.date).sort()[0];
 if(start>end)throw Error("INSUFFICIENT_MOOD");
 const aligned=inputs.map(a=>a.filter(x=>x.date>=start&&x.date<=end)),spy=aligned[0],qqq=aligned[4],dates=spy.map(x=>x.date),dateSet=new Set(dates);
 if(spy.length<8||aligned.some(a=>a.length!==spy.length||a.some((x,i)=>x.date!==dates[i])))throw Error("MOOD_SESSION_GAPS");
 for(let t=Date.parse(start);t<=Date.parse(end);t+=DAY){const d=new Date(t).toISOString().slice(0,10),expected=session(d);if(expected===null||expected!==dateSet.has(d))throw Error("MOOD_CALENDAR_UNVERIFIED_OR_GAPPED");}
 const sign=(v:number)=>v>.1000000001?1:v<-.1000000001?-1:0;
 const vote=(a:number[])=>a.every(v=>sign(v)===1)?1:a.every(v=>sign(v)===-1)?-1:0;
 const readings=spy.slice(5).map((_,j)=>{const i=j+5;const [s,r,w,m,q,y,p,h,l]=aligned.map(a=>100*(a[i].close/a[i-5].close-1));const votes=[vote([s]),vote([r-s,w-s]),vote([y-p,m-q]),vote([h-l])];const on=votes.filter(v=>v===1).length,off=votes.filter(v=>v===-1).length;return {index:i,date:dates[i],state:on>=3?"ON":off>=3?"OFF":"MIXED",on,off,tape:sign(s)};});
 const events:Event[]=[];let latestTransition:{date:string,group:string}|null=null;
 for(let k=1;k<readings.length;k++){const a=readings[k-1],b=readings[k],changed=a.state!==b.state,group=changed?a.state+"_TO_"+b.state:"UNCHANGED_"+b.state;
 events.push({index:b.index,group},{index:b.index,group:"ALL_ELIGIBLE"});if(changed){events.push({index:b.index,group:"ALL_TRANSITIONS"});latestTransition={date:b.date,group};}
 if(a.tape===-1&&b.tape>=0)events.push({index:b.index,group:"SPY_NEG_TO_NONNEG"});
 if(a.tape===1&&b.tape<=0)events.push({index:b.index,group:"SPY_POS_TO_NONPOS"});}
 const previous=readings.at(-2)!,current=readings.at(-1)!;
 const lateEvents=events.filter(e=>dates[e.index]>="2025-01-01");
 return {basis:"ETF_PRICE_MOOD_TRANSITIONS",start,end,sessions:spy.length,eligible:readings.length-1,current:{...current,previous:previous.state,transition:previous.state===current.state?null:previous.state+"_TO_"+current.state},latestTransition,spy:sessionOutcomes(spy,events,undefined,moodGroups),qqq:sessionOutcomes(qqq,events,spy,moodGroups),lateSpy:sessionOutcomes(spy,lateEvents,undefined,moodGroups),lateQqq:sessionOutcomes(qqq,lateEvents,spy,moodGroups)};
}
