const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const groups=[["Market intelligence",["Overview","Market Compass","Economic Watch","TechniCards Watch","Market Conditions","Markets","XL ETFs","EMA Scanner","Divergences","Screener","Calendar","Changes"]],["Research",["Intelligence","Creator Intelligence","Quant Lab","Power Stack","Hotpicks","Thesis Monitor","Fundamentals"]],["Administration",["Research Tools","Data Health","Research Delivery"]]];
const key=s=>s.toLowerCase().replaceAll(" ","-");
const pages=groups.flatMap(([group,p])=>p.map(label=>({group,label,id:key(label)})));
// Reader navigation only: reuse the existing snapshot, preserve legacy routes.
const primaryGroups=[["Market intelligence",["Overview","Market Compass","Economic Watch","TechniCards Watch","Market Conditions","Markets","Calendar"]],["Research",["Intelligence","Quant Lab","Power Stack"]]];
const pageFamilies={"overview":["overview","changes"],"market-compass":["market-compass","thesis-monitor"],"power-stack":["power-stack","hotpicks","fundamentals"],"markets":["markets","ema-scanner","divergences","screener"],"market-conditions":["market-conditions"],"calendar":["calendar"],"intelligence":["intelligence","creator-intelligence"],"quant-lab":["quant-lab"],"administration":["data-health","research-delivery","research-tools"]};
const navLabel=label=>({"Overview":"Overview & Live Desk","Economic Watch":"Regime Watch","Power Stack":"Power Stack archive","Data Health":"Data & Collector Health"})[label]??label;
const canonicalPage=id=>({"regime-watch":"economic-watch","live-markets":"markets","ideas-today":"hotpicks"})[id]??id;
const primaryPage=id=>Object.keys(pageFamilies).find(k=>pageFamilies[k].includes(id))??id;
function navigationMarkup(id){
 const primary=primaryPage(id);
 const navButton=(label,target)=>'<button class="nav '+(primary===target?"active":"")+'" data-page="'+target+'">'+esc(label)+'</button>';
 const main=primaryGroups.map(([g,items])=>'<div class="group">'+esc(g)+'</div>'+items.map(l=>navButton(navLabel(l),key(l))).join("")).join("");
 const cardsActive=id==="ema-scanner"&&emaLayout==="Cards";
 const shortcut='<div class="group">Quick access</div><button type="button" class="nav tech-card-shortcut'+(cardsActive?' active':'')+'" data-page="ema-scanner" data-technicards="yes"'+(cardsActive?' aria-current="page"':'')+'><span>TechniCards</span><span aria-hidden="true">↗</span></button>';
 return shortcut+'<button type="button" class="nav" data-moverjump="yes">Market Movers</button>'+navButton("XL ETFs","xl-etfs")+main+'<details'+(primary==="administration"?" open":"")+'><summary class="group">Administration</summary>'+pageFamilies.administration.map(target=>'<button class="nav '+(id===target?"active":"")+'" data-page="'+target+'">'+esc(navLabel(pages.find(p=>p.id===target).label))+'</button>').join("")+'</details>';
}
function familyNavigation(id){
 const family=pageFamilies[primaryPage(id)]??[];
 if(family.length<2)return "";
 return '<div class="toolbar" role="group" aria-label="Related views">'+family.map(target=>'<button class="button'+(id===target?" active":"")+'" data-page="'+target+'"'+(id===target?' aria-current="page"':'')+'>'+esc(navLabel(pages.find(p=>p.id===target).label))+'</button>').join("")+'</div>';
}
let page="overview",snapshot=null,period=50,group="All",windowN=5,view="Price cards",search="",failure=false,retainedRefreshAt=null;
let pins=[];try{const p=JSON.parse(localStorage.getItem("pareto-local-pins")||"[]");if(Array.isArray(p))pins=p.filter(s=>typeof s==="string").slice(0,8)}catch{}
const fmt=v=>Number.isFinite(v)?v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";
const pct=v=>Number.isFinite(v)?(v>0?"+":"")+v.toFixed(2)+"%":"—";
const tone=v=>v>0?"up":v<0?"down":"muted";
const btn=(label,attr,value,active=false)=>'<button class="button'+(active?" active":"")+'" data-'+attr+'="'+esc(value)+'">'+esc(label)+'</button>';
const card=(title,body,foot="",action="")=>'<section class="card"><div class="card-head"><h2>'+esc(title)+'</h2>'+action+'</div>'+body+(foot?'<div class="foot">'+esc(foot)+'</div>':"")+'</section>';
const table=(heads,rows)=>'<div class="tablewrap"><table><thead><tr>'+heads.map(s=>'<th>'+esc(s)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
const empty=t=>'<div class="empty">'+esc(t)+'</div>';
const ticker=r=>'<button class="link" data-instrument="'+esc(r.symbol)+'">'+esc(r.symbol)+'</button><div class="small">'+esc(r.label)+'</div>';
const stateTag=r=>'<span class="tag">'+esc(r.status)+'</span>';
const displayQuote=r=>r.quote&&(r.quote.status!=="STALE"||r.price===null||r.quote.session>r.session)?r.quote:null;
const current=r=>displayQuote(r)?.price??r.price;
const change=r=>displayQuote(r)?displayQuote(r).changePct:r.returns?.[1];
const quoteStatus=r=>displayQuote(r)?displayQuote(r).status==="RECENT"?"Recent provider quote":displayQuote(r).status==="LAST_SESSION"?"Last session quote":"Stale quote":r.price!==null?"Historical close":"Unavailable";
const quoteTime=r=>displayQuote(r)?.observedAt??r.session??"Unavailable";
const quote=r=>'<button class="quote" data-instrument="'+esc(r.symbol)+'"><strong>'+esc(r.symbol)+'</strong><div class="small">'+esc(r.label)+'</div><span class="price">'+fmt(current(r))+'</span><span class="'+tone(change(r))+'">'+pct(change(r))+'</span> <span class="small">1D</span><div class="small">'+esc(quoteStatus(r))+" · "+esc(quoteTime(r))+'</div></button>';
function band(r,frame="D",n=period){return r.scan?.observations?.find(o=>o.frame===frame&&o.period===n)}
// Shared vertical technical displays: existing observations only.
function verticalLevels(levels,format=fmt){
 const items=levels.filter(x=>Number.isFinite(x.value)).sort((a,b)=>b.value-a.value);
 if(!items.length)return '<div class="vertical-empty">Levels unavailable</div>';
 const hi=items[0].value,lo=items.at(-1).value,span=hi-lo;
 const height=Math.max(106,items.length*27+18),top=13,bottom=height-13;
 const coord=v=>span===0?(top+bottom)/2:top+(hi-v)/span*(bottom-top);
 const ys=items.map(x=>coord(x.value));
 for(let j=1;j<ys.length;j++)ys[j]=Math.max(ys[j],ys[j-1]+23);
 if(ys.at(-1)>bottom){ys[ys.length-1]=bottom;for(let j=ys.length-2;j>=0;j--)ys[j]=Math.min(ys[j],ys[j+1]-23);}
 return '<svg class="vertical-levels" viewBox="0 0 230 '+height+'" role="img" aria-label="'+esc(items.map(x=>x.label+" "+format(x.value)).join("; "))+'"><line class="vl-axis" x1="14" x2="14" y1="'+top+'" y2="'+bottom+'"/>'+items.map((x,j)=>{const y=coord(x.value),l=ys[j],kind=["upper","lower","mark","anchor"].includes(x.kind)?x.kind:"anchor";return '<g class="vl-'+kind+'"><path d="M20 '+y+' H27 L36 '+l+' H42" fill="none" stroke="currentColor"/><line x1="8" x2="20" y1="'+y+'" y2="'+y+'" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><text x="47" y="'+(l+4)+'" class="vl-value">'+esc(format(x.value))+'</text><text x="224" y="'+(l+4)+'" text-anchor="end" class="vl-label">'+esc(x.label)+'</text></g>';}).join("")+'</svg>';
}
function verticalMomentum(m,frame="D"){
 const valid=m?.status==="INDICATIVE"&&Number.isFinite(m.d)&&m.d>=0&&m.d<=100&&typeof m.asOf==="string"&&Number.isFinite(Date.parse(m.asOf));
 const v=valid?m.d:null,zone=v===null?"Unavailable":v>=80?"Overbought":v<=20?"Oversold":"Neutral",kind=v===null?"missing":v>=80?"overbought":v<=20?"oversold":"neutral",y=v===null?null:8+(100-v)*.72;
 return '<div class="vertical-momentum"><span class="small">1'+esc(frame)+' Stoch RSI D</span><svg class="vertical-stoch" viewBox="0 0 74 90" role="img" aria-label="'+esc(zone+(v===null?"":" "+fmt(v)))+'"><rect class="vs-'+kind+'" x="42" y="8" width="9" height="72" rx="4.5"/><path d="M39 22.4 H54 M39 65.6 H54" class="vs-threshold"/><text x="35" y="25.5" text-anchor="end">80</text><text x="35" y="68.5" text-anchor="end">20</text>'+(v===null?"":'<line class="vs-marker" x1="36" x2="57" y1="'+y+'" y2="'+y+'"/><circle class="vs-dot" cx="46.5" cy="'+y+'" r="3.5"/>')+'</svg><b class="vs-number">'+(v===null?"—":fmt(v))+'</b><span class="small">'+zone+'</span>'+(valid?'<span class="small">'+esc(m.asOf.slice(0,10))+'</span>':"")+'</div>';
}
function readyVisualRow(r){return !!r&&r.status==="INDICATIVE"&&typeof r.session==="string"&&r.session===snapshot.expectedSession&&Number.isFinite(r.price);}
function visualBandLevels(b,close){return [{label:"Upper band",value:b.upper,kind:"upper"},{label:"Latest close",value:close,kind:"mark"},{label:"EMA",value:b.ema,kind:"anchor"},{label:"Lower band",value:b.lower,kind:"lower"}];}
// One display-only source resolver: never promote projections or short warmup to research signals.
function displayBandValid(b){return !!b&&["READY","SHORT_WARMUP"].includes(b.warmup??b.status)&&[b.upper,b.ema,b.lower].every(v=>Number.isFinite(v)&&v>0)&&b.lower<=b.ema&&b.ema<=b.upper;}
// Client-side qualification of the same owner snapshot used by the private daily contract.
// Cache revision alignment is checked server-side, not inferred here.
function sharedDailyQualification(s,symbol){
 if(!s||s.publicResearch&&!s.privateMarket)return "OWNER_SCOPE";
 const session=s.expectedSession,u=s.universeDaily,bulk=s.bulkMarket;
 if(!session||u?.session!==session)return "SESSION_MISMATCH";
 const rows=(u.rows??[]).filter(x=>x.symbol===symbol);
 if(rows.length!==1)return rows.length?"IDENTITY_CONFLICT":"NO_SHARED_COVERAGE";
 const x=rows[0];
 if(x.session!==session)return "SESSION_MISMATCH";
 if(!bulk||bulk.session!==session)return "GROUPED_CLOSE_UNVERIFIED";
 const b=(bulk.rows??[]).filter(y=>y.symbol===symbol&&y.session===session);
 if(b.length!==1||b[0].status!=="COMPLETED_CLOSE"||b[0].source!=="Massive grouped daily · unadjusted price"||!Number.isFinite(x.close)||x.close<=0||b[0].close!==x.close)return "GROUPED_CLOSE_UNVERIFIED";
 if(!Number.isFinite(x.technicalClose)||x.technicalClose<=0)return "TECHNICAL_CLOSE_UNAVAILABLE";
 if(Math.abs(x.close-x.technicalClose)>0.0001)return "CLOSE_BASIS_MISMATCH";
 if(x.basis==="PROVISIONAL_CLOSE_BRIDGE")return "PROVISIONAL_ONLY";
 if(x.basis!=="NATIVE_HISTORY"||x.historySession!==session)return "NATIVE_HISTORY_UNVERIFIED";
 for(const n of [20,50]){
  const a=(x.bands??[]).filter(y=>y.frame==="D"&&y.period===n);
  if(a.length!==1||!displayBandValid(a[0])||a[0].warmup!=="READY"||a[0].anchorDay!==session||!Number.isFinite(a[0].sampleCount)||a[0].sampleCount<5*n)return "WARMUP_OR_BAND_GAP";
 }
 return "NATIVE_READY";
}
function sharedDailyLabel(q){
 return ({NATIVE_READY:"Shared D20/D50 snapshot checks passed",PROVISIONAL_ONLY:"Provisional only · not native-qualified",CLOSE_BASIS_MISMATCH:"Close-basis mismatch · not shared-qualified",WARMUP_OR_BAND_GAP:"D20/D50 coverage incomplete",GROUPED_CLOSE_UNVERIFIED:"Grouped close not verified",NATIVE_HISTORY_UNVERIFIED:"Native history not verified",SESSION_MISMATCH:"Session mismatch",IDENTITY_CONFLICT:"Duplicate instrument identity",TECHNICAL_CLOSE_UNAVAILABLE:"Technical close unavailable"})[q]??"Shared qualification unavailable";
}
function displayTechnicalCandidates(r,frame="D",n=50){
 const result=[],session=snapshot.expectedSession;
 const add=(b,price,momentum,basis,qualification=null)=>{if(displayBandValid(b)&&Number.isFinite(price)&&price>0)result.push({band:b,price,momentum,basis,qualification,ready:(b.warmup??b.status)==="READY",session,symbol:r.symbol});};
 if(!r||!session)return result;
 if(readyVisualRow(r)){const b=band(r,frame,n);if(!b?.asOf||b.asOf===session)add(b,r.price,r.momentum?.find(m=>m.frame===frame&&m.asOf===session),"Core history");}
 const u=snapshot.universeDaily;
 if(!(snapshot.publicResearch&&!snapshot.privateMarket)&&u?.session===session&&Array.isArray(u.rows)){
  const matches=u.rows.filter(x=>x.symbol===r.symbol&&x.session===session);
  const x=matches.length===1?matches[0]:null;
  if(x&&["NATIVE_HISTORY","PROVISIONAL_CLOSE_BRIDGE"].includes(x.basis)){
   const candidates=(frame==="D"?x.bands??[]:x.higherBands??[]).filter(b=>b.period===n&&(frame==="D"?(!b.frame||b.frame==="D"):b.frame===frame));
   const b=candidates.length===1?candidates[0]:null;
   if(b&&(frame==="D"?b.anchorDay===session:typeof b.anchorDay==="string"&&b.anchorDay<session)){
    const m=frame==="D"?x.dailyStochRsi:null;
    const momentum=m?.asOf===session?m:frame==="D"&&Number.isFinite(x.stochRsiD)?{status:"INDICATIVE",d:x.stochRsiD,asOf:session}:null;
    add(b,x.technicalClose,momentum,x.basis==="NATIVE_HISTORY"?"Native history":"Provisional close bridge · adjustment parity unverified",frame==="D"&&[20,50].includes(n)?sharedDailyQualification(snapshot,r.symbol):null);
   }
  }
 }
 return result.sort((a,b)=>Number(b.qualification==="NATIVE_READY")-Number(a.qualification==="NATIVE_READY")||Number(b.ready)-Number(a.ready)||Number(a.basis.startsWith("Provisional"))-Number(b.basis.startsWith("Provisional")));
}
function renderTechnicalCandidate(t,frame,n,format=fmt){
 const b=t.band,kind=(t.ready?t.basis:t.basis+" · short warmup / indicative only")+(t.qualification?" · "+sharedDailyLabel(t.qualification):"");
 return '<div class="vertical-context"><div class="small"><b>'+esc(t.symbol)+' · '+esc(frame)+' '+n+' EMA</b> · completed '+esc(t.session)+'</div><div class="small">'+esc(kind)+(snapshot.privateMarket?.stale?' · retained snapshot':'')+(!t.ready&&Number.isFinite(b.sampleCount)&&Number.isFinite(b.requiredReadySamples)?' · '+b.sampleCount+'/'+b.requiredReadySamples+' bars':'')+'</div><div class="vertical-pair"><div class="vertical-price">'+verticalLevels(visualBandLevels(b,t.price),format)+'</div>'+verticalMomentum(t.momentum,frame)+'</div><div class="small">Completed close vs EMA band'+(b.anchorDay?' · anchor '+esc(b.anchorDay):"")+'</div></div>';
}
function technicalVisual(r,frame="D",n=50){
 const t=displayTechnicalCandidates(r,frame,n)[0];
 return t?renderTechnicalCandidate(t,frame,n):'<div class="vertical-empty">Current-session technical levels unavailable · no usable band history</div>';
}
function compassTechnicalVisual(b,r){
 const candidates=displayTechnicalCandidates(r,"D",50);
 const native=candidates.find(t=>t.ready&&!t.basis.startsWith("Provisional"));
 const e=brokerEntry(b.id),q=e?.result,d=q?.frames?.find(f=>f.frame==="D"),a=d?.bands?.find(x=>x.period===50);
 const date=typeof q?.asOf==="string"?q.asOf.slice(0,10):null;
 const broker=e?.status==="READABLE"&&q?.status==="INDICATIVE"&&date&&date>=snapshot.expectedSession&&Number.isFinite(Date.parse(q.asOf))&&Number.isFinite(q.close)&&q.close>0&&displayBandValid(a)?{symbol:e.label??e.symbol,session:date,band:a,price:q.close,momentum:d.momentum,basis:"Biquote broker indicative · not cash / exchange levels",ready:a.status==="READY"}:null;
 const t=native??(broker?.ready?broker:null)??candidates.find(t=>t.ready)??candidates[0]??broker;
 if(!t)return '<div class="vertical-empty">Technical range unavailable · directional research remains separate</div>';
 if(t===broker)return renderTechnicalCandidate(t,"D",50,v=>brokerValue(v,e.symbol));
 return '<div class="small">Separate '+esc(t.symbol)+(b.id==="SEMIS"?" ETF":" ETF proxy")+' technical context · not direct quote levels</div>'+renderTechnicalCandidate(t,"D",50);
}
function powerDailyVisual(ticker){
 const bursa={YTLPOWR:"MY:6742",DAYANG:"MY:5141",TENAGA:"MY:5347"};
 if(Object.hasOwn(bursa,ticker))return snapshot.bursaPersonalAccess==="OWNER"?bursaPersonalCell(snapshot,bursa[ticker]):"";
 if(ticker==="XAUUSD"){
  const entry=brokerEntry(ticker),q=entry?.result,d=q?.frames?.find(f=>f.frame==="D"),date=q?.asOf?.slice(0,10);
  if(entry?.status!=="READABLE"||q?.symbol!==ticker||q.status!=="INDICATIVE"||!date||date<snapshot.expectedSession||!Number.isFinite(q.close)||q.close<=0)return "";
  return '<div class="small">Gold / USD OTC · broker candles, not exchange settlement</div>'+[20,50].map(n=>{
   const b=d?.bands?.find(x=>x.period===n);
   return displayBandValid(b)?renderTechnicalCandidate({symbol:ticker,session:date,band:b,price:q.close,momentum:d.momentum,basis:"Biquote broker indicative · calendar unverified",ready:b.status==="READY"},"D",n,v=>brokerValue(v,ticker)):'<div class="small">'+n+'D EMA unavailable</div>';
  }).join("");
 }
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(ticker))return "";
 const r=rowFor(ticker)??{symbol:ticker};
 const bands=[20,50].map(n=>({n,t:displayTechnicalCandidates(r,"D",n)[0]}));
 if(!bands.some(x=>x.t))return "";
 return '<div class="small">Shared daily technical context · '+esc(sharedDailyLabel(sharedDailyQualification(snapshot,ticker)))+' · not archived decision or entry levels</div>'+bands.map(({n,t})=>t?renderTechnicalCandidate(t,"D",n):'<div class="small">'+n+'D EMA unavailable</div>').join("");
}
function archivedWatchVisual(ticker){return powerDailyVisual(ticker);}

// Matched-unit, zero-centred vertical comparisons. No directional recommendation.
function signedVisualScale(values){return Math.max(0.01,...values.filter(Number.isFinite).map(Math.abs));}
function signedVerticalBars(items,unit,scale){
 const limit=Number.isFinite(scale)&&scale>0?scale:signedVisualScale(items.map(x=>x.value));
 const width=Math.max(132,items.length*66),step=width/items.length;
 const fmtSigned=v=>Number.isFinite(v)?(v>0?"+":"")+fmt(v)+unit:"Unavailable";
 return '<div class="signed-visual"><svg viewBox="0 0 '+width+' 120" role="img" aria-label="'+esc(items.map(x=>x.label+": "+fmtSigned(x.value)).join("; "))+'"><line x1="5" x2="'+(width-5)+'" y1="60" y2="60" class="sv-zero"/>'+items.map((x,j)=>{const cx=step*(j+.5),v=x.value,ok=Number.isFinite(v),h=ok?Math.min(36,Math.abs(v)/limit*36):0,y=60-(v>0?h:0),kind=ok?(v>0?"positive":v<0?"negative":"zero"):"missing";
 return '<g><text x="'+cx+'" y="12" class="sv-label">'+esc(x.label)+'</text><line x1="'+cx+'" x2="'+cx+'" y1="24" y2="96" class="sv-track"/>'+(ok?'<rect x="'+(cx-9)+'" y="'+(v===0?59:y)+'" width="18" height="'+Math.max(v===0?2:0,h)+'" rx="2" class="sv-'+kind+'"/>':'<text x="'+cx+'" y="64" class="sv-missing">—</text>')+'<text x="'+cx+'" y="114" class="sv-value">'+esc(ok?fmtSigned(v):"—")+'</text></g>';}).join("")+'</svg><div class="small">'+(items.some(x=>Number.isFinite(x.value))?'Shared axis ±'+esc(fmt(limit)+unit)+' · zero centre':"No verified changes")+'</div></div>';
}
// Rate decomposition is context, not an independent directional probability.
function ratesTransmissionModel(metrics,n=5){
 const get=id=>metrics.find(m=>m.id===id);
 const nominal=get("US10Y"),real=get("US10Y_REAL"),breakeven=get("US10Y_BREAKEVEN"),proxy=get("US10Y_BREAKEVEN_PROXY"),front=get("US02Y"),key="change"+n;
 const current=m=>m?.status==="LATEST_AVAILABLE"&&Number.isFinite(m.value)&&Number.isFinite(m[key])&&m.changeUnit==="bps"&&typeof m.date==="string";
 const matched=(...ms)=>ms.every(current)&&ms.every(m=>m.date===ms[0].date);
 const agrees=b=>matched(nominal,real,b)&&Math.abs((nominal.value-real.value-b.value)*100)<=2.01&&Math.abs(nominal[key]-real[key]-b[key])<=2.01;
 const officialReady=agrees(breakeven),proxyReady=!current(breakeven)&&agrees(proxy),ready=officialReady||proxyReady;
 const rd=current(real)?real[key]:null,bd=ready?(officialReady?breakeven:proxy)[key]:null,nd=current(nominal)&&(!current(real)||nominal.date===real.date)?nominal[key]:null;
 const direction=v=>v>=5?1:v<=-5?-1:0;
 const rateSignal=rd===null?"Unconfirmed":direction(rd)>0?"Real-rate headwind":direction(rd)<0?"Real-rate tailwind":"Real-rate move muted";
 const driver=!ready?(rd===null?"No current real-yield change.": "Real-rate direction verified; full nominal decomposition unconfirmed.")+(current(breakeven)&&matched(nominal,real,breakeven)?" Published components do not reconcile within rounding tolerance.":""):Math.abs(rd)>Math.abs(bd)?"Real yields dominate the nominal move.":Math.abs(bd)>Math.abs(rd)?"Inflation compensation dominates the nominal move.":"Real yields and inflation compensation contribute similarly.";
 const curveReady=matched(front,nominal),spreadChange=curveReady?nominal[key]-front[key]:null;
 const curve=spreadChange===null?"Unconfirmed":Math.abs(spreadChange)<5?"Little change":front[key]<=0&&nominal[key]<=0?"Bull "+(spreadChange>0?"steepening":"flattening"):front[key]>=0&&nominal[key]>=0?"Bear "+(spreadChange>0?"steepening":"flattening"):(spreadChange>0?"Mixed steepening":"Mixed flattening");
 return {ready,date:rd!==null?real.date:null,nominalDate:nd!==null?nominal.date:null,curveDate:curveReady?nominal.date:null,rd,bd,nd,rateSignal,driver,curve,spreadChange,compensationBasis:officialReady?"Published breakeven":proxyReady?"Nominal-minus-real proxy":"Unavailable"};
}
function ratesTransmissionPanel(metrics){
 const m=ratesTransmissionModel(metrics,windowN),basis=m.date??"No current real-yield observation";
 const rows=[["Nominal 10Y",m.nd],["Real 10Y",m.rd],[m.compensationBasis==="Nominal-minus-real proxy"?"Inflation proxy":"Breakeven",m.bd],["10Y − 2Y",m.spreadChange]];
 const body='<div class="inside"><div class="toolbar">'+[1,3,5].map(n=>btn(n+"D","window",n,n===windowN)).join("")+'</div><p><b>'+esc(m.rateSignal)+'</b> · '+esc(basis)+' · '+esc(windowN)+'D</p><p class="small">'+esc(m.driver)+' Inflation compensation: '+esc(m.compensationBasis)+'.</p>'+signedVerticalBars(rows.map(([label,value])=>({label,value}))," bp")+'<p><b>Curve:</b> '+esc(m.curve)+' · '+esc(m.curveDate??"No matched curve observation")+'</p><p class="small">Falling real yields generally support gold and long-duration equities, all else equal; rising real yields do the reverse. Confirm with USD, credit spreads, earnings and price action. Curve slope is a separate signal. Five-bp display threshold is a heuristic, not a backtested trigger.</p><p class="small"><a href="https://fred.stlouisfed.org/series/DFII10" target="_blank" rel="noopener noreferrer">Real yield (DFII10)</a> · <a href="https://fred.stlouisfed.org/series/T10YIE" target="_blank" rel="noopener noreferrer">Breakeven (T10YIE)</a></p></div>';
 return card("Rates transmission · gold & growth equities",body,"Published dated data, not intraday event attribution. Breakevens include risk and liquidity premiums. No automatic buy/sell signal.");
}
// One rates transmission evidence family; do not count each tenor as an independent vote.
function realRateRegimeContext(s){
 const expected=s?.expectedSession,metrics=s?.macro?.metrics??[],bulk=s?.bulkMarket;
 const metric=id=>metrics.find(m=>m.id===id),current=m=>!!expected&&m?.date===expected&&m.status==="LATEST_AVAILABLE"&&m.changeUnit==="bps"&&Number.isFinite(m.change5);
 const real=["US05Y_REAL","US07Y_REAL","US10Y_REAL","US20Y_REAL","US30Y_REAL"].map(metric),ready=real.every(current),changes=ready?real.map(m=>m.change5):[];
 const direction=!ready?"UNCONFIRMED":changes.every(v=>v<=-5)?"BROAD_REAL_RATE_EASING":changes.every(v=>v>=5)?"BROAD_REAL_RATE_TIGHTENING":"MIXED_OR_MUTED";
 const p=symbol=>bulk?.session===expected&&Array.isArray(bulk.rows)?bulk.rows.find(r=>r.symbol===symbol)?.returns?.[5]:null;
 const relative=(a,b)=>Number.isFinite(p(a))&&Number.isFinite(p(b))?p(a)-p(b):null;
 const be5=metric("US05Y_BREAKEVEN"),be10=metric("US10Y_BREAKEVEN"),fwd=metric("US5Y5Y_INFLATION"),inflation=[be5,be10,fwd].every(current)?[be5,be10,fwd].every(m=>m.change5<0)?"INFLATION_COMPENSATION_FALLING":[be5,be10,fwd].every(m=>m.change5>0)?"INFLATION_COMPENSATION_RISING":"MIXED_INFLATION_COMPENSATION":"UNCONFIRMED";
 const breadth=relative("RSP","SPY"),chips=relative("SMH","QQQ"),cyclicals=relative("XLY","XLP"),creditProxy=relative("HYG","LQD"),gold=p("GLD"),tech=p("QQQ"),dollar=p("UUP"),reits=p("XLRE"),utilities=p("XLU"),bonds=p("TLT");
 const hy=metric("US_HY_OAS"),ccc=metric("US_CCC_OAS"),directCredit=current(hy)&&current(ccc)?hy.change5<=0&&ccc.change5<=0?"ORDERLY":"WIDENING_OR_MIXED":"UNCONFIRMED";
 const confirm=[breadth,chips,cyclicals].every(Number.isFinite),leadership=confirm?(breadth>0&&chips>0&&cyclicals>0?"BROADENING": "INCOMPLETE"):"UNCONFIRMED";
 const interpretation=direction==="BROAD_REAL_RATE_EASING"?(leadership==="BROADENING"&&directCredit==="ORDERLY"?"Rate relief has cross-asset confirmation; still require native trend repair.":"Rate relief supports a tactical recovery, but growth concern and/or incomplete credit or leadership confirmation prevent a durable bottom call."):direction==="BROAD_REAL_RATE_TIGHTENING"?"Broad real-rate headwind; test earnings and price resilience.":"No broad directional real-rate inference; retain conditional thesis.";
 return {date:expected??null,direction,changes,inflation,breadth,chips,cyclicals,creditProxy,directCredit,leadership,gold,tech,dollar,reits,utilities,bonds,interpretation};
}
function realRateRegimePanel(s){
 const r=realRateRegimeContext(s),fmtChange=v=>Number.isFinite(v)?(v>0?"+":"")+fmt(v)+"%":"—",rel=v=>Number.isFinite(v)?(v>0?"+":"")+fmt(v)+" pp":"—";
 const rows=[["Gold / USD proxy",fmtChange(r.gold)+" / "+fmtChange(r.dollar),"Gold with falling real yields and softer USD supports the opportunity-cost mechanism, not guaranteed causation."],["Nasdaq / semis",fmtChange(r.tech)+" / SMH−QQQ "+rel(r.chips),"Lower discount rates help valuations, but weak chip leadership is incomplete confirmation."],["Broadening / consumers","RSP−SPY "+rel(r.breadth)+" / XLY−XLP "+rel(r.cyclicals),"Relative participation and cyclicals discriminate relief from growth concern."],["Credit",r.directCredit+" / HYG−LQD "+rel(r.creditProxy),"ETF-price proxy is duration-confounded; never substitute for direct OAS."],["Long duration","XLRE "+fmtChange(r.reits)+" / XLU "+fmtChange(r.utilities)+" / TLT "+fmtChange(r.bonds),"Long real yields affect financing and discount rates; sector performance must confirm."]];
 return card("Real-rate regime · market and thesis transmission",'<div class="inside"><p><b>'+esc(r.direction.replaceAll("_"," "))+'</b> · '+esc(r.date??"No completed session")+' · 5D</p><p>'+esc(r.interpretation)+'</p><p class="small">Inflation: '+esc(r.inflation.replaceAll("_"," "))+' · Leadership: '+esc(r.leadership)+'</p></div>'+table(["Channel","Matched 5D observations","Conditional interpretation"],rows.map(row=>row.map(esc))),"Context only; no independent vote, approved Compass score, trade or probability. Daily published rates and unadjusted grouped ETF price returns; missing data stays unconfirmed.");
}
function realYieldCurveEducation(metrics){
 const rows=[
 ["US02Y_REAL_EST","2Y estimated real rate","Monthly nominal 2Y average minus Cleveland Fed 2Y inflation expectation. Model-dependent; not a traded TIPS yield.","FX, banks, small caps, consumer credit","Weeks to months; nominal 2Y for intraday"],
 ["US05Y_REAL","5Y real yield","Medium-term inflation-adjusted Treasury discount rate; useful for policy transmission.","Gold, growth, cyclicals, small caps","Swing to 1–3 months"],
 ["US07Y_REAL","7Y real yield","Intermediate real discount rate linking medium and longer maturities.","Gold, technology, intermediate-duration assets","Swing to position"],
 ["US10Y_REAL","10Y real yield","Core long-term real discount rate and gold opportunity-cost reference.","Gold, Nasdaq, semiconductors, REITs","Swing to multi-month"],
 ["US20Y_REAL","20Y real yield","Long-duration real discount rate.","Utilities, infrastructure, REITs, long bonds","Weeks to multi-year"],
 ["US30Y_REAL","30Y real yield","Very long-duration real discount rate.","Utilities, infrastructure, pensions, long bonds","Position to multi-year"],
 ["US05Y_BREAKEVEN","5Y breakeven","Inflation compensation over the coming five years, including risk/liquidity premiums.","Gold, energy, rate-sensitive equity","Swing to medium term"],
 ["US10Y_BREAKEVEN","10Y breakeven","Inflation compensation over ten years; not a pure CPI forecast.","Gold, growth, bonds","Swing to long term"],
 ["US5Y5Y_INFLATION","5Y5Y forward inflation","Average implied inflation compensation in years 6–10; longer-run anchoring.","Bonds, FX, valuations","Weeks to multi-year"],
 ["US_REAL_10_5","10Y − 5Y real spread","Longer real rate minus medium real rate; slope, not absolute tightening.","Gold, growth, cyclicals","Swing to position"],
 ["US_REAL_30_10","30Y − 10Y real spread","Long-end real curve slope; duration and real term-premium context.","Utilities, REITs, infrastructure","Position to multi-year"]
 ];
 const get=id=>metrics.find(m=>m.id===id),fallback={US05Y_BREAKEVEN:"US05Y_BREAKEVEN_PROXY",US10Y_BREAKEVEN:"US10Y_BREAKEVEN_PROXY",US5Y5Y_INFLATION:"US5Y5Y_INFLATION_PROXY"};
 const current=m=>m&&Number.isFinite(m.value)&&!["UNAVAILABLE","STALE_OR_LAGGED"].includes(m.status);
 const cells=rows.map(([id,label,meaning,sectors,horizon])=>{const primary=get(id),alt=get(fallback[id]),m=current(primary)?primary:current(alt)?alt:primary??alt;
 const state=m?.status??"UNAVAILABLE",proxy=m?.id===fallback[id]||id==="US02Y_REAL_EST";const delta=n=>current(m)&&Number.isFinite(m?.["change"+n])?(m["change"+n]>0?"+":"")+fmt(m["change"+n])+" bp":"—";
 return [esc(label)+(proxy?' <span class="small">· proxy</span>':""),Number.isFinite(m?.value)?fmt(m.value)+"%":"—",delta(1),delta(3),delta(5),esc(m?.date??"—")+" · "+esc(state.replaceAll("_"," ")),esc(meaning),esc(sectors),esc(horizon),m?.url?'<a href="'+esc(m.url)+'" target="_blank" rel="noopener noreferrer">'+esc(m.source??"Source")+'</a>':"—"];});
 return card("Real yields & inflation expectations · field guide",'<div class="inside"><p><b>How to read:</b> real yield is inflation-adjusted; rising real yields are generally a headwind for gold and long-duration equities, falling yields a tailwind, conditional on USD, earnings and credit. Tenor is bond maturity, not trade holding time. Sector relevance is a research heuristic, not measured beta. Banks and small caps also depend on nominal funding costs, curve shape and credit.</p><p class="small">Official US Treasury TIPS curve: 5/7/10/20/30Y. 2Y uses monthly GS2 minus EXPINF2YR only on matching months; no daily changes. Daily data is not a 5-minute FOMC entry signal. Forward and breakeven proxies are distinctly labelled.</p></div>'+table(["Measure","Level","1D","3D","5D","Observation / state","What it means","Most relevant assets","Research horizon","Source"],cells),"Source-dated levels and matched completed-session changes. Missing/stale is not neutral; no independent scoring uplift.");
}
function macroVisualGroups(metrics){
 const groups=[["Treasury yields",["US02Y","US05Y_NOMINAL","US10Y","US30Y"]],["Real yields",["US05Y_REAL","US07Y_REAL","US10Y_REAL","US20Y_REAL","US30Y_REAL"]],["Curve & inflation compensation",["US_10_2","US_30_2","US_REAL_10_5","US_REAL_30_10","US05Y_BREAKEVEN","US10Y_BREAKEVEN","US5Y5Y_INFLATION","US10Y_BREAKEVEN_PROXY"]],["Credit & rate differentials",["US_HY_OAS","US_CCC_OAS","US_JP_2Y","US_DE_2Y"]]];
 const allowed=new Set(groups.flatMap(g=>g[1]));
 const changes=m=>m?.status!=="STALE_OR_LAGGED"&&m?.status!=="UNAVAILABLE"&&Number.isFinite(m?.value)&&m.changeUnit==="bps"?[m.change1,m.change3,m.change5]:[null,null,null];
 const selected=metrics.filter(m=>allowed.has(m.id)),scale=signedVisualScale(selected.flatMap(changes));
 return groups.map(([label,ids])=>card(label,'<div class="inside"><div class="condition-visual-grid">'+ids.map(id=>{const m=selected.find(m=>m.id===id);if(!m)return '<article class="condition-visual-card"><b>'+esc(id)+'</b><p class="small">Unavailable</p></article>';
 const vals=changes(m);return '<article class="condition-visual-card"><div class="condition-visual-head">'+btn(m.label,"macro",m.id)+'<span class="small">'+esc(m.status.replaceAll("_"," "))+'</span></div><div class="condition-number">'+macroValue(m)+'</div><div class="small">'+esc(m.date??"No observation")+'</div>'+signedVerticalBars(["1D","3D","5D"].map((label,j)=>({label,value:vals[j]}))," bp",scale)+'<details><summary>Source &amp; basis</summary><p class="small">'+esc(m.source)+'</p>'+(m.url?'<a href="'+esc(m.url)+'" target="_blank" rel="noopener noreferrer">Source reference</a>':"")+'</details></article>';}).join("")+'</div></div>',"Level is the published observation. Bars are verified changes in basis points, not risk scores; stale or unmatched changes remain missing.")).join("");
}
function divergenceVisualCards(ready){
 const matched=ready.filter(({w})=>[w?.left,w?.right,w?.gap].every(Number.isFinite));
 if(!matched.length)return "";
 const scale=signedVisualScale(matched.flatMap(({w})=>[w.left,w.right]));
 const make=({c,w})=>'<article class="condition-visual-card divergence-visual-card"><div class="condition-visual-head"><b>'+esc(c.title)+'</b><span class="small">'+esc(c.family)+'</span></div><div class="condition-gap"><span class="condition-number">'+(w.gap>0?"+":"")+fmt(w.gap)+' pp</span><span class="small">A − B · '+esc(w.window)+'</span></div>'+signedVerticalBars([{label:"A",value:w.left},{label:"B",value:w.right}],"%",scale)+'<div class="small"><b>A:</b> '+esc(c.leftLabel??"Not supplied")+'<br><b>B:</b> '+esc(c.rightLabel??"Not supplied")+'</div><div class="small">'+esc(w.asOf)+' · '+esc(c.windowBasis==="BULK_COMPLETED_CLOSE"?"Grouped closes":"Matched history")+'</div><details><summary>Conditions &amp; reasoning</summary><p class="small">'+esc(c.nextTest??"No next test supplied")+'</p><p class="small">'+esc(c.chart??"")+'</p>'+((c.sources??[]).filter(s=>typeof s.url==="string"&&s.url.startsWith("https://")).map(s=>'<a class="small sv-source" href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.label)+'</a>').join(""))+'</details></article>';
 return '<div class="inside"><div class="condition-visual-grid">'+matched.slice(0,8).map(make).join("")+'</div>'+(matched.length>8?'<details class="sv-more"><summary>More matched relationship cards · '+(matched.length-8)+'</summary><div class="condition-visual-grid">'+matched.slice(8).map(make).join("")+'</div></details>':"")+'</div>';
}

// Four real closes, not an interpolation of return figures. Keep the latest completed mark separate from provider quotes.
function closePath(points,close,asOf,change3,format=fmt){
 const safe=Array.isArray(points)&&points.length===4&&Number.isFinite(close)&&close>0&&typeof asOf==="string"&&points.every((p,i)=>typeof p?.date==="string"&&Number.isFinite(Date.parse(p.date))&&Number.isFinite(p.close)&&p.close>0&&(!i||Date.parse(p.date)>Date.parse(points[i-1].date)))&&points[3].date===asOf&&Math.abs(points[3].close-close)<1e-7;
 const change=safe?100*(close/points[0].close-1):null;
 if(!safe||!Number.isFinite(change3)||Math.abs(change-change3)>.05)return '<div class="close-path"><span class="small">3-session change</span> <b class="'+tone(change3)+'">'+pct(change3)+'</b><div class="small">Four-close path unavailable</div></div>';
 const lo=Math.min(...points.map(p=>p.close)),hi=Math.max(...points.map(p=>p.close)),span=hi-lo||1,x=i=>16+i*66,y=v=>hi===lo?33:12+42*(hi-v)/span,kind=change>=0?"up":"down";
 return '<div class="close-path"><div class="close-path-head"><span class="small">3-session change</span><b class="'+tone(change)+'">'+pct(change)+'</b></div><svg viewBox="0 0 230 82" class="close-path-svg '+kind+'" role="img" aria-label="'+esc(points.map(p=>p.date+" "+format(p.close)).join("; "))+'"><polyline points="'+points.map((p,i)=>x(i)+","+y(p.close)).join(" ")+'" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/>'+points.map((p,i)=>'<circle cx="'+x(i)+'" cy="'+y(p.close)+'" r="'+(i===3?4:2.7)+'" fill="currentColor"/><text x="'+x(i)+'" y="75" text-anchor="middle">'+esc(p.date.slice(5,10))+'</text>').join("")+'</svg><div class="small">'+esc(format(points[0].close))+' → '+esc(format(close))+'</div><div class="small">Closing range '+esc(format(lo))+' – '+esc(format(hi))+'</div></div>';
}
function equityClosePath(r){return closePath(r.closeHistory,r.price,r.session,r.returns?.[3]);}
function rail(r){
 const b=band(r,"D",period),ready=readyVisualRow(r)&&b?.warmup==="READY"&&[b.upper,b.ema,b.lower].every(Number.isFinite)&&b.lower<=b.ema&&b.ema<=b.upper;
 const close=Number.isFinite(r.price)?r.price:null;
 return '<div class="price-watch-card"><div class="small">'+esc(r.label)+'</div><strong>'+esc(r.symbol)+'</strong><div class="condition-number">'+fmt(close)+'</div><div class="small">'+(close===null?"Last close unavailable":"Last close · "+esc(r.session))+'</div>'+equityClosePath(r)+'<div class="vertical-pair"><div class="vertical-price">'+verticalLevels(ready?visualBandLevels(b,close):[{label:"Latest close",value:close,kind:"mark"}])+'</div>'+verticalMomentum(r.momentum?.find(x=>x.frame==="D"),"D")+'</div><div class="small">'+(ready?"Daily "+period+" EMA · completed session":"Ready EMA band unavailable")+'</div>'+(displayQuote(r)?'<div class="small">Separate provider quote '+fmt(displayQuote(r).price)+' · '+esc(quoteTime(r))+'</div>':"")+'</div>';
}
const rowFor=s=>snapshot?.rows.find(r=>r.symbol===s);
const visible=()=>snapshot.rows.filter(r=>(group==="All"||r.group===group)&&(!search||((r.symbol+" "+r.label).toLowerCase().includes(search.toLowerCase()))));
const filterBar=()=>'<div class="toolbar">'+["All","Indices","Sectors","Themes","Macro proxies","Bonds","Equities"].map(g=>btn(g,"group",g,g===group)).join("")+'</div>';

let screenFilter="All",screenSort="stoch",screenDirection="asc";

let xlWindow=5,xlBenchmark="Absolute";
const xlNames={XLB:"Materials",XLC:"Communication",XLE:"Energy",XLF:"Financials",XLI:"Industrials",XLK:"Technology",XLP:"Staples",XLRE:"Real estate",XLU:"Utilities",XLV:"Healthcare",XLY:"Discretionary"};
const xlWindows=[1,3,5],xlBenchmarks=["Absolute","SPY","RSP","QQQ"];
// Preserve a single matched source/session across the entire comparison.
// A missing cell is null, never zero; provider quote changes are not inputs.
function xlComparisonModel(snapshot,n=5,benchmark="Absolute"){
 const syms=Object.keys(xlNames),session=snapshot.expectedSession??null;
 const unique=(rows,s)=>{const matches=rows.filter(r=>r?.symbol===s);return matches.length===1?matches[0]:null;};
 const br=Array.isArray(snapshot.bulkMarket?.rows)?snapshot.bulkMarket.rows:[],bulk=snapshot.bulkMarket;
 const bulkRef=unique(br,"SPY"),bulkReady=!!session&&bulk?.session===session&&typeof bulk.source==="string"&&!!bulk.source&&bulkRef?.session===session&&Object.values(bulkRef.returns??{}).some(Number.isFinite);
 const data=bulkReady?br:(Array.isArray(snapshot.rows)?snapshot.rows:[]);
 const ref=unique(data,"SPY"),source=bulkReady?bulk.source:ref?.sourceUrl;
 const get=s=>unique(data,s);
 const eligible=r=>!!session&&!!source&&r?.session===session&&(bulkReady?r.source===source&&r.status==="COMPLETED_CLOSE":r.status==="INDICATIVE"&&r.sourceUrl===source);
 const value=(r,k)=>eligible(r)&&Number.isFinite(r.returns?.[k])?r.returns[k]:null;
 const baseline=benchmark==="Absolute"?null:get(benchmark);
 const compare=(r,k)=>{const a=value(r,k),b=value(baseline,k);return a===null?null:benchmark==="Absolute"?a:b===null?null:a-b;};
 const matrixRows=syms.map(s=>{const r=get(s);return {s,label:xlNames[s],close:eligible(r)?r.price??r.close??null:null,absolute:Object.fromEntries(xlWindows.map(k=>[k,value(r,k)])),values:Object.fromEntries(xlWindows.map(k=>[k,compare(r,k)])),relative:Object.fromEntries(xlBenchmarks.slice(1).map(b=>[b,Object.fromEntries(xlWindows.map(k=>{const a=value(r,k),v=value(get(b),k);return [k,a===null||v===null?null:a-v];}))]))};});
 // The matrix retains canonical ticker order; only the ranking follows n.
 const rows=[...matrixRows].sort((a,b)=>{const x=a.values[n],y=b.values[n];return x!==null&&y!==null?y-x:x!==null?-1:y!==null?1:a.s.localeCompare(b.s);});
 const values=rows.map(r=>r.values[n]).filter(Number.isFinite),absolute=rows.map(r=>r.absolute[n]).filter(Number.isFinite);
 return {rows,matrixRows,source:source??null,session,bulkReady,values,absolute,baseline:value(baseline,n),cells:matrixRows.reduce((sum,r)=>sum+xlWindows.filter(k=>r.values[k]!==null).length,0),count:matrixRows.filter(r=>xlWindows.every(k=>r.values[k]!==null)).length};
}
function xlSigned(v,relative=false){return Number.isFinite(v)?(v>0?"+":"")+v.toFixed(2)+(relative?" pp":"%"):"—";}
// Collection-derived risk appetite is distinct from provider news/social sentiment.
// Use one matched completed US session, one source, five-session returns and no quote fallback.
function paretoMarketMood(s){
 const unavailable={session:s?.expectedSession??null,source:null,groups:[],coverage:0,label:"Unavailable"};
 if(!s?.expectedSession||(s.publicResearch&&!s.privateMarket))return unavailable;
 const m=xlComparisonModel(s,5,"Absolute"),session=m.session,source=m.source;
 if(!source)return unavailable;
 const data=m.bulkReady?s.bulkMarket.rows:s.rows??[];
 const value=symbol=>{
  const matches=data.filter(r=>r?.symbol===symbol),r=matches.length===1?matches[0]:null;
  return r?.session===session&&(m.bulkReady?r.status==="COMPLETED_CLOSE"&&r.source===source:r.status==="INDICATIVE"&&r.sourceUrl===source)&&Number.isFinite(r.returns?.[5])?r.returns[5]:null;
 };
 const pair=(a,b)=>{const x=value(a),y=value(b);return x===null||y===null?null:x-y;};
 // 0.10 pp display deadband, not a calibrated predictive threshold.
 const sign=x=>x===null?null:x>.1000000001?1:x<-.1000000001?-1:0;
 const groups=[
  ["Equity tape",[["SPY 5D",value("SPY")]]],
  ["Participation proxies",[["RSP − SPY",pair("RSP","SPY")],["IWM − SPY",pair("IWM","SPY")]]],
  ["Risk leadership",[["XLY − XLP",pair("XLY","XLP")],["SMH − QQQ",pair("SMH","QQQ")]]],
  ["Credit ETF proxy",[["HYG − LQD",pair("HYG","LQD")]]]
 ].map(([name,metrics])=>{
  const votes=metrics.map(x=>sign(x[1]));
  const state=votes.includes(null)?"Unavailable":votes.every(v=>v===1)?"Risk-on":votes.every(v=>v===-1)?"Risk-off":"Mixed / flat";
  return {name,metrics,state};
 });
 const coverage=groups.filter(g=>g.state!=="Unavailable").length,on=groups.filter(g=>g.state==="Risk-on").length,off=groups.filter(g=>g.state==="Risk-off").length;
 const credit=groups[3].state,participation=groups[1].state;
 const label=coverage<3||credit==="Unavailable"||participation==="Unavailable"?"Insufficient coverage":on>=3?"Risk-on leaning":off>=3?"Risk-off leaning":"Mixed / transitional";
 return {session,source,groups,coverage,on,off,label};
}
// Near-term transition uses a single unadjusted bulk-price source, not a
// splice into the separately registered native-history retrospective study.
function currentBulkMoodTransition(s){
 const m=s?.bulkMarket,session=s?.expectedSession;
 if(!session||s.publicResearch&&!s.privateMarket||m?.session!==session||typeof m.source!=="string"||!m.source||!Array.isArray(m.bridgeSessions)||!Array.isArray(m.rows))return null;
 const dates=m.bridgeSessions.slice(0,7);
 if(dates.length!==7||dates[0]!==session||dates.some((d,i)=>typeof d!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d)||i>0&&d>=dates[i-1]))return null;
 const syms=["SPY","RSP","IWM","SMH","QQQ","XLY","XLP","HYG","LQD"],prices=new Map();
 for(const sym of syms){
  const rows=m.rows.filter(r=>r?.symbol===sym);if(rows.length!==1)return null;const r=rows[0];
  if(r.session!==session||r.status!=="COMPLETED_CLOSE"||r.source!==m.source||!Array.isArray(r.bridgeCloses))return null;
  const values=dates.map(d=>{const a=r.bridgeCloses.filter(x=>x?.date===d);return a.length===1&&Number.isFinite(a[0].close)&&a[0].close>0?a[0].close:null;});
  if(values.some(v=>v===null)||values[0]!==r.close)return null;prices.set(sym,values);
 }
 const sign=x=>x>.1000000001?1:x<-.1000000001?-1:0;
 const vote=a=>a.every(v=>sign(v)===1)?1:a.every(v=>sign(v)===-1)?-1:0;
 const classify=i=>{const [s,r,w,m,q,y,p,h,l]=syms.map(s=>{const a=prices.get(s);return 100*(a[i]/a[i+5]-1);});const v=[vote([s]),vote([r-s,w-s]),vote([y-p,m-q]),vote([h-l])];return v.filter(x=>x===1).length>=3?"ON":v.filter(x=>x===-1).length>=3?"OFF":"MIXED";};
 const state=classify(0),previous=classify(1);
 return {date:session,previousDate:dates[1],state,previous,transition:state===previous?null:previous+"_TO_"+state,source:m.source};
}
function paretoMarketMoodPanel(s,compact=false){
 const m=paretoMarketMood(s),available=m.coverage>=3&&m.label!=="Insufficient coverage";
 const state=m.label==="Risk-on leaning"?"ON":m.label==="Risk-off leaning"?"OFF":m.label==="Mixed / transitional"?"MIXED":null;
 const label=state==="ON"?"Strong risk appetite":state==="OFF"?"Weak risk appetite":state==="MIXED"?"Mixed risk appetite":"Insufficient current evidence";
 const reading=state==="ON"?"Risk assets are showing relative strength. Not a buy signal.":state==="OFF"?"Defensive conditions; a rebound is still possible. Weakness is not a sell signal.":state==="MIXED"?"Evidence is split; direction remains unconfirmed.":"Wait for matched market data; missing is not neutral.";
 const q=s.marketAccess==="CONNECTED"&&s.privateMarket?s.quantRetrospective:null,r=q?.rows?.find(x=>x.id==="QUANT-RETRO-MARKET-MOOD-TRANSITIONS-v1"),cur=r?.measurement?.current;
 const bulk=currentBulkMoodTransition(s),bulkValid=available&&m.coverage===4&&bulk?.state===state&&bulk?.date===m.session;
 const nativeValid=available&&m.coverage===4&&r?.status==="MEASURED_UNQUALIFIED"&&q?.session===m.session&&cur?.date===m.session&&cur.state===state;
 const valid=bulkValid||nativeValid,observed=bulkValid?bulk:cur;
 const names={OFF_TO_MIXED:"Early recovery candidate",MIXED_TO_ON:"Risk appetite strengthening",OFF_TO_ON:"Sharp improvement candidate",ON_TO_MIXED:"Risk appetite cooling",MIXED_TO_OFF:"Weakness broadening",ON_TO_OFF:"Sharp deterioration candidate"};
 const transition=valid?(names[observed.transition]??"No regime change on the latest completed session"):"Not verified for this session";
 const rows=m.groups.map(g=>[esc(g.name),g.metrics.map(([n,v])=>esc(n)+" "+xlSigned(v,n!=="SPY 5D")).join(" · "),esc(g.state==="Risk-on"?"Strong":g.state==="Risk-off"?"Weak":g.state)]);
 const strong=m.groups.filter(g=>g.state==="Risk-on").map(g=>g.name).join(", "),weak=m.groups.filter(g=>g.state==="Risk-off").map(g=>g.name).join(", ");
 const details=rows.length?table(["Evidence","5-session change","Reading"],rows):'<p class="small">Awaiting authorized matched observations.</p>';
 const body='<div class="inside"><div class="eyebrow">Current conditions · not a forecast</div><h3>'+esc(label)+'</h3><p>'+esc(reading)+'</p><p class="small">'+esc(m.session??"Session unavailable")+' · '+m.coverage+'/4 evidence groups · '+esc(m.source??"Source unavailable")+'</p>'+(strong?'<p><b>Strength:</b> '+esc(strong)+'</p>':'')+(weak?'<p><b>Weakness:</b> '+esc(weak)+'</p>':'')+'<p><b>Recovery / deterioration watch:</b> '+esc(transition)+'</p><p class="small">'+(bulkValid?'Matched bulk-price sessions '+esc(bulk.previousDate)+' → '+esc(bulk.date)+' · '+esc(bulk.source)+'; unadjusted diagnostic, separate from Quant history.':valid?'Consecutive native historical completed sessions; retrospective research only.':cur?.date?'Historical calculation last aligned '+esc(cur.date)+'; not used to infer today’s transition.':'Awaiting a matched historical transition receipt.')+'</p>'+(compact?'<details><summary>Evidence breakdown</summary>'+details+'</details><p>'+btn("Market conditions","page","market-conditions")+'</p>':details)+'<p class="small">ETF price-based conditions, not social sentiment or predictive probabilities. Quant transition study is exploratory. Credit and participation are proxies.</p></div>';
 return card("Market conditions & recovery watch",body);
}
function xlChart(m,n,benchmark,description="Ranked sector returns"){
 const rel=benchmark!=="Absolute",max=Math.max(.1,...m.values.map(Math.abs)),half=180,scale=v=>v/max*half;
 // Fixed geometry and SVG attributes work under the existing strict CSP.
 // Separate negative/positive bars around a common zero baseline.
 return '<div class="xl-bars" role="list" aria-label="'+esc(description)+'">'+m.rows.map((r,i)=>{
  const v=r.values[n],available=Number.isFinite(v),len=available?Math.abs(scale(v)):0,x=available&&v<0?half-len:half;
  const label=r.s+" "+r.label+" "+xlSigned(v,rel);
  return '<div class="xl-bar-row" role="listitem"><span class="xl-rank">'+(available?i+1:"—")+'</span><button class="link xl-name" data-instrument="'+esc(r.s)+'"><b>'+esc(r.s)+'</b><span>'+esc(r.label)+'</span></button><svg viewBox="0 0 360 24" preserveAspectRatio="none" class="xl-bar" aria-label="'+esc(label)+'" role="img"><line x1="180" x2="180" y1="0" y2="24" class="xl-zero"/>'+(available?'<rect x="'+x.toFixed(3)+'" y="4" width="'+len.toFixed(3)+'" height="16" rx="2" class="'+(v>0?"xl-positive":v<0?"xl-negative":"xl-flat")+'"/>'+(v===0?'<circle cx="180" cy="12" r="3" class="xl-flat"/>':""):"<text x='180' y='16' text-anchor='middle' class='xl-no-data'>No data</text>")+'</svg><b class="xl-number '+tone(v)+'">'+xlSigned(v,rel)+'</b></div>';
 }).join("")+'</div>';
}
// Relative sentiment is a different measure from absolute bullish/bearish tone.
function xlSentimentModel(m,p){
 const sectorRows=(p?.rows??[]).filter(x=>x.kind==="SECTOR"),out=m.matrixRows.map(r=>{
  const matches=sectorRows.filter(x=>x.label===r.s),x=matches.length===1?matches[0]:null;
  const price=r.relative.SPY[5],rel=x?.relativeTone??"UNKNOWN";
  let state="UNAVAILABLE";
  if(x){
   if(x.asOf!==m.session||x.freshness!=="MATCHED SESSION")state="OLDER / UNMATCHED";
   else if(!Number.isFinite(price))state="PRICE UNAVAILABLE";
   else if(x.windowDays!==7||!["HOTTER","COOLER","IN_LINE"].includes(rel))state="BASIS UNAVAILABLE";
   else if(rel==="IN_LINE"||price===0)state="NO DIRECTIONAL TEST";
   else state=(price>0)===(rel==="HOTTER")?"ALIGNED":"DIVERGENCE WATCH";
  }
  return {symbol:r.s,price,rel,state,observation:x};
 });
 return out;
}
// Display labels are deliberately separate from the qualification model.
function xlSentimentView(x){
 const arrow=v=>v>0?"↑":v<0?"↓":"—";
 const price=Number.isFinite(x.price)?{label:arrow(x.price)+" "+xlSigned(x.price,true),tone:x.price>0?"up":x.price<0?"down":"muted"}:{label:"—",tone:"muted"};
 const sentiment={HOTTER:{label:"↑ Warmer",tone:"up"},COOLER:{label:"↓ Cooler",tone:"down"},IN_LINE:{label:"— Market-like",tone:"muted"},UNKNOWN:{label:"— No data",tone:"muted"}}[x.rel]??{label:"— No data",tone:"muted"};
 const readings={"ALIGNED":{label:x.price>0?"Both stronger":"Both weaker",tone:x.price>0?"up":"down",icon:"✓"},"DIVERGENCE WATCH":{label:x.price>0?"Price stronger":"Sentiment stronger",tone:"watch",icon:"↔"},"NO DIRECTIONAL TEST":{label:x.rel==="IN_LINE"?"No sentiment edge":"Price flat vs SPY",tone:"muted",icon:"—"},"OLDER / UNMATCHED":{label:"Dates differ",tone:"muted",icon:"—"},"PRICE UNAVAILABLE":{label:"Price missing",tone:"muted",icon:"—"},"BASIS UNAVAILABLE":{label:"Sentiment unverified",tone:"muted",icon:"—"},"UNAVAILABLE":{label:"Sentiment missing",tone:"muted",icon:"—"}};
 return {price,sentiment,reading:readings[x.state]??readings.UNAVAILABLE};
}
function xlSentimentPanel(m,onlyWatches=false){
 const p=readSentiSense(sentiSenseReports(snapshot.researchVault),m.session,Date.now(),"SECTOR");
 const all=xlSentimentModel(m,p),available=all.filter(x=>x.observation),rows=onlyWatches?all.filter(x=>x.state==="DIVERGENCE WATCH"):all;
 const source='<p class="small">SentiSense · '+available.length+'/11 sectors · '+esc(p.state)+' · <a href="https://sentisense.ai/" target="_blank" rel="noopener noreferrer">Source</a> '+(p.marker?btn("Research","report",p.marker):"")+'</p>';
 if(!available.length)return '<div class="inside"><h3>Price vs sentiment</h3>'+source+'<p class="small">Awaiting delivered sector observations. '+btn("Data Health","page","data-health")+'</p></div>';
 const aligned=all.filter(x=>x.state==="ALIGNED").length,watches=all.filter(x=>x.state==="DIVERGENCE WATCH").length,noEdge=all.filter(x=>x.state==="NO DIRECTIONAL TEST").length,missing=all.length-aligned-watches-noEdge;
 const summary='<div class="xl-sentiment-summary"><span><b>'+aligned+'</b> Agree</span><span><b>'+watches+'</b> Diverge</span><span><b>'+noEdge+'</b> No clear edge</span><span><b>'+missing+'</b> Incomplete</span></div>';
 const badge=(v)=>'<span class="xl-sentiment-chip '+v.tone+'">'+esc(v.label)+'</span>';
 const body=rows.length?table(["Sector","Price vs SPY · 5D","Sentiment vs market · 7D","What it means","Date"],rows.map(x=>{const v=xlSentimentView(x);return [btn(x.symbol,"instrument",x.symbol),badge(v.price),badge(v.sentiment),'<span class="xl-sentiment-chip '+v.reading.tone+'">'+esc(v.reading.icon+" "+v.reading.label)+'</span>'+(x.observation?'<details class="xl-sentiment-note"><summary>Why</summary><div class="small">'+esc(x.observation.note)+'</div></details>':""),esc(x.observation?.asOf??"—")];})):'<p class="small">No divergence watches in available, matched observations. Incomplete evidence is not a completed test.</p>';
 return '<div class="inside"><h3>'+ (onlyWatches?"Sector sentiment divergence watches":"Price vs sentiment")+'</h3>'+source+summary+body+'<p class="small">Warmer/cooler = more/less positive discussion than the market, not absolute bullishness. Market-like = no distinct sentiment edge; it can still be positive or negative. Compare same ending session only (5 trading sessions vs 7 calendar days). Divergences are research watches, not signals or flows.</p></div>';
}
function sectorComparison(compact=false){
 const m=xlComparisonModel(snapshot,xlWindow,xlBenchmark),relative=xlBenchmark!=="Absolute",values=m.values;
 // Do not render eleven empty rows when collection is healthy but the
 // owner session has not delivered the entitled observations.
 if(!m.cells&&snapshot.publicResearch&&!snapshot.privateMarket&&snapshot.collectionSummary?.prices>0){
  const c=snapshot.collectionSummary;
  return card("XL sector rotation",'<div class="inside"><p><b>Market observations collected · '+esc(c.session)+'</b></p><p>'+esc(c.prices)+'/'+esc(c.priceTotal)+' completed prices · '+esc(c.dailyEma??"—")+'/'+esc(c.historyTotal)+' daily EMA histories. The stored market snapshot is not loaded in this browser session.</p><p>Use the existing Pareto account sign-in in the header. The chart will populate automatically once its data is authorized.</p></div>'+xlSentimentPanel(m)+'',"No numerical market-data values are published from the owner cache without authorization.");
 }

 const leader=m.rows.find(r=>Number.isFinite(r.values[xlWindow])),laggard=m.rows.filter(r=>Number.isFinite(r.values[xlWindow])).at(-1);
 const hmax=Math.max(.01,...m.matrixRows.flatMap(r=>xlWindows.map(k=>Math.abs(r.values[k]??0))));
 const heat=v=>{if(!Number.isFinite(v))return '<span class="xl-heat xl-missing">—</span>';const level=Math.min(3,Math.max(1,Math.ceil(3*Math.abs(v)/hmax)));return '<span class="xl-heat '+(v===0?"xl-neutral":v>0?"xl-gain-"+level:"xl-loss-"+level)+'">'+xlSigned(v,relative)+'</span>';};
 const stats=[["Leading sector",leader?leader.s+" "+xlSigned(leader.values[xlWindow],relative):"Unavailable"],["Lagging sector",laggard?laggard.s+" "+xlSigned(laggard.values[xlWindow],relative):"Unavailable"],[relative?"Outperforming":"Advancing",values.length?values.filter(x=>x>0).length+"/"+values.length:"—"],["Leader–laggard spread",values.length>=2?(Math.max(...values)-Math.min(...values)).toFixed(2)+" pp":"—"]];
 const controls='<div class="xl-controls"><div class="toolbar" aria-label="Ranked bar chart window">'+xlWindows.map(n=>btn(n+"D","xlwindow",n,n===xlWindow)).join("")+'</div><div class="toolbar" aria-label="Benchmark">'+xlBenchmarks.map(b=>btn(b==="Absolute"?"Absolute":"vs "+b,"xlbenchmark",b,b===xlBenchmark)).join("")+'</div></div>';
 const heatmap='<div class="xl-heatmap"><h3>Return matrix</h3><p class="small">All three windows · fixed sector order</p>'+table(["Sector","1D","3D","5D"],m.matrixRows.map(r=>[btn(r.s,"instrument",r.s),...xlWindows.map(n=>heat(r.values[n]))]))+'</div>';
 const rawTable=table(["Sector","Close","1D","3D","5D",...xlBenchmarks.slice(1).flatMap(b=>xlWindows.map(n=>b+" "+n+"D"))],m.matrixRows.map(r=>[btn(r.s,"instrument",r.s),fmt(r.close),...xlWindows.map(n=>xlSigned(r.absolute[n])),...xlBenchmarks.slice(1).flatMap(b=>xlWindows.map(n=>xlSigned(r.relative[b][n],true)))]));
 return card("XL sector rotation · "+values.length+"/11 ranked",'<div class="inside xl-panel">'+controls+'<div class="xl-stats">'+stats.map(([label,v])=>'<div><span class="small">'+esc(label)+'</span><b>'+esc(v)+'</b></div>').join("")+'</div><p class="small">Completed US session '+esc(m.session??"unknown")+' · '+esc(m.source??"No entitled source")+' · '+m.cells+'/33 matched cells'+(relative?' · '+esc(xlBenchmark)+' '+xlWindow+'D return '+xlSigned(m.baseline):'')+'</p>'+(!values.length?'<div class="note">No matched sector observations for this window. Missing or unlicensed data is not zero performance.</div>':"")+'<div class="xl-layout"><div class="xl-ranked"><h3>'+xlWindow+'-session '+(relative?'relative performance vs '+esc(xlBenchmark):'price performance')+'</h3>'+xlChart(m,xlWindow,xlBenchmark)+'</div>'+heatmap+'</div>'+xlSentimentPanel(m)+(compact?'<p>'+btn("Full Markets view","page","markets")+'</p>':'<details class="xl-details"><summary>All benchmark comparisons · exact numbers</summary>'+rawTable+'</details>')+'</div>',"Same-source completed-session price returns. Relative return = sector minus benchmark (percentage points). Missing data excluded from ranks; not fund flows or total returns.");
}

function screenerModel(s){
 const tape=marketTapeModel(s),session=tape.session;
 const core=new Map((s.rows??[]).map(r=>[r.symbol,r]));
 const shared=new Map((s.sharedMarket?.rows??[]).map(r=>[r.symbol,r]));
 const dailyRows=s.universeDaily?.session===session&&Array.isArray(s.universeDaily.rows)?s.universeDaily.rows:[];
 const counts=new Map();for(const r of dailyRows)counts.set(r.symbol,(counts.get(r.symbol)??0)+1);
 const daily=new Map(dailyRows.filter(r=>counts.get(r.symbol)===1&&r.session===session&&["NATIVE_HISTORY","PROVISIONAL_CLOSE_BRIDGE"].includes(r.basis)&&Number.isFinite(r.technicalClose)&&r.technicalClose>0).map(r=>[r.symbol,r]));
 const qualified=(r)=>r?.session===session&&r.status==="INDICATIVE"&&Number.isFinite(r.price)&&r.price>0&&r.scan?.asOf===session&&r.scan?.recentSessionQuality?.status==="VERIFIED"&&r.scan.recentSessionQuality.expectedSession===session;
 return tape.rows.map(r=>{
  const c=core.get(r.symbol),h=shared.get(r.symbol),native=qualified(c);
  const m=native?c.momentum?.find(x=>x.frame==="D"&&x.status==="INDICATIVE"&&x.asOf===session&&Number.isFinite(x.d)&&x.d>=0&&x.d<=100):null;
  const nativeBand=native?c.scan.observations?.find(x=>x.frame==="D"&&x.period===50&&x.asOf===session&&x.warmup==="READY"&&Number.isFinite(x.ema)&&x.ema>0):null;
  const t=h?.technical,sharedOK=h?.session===session&&t?.asOf===session&&!h.disagree&&Number.isFinite(h.technicalClose)&&h.technicalClose>0;
  const sharedD=sharedOK&&Number.isFinite(t.stochRsiD)&&t.stochRsiD>=0&&t.stochRsiD<=100?t.stochRsiD:null;
  const u=daily.get(r.symbol),ud=u&&Number.isFinite(u.stochRsiD)&&u.stochRsiD>=0&&u.stochRsiD<=100?u.stochRsiD:null;
  const dm=u?.dailyStochRsi,detail=ud!==null&&dm?.frame==="D"&&dm.status==="INDICATIVE"&&dm.asOf===session&&dm.d===ud?dm:null;
  const ub=u?.bands?.find(b=>b.period===50&&b.warmup==="READY"&&Number.isFinite(b.ema)&&b.ema>0);
  const d=m?.d??ud??sharedD,sb=sharedOK?t.emaBands?.[50]:null,sharedBand=sb&&sb.warmup==="READY"&&Number.isFinite(sb.basis)&&sb.basis>0?sb:null;
  const basis=nativeBand?{close:c.price,ema:nativeBand.ema,band:nativeBand.band,kind:"Native"}:ub?{close:u.technicalClose,ema:ub.ema,band:ub.band,kind:u.basis==="NATIVE_HISTORY"?"Native":"Provisional"}:sharedBand?{close:h.technicalClose,ema:sharedBand.basis,kind:t.contractVersion==="pareto-native-technicals/1"?"Native":t.contractVersion==="pareto-close-bridge/1"?"Provisional":"Separate source"}:null;
  const native20=native?c.scan.observations?.find(x=>x.frame==="D"&&x.period===20&&x.asOf===session&&x.warmup==="READY"&&Number.isFinite(x.ema)&&x.ema>0):null;
  const u20=u?.bands?.find(b=>b.period===20&&b.warmup==="READY"&&Number.isFinite(b.ema)&&b.ema>0);
  const s20=sharedOK?t.emaBands?.[20]:null;
  const basis20=native20?{close:c.price,ema:native20.ema,kind:"Native"}:u20?{close:u.technicalClose,ema:u20.ema,kind:u.basis==="NATIVE_HISTORY"?"Native":"Provisional"}:s20&&s20.warmup==="READY"&&Number.isFinite(s20.basis)&&s20.basis>0?{close:h.technicalClose,ema:s20.basis,kind:t.contractVersion==="pareto-native-technicals/1"?"Native":t.contractVersion==="pareto-close-bridge/1"?"Provisional":"Separate source"}:null;
  const side20=basis20?(basis20.close>basis20.ema?"above":basis20.close<basis20.ema?"below":"at"):null;
  const side=basis?(basis.close>basis.ema?"above":basis.close<basis.ema?"below":"at"):null;
  const kind=m?"Native":ud!==null?(u.basis==="NATIVE_HISTORY"?"Native":"Provisional"):sharedD!==null?(t.contractVersion==="pareto-native-technicals/1"?"Native":t.contractVersion==="pareto-close-bridge/1"?"Provisional":"Separate source"):basis?.kind??"Unavailable";
  const bandLabel=basis?.band??side;
  return {...r,d,kind,bandKind:basis?.kind??"Unavailable",momentum:m??detail??(d!==null?{status:"INDICATIVE",d,asOf:session,zone:d>=80?"OVERBOUGHT":d<=20?"OVERSOLD":"MID",cross:"UNKNOWN"}:null),side20,ema20Gap:basis20?(basis20.close/basis20.ema-1)*100:null,ema20Kind:basis20?.kind??"Unavailable",side,bandLabel,emaGap:basis?(basis.close/basis.ema-1)*100:null,reclaim:!!nativeBand?.closeHolds?.some(x=>x.direction==="up"&&(x.boundary==="ema"||x.boundary==="lower"))};
 });
}
const screenColumns=[["symbol","Instrument"],["group","Group"],["price","Close (USD)"],["1","1D"],["3","3D"],["5","5D"],["stoch","Daily Stoch RSI %D"],["ema20","20D EMA gap"],["ema","50D EMA gap"],["band","50D band"],["session","Close session"]];
function sortScreenerRows(rows,key,dir){
 const val=r=>key==="price"?r.close:key==="stoch"?r.d:key==="ema20"?r.ema20Gap:key==="ema"?r.emaGap:key==="band"?r.bandLabel:["1","3","5"].includes(key)?r.returns[+key]:r[key];
 return [...rows].sort((a,b)=>{const x=val(a),y=val(b),ok=v=>Number.isFinite(v)||typeof v==="string"&&v.length>0;if(!ok(x)||!ok(y))return ok(x)?-1:ok(y)?1:a.symbol.localeCompare(b.symbol);const diff=typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y));return (dir==="asc"?diff:-diff)||a.symbol.localeCompare(b.symbol);});
}
function screenerPage(){
 const filters=["All","Oversold","Overbought","EMA reclaim","Above 20D","Below 20D","Above 50D","Below 50D","Unavailable"];
 const universe=screenerModel(snapshot),selected=universe.filter(r=>(group==="All"||r.group===group)&&(!search||(r.symbol+" "+r.label).toLowerCase().includes(search.toLowerCase()))).filter(r=>{
  switch(screenFilter){
   case "Oversold":return Number.isFinite(r.d)&&r.d<=20;
   case "Overbought":return Number.isFinite(r.d)&&r.d>=80;
   case "EMA reclaim":return r.reclaim;
   case "Above 20D":return r.side20==="above";
   case "Below 20D":return r.side20==="below";
   case "Above 50D":return r.side==="above";
   case "Below 50D":return r.side==="below";
   case "Unavailable":return !Number.isFinite(r.d);
   default:return true;
  }
 });
 const rows=sortScreenerRows(selected,screenSort,screenDirection),dCount=universe.filter(r=>Number.isFinite(r.d)).length;
 const headers='<thead><tr>'+screenColumns.map(([key,label])=>'<th aria-sort="'+(screenSort===key?(screenDirection==="asc"?"ascending":"descending"):"none")+'">'+btn(label+(screenSort===key?(screenDirection==="asc"?" ↑":" ↓"):" ↕"),"screensort",key,screenSort===key)+'</th>').join("")+'</tr></thead>';
 const out=rows.map(r=>[btn(r.symbol,"instrument",r.symbol),esc(r.group),fmt(r.close),...[1,3,5].map(n=>'<span class="'+tone(r.returns[n])+'">'+pct(r.returns[n])+'</span>'),r.momentum?momentumCell(r.momentum)+'<div class="small">'+esc(r.kind)+'</div>':"— · unavailable",r.side20?'<span class="'+tone(r.ema20Gap)+'">'+pct(r.ema20Gap)+'</span><div class="small">'+esc(r.side20+" · "+r.ema20Kind)+'</div>':"— · unavailable",'<span class="'+tone(r.emaGap)+'">'+pct(r.emaGap)+'</span>',esc(r.bandLabel?.replaceAll("_"," ")??"—")+(r.bandKind!=="Unavailable"?'<div class="small">'+esc(r.bandKind)+'</div>':""),esc(r.session??"—")]);
 const grid=out.length?'<div class="tablewrap"><table>'+headers+'<tbody>'+out.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':empty(universe.length?"No matching instruments.":"No authorized current grouped market tape. Connect exchange data or refresh.");
 return card("Screener · "+rows.length+" / "+universe.length+" instruments",'<div class="inside"><p class="small">'+dCount+' / '+universe.length+' current daily Stoch RSI readings · '+esc(snapshot.expectedSession??"Session unavailable")+' · click column headings to toggle sort</p>'+filterBar()+'<div class="toolbar">'+filters.map(x=>btn(x,"screenfilter",x,x===screenFilter)).join("")+'</div><div class="toolbar">'+btn("Most oversold","screenpreset","low")+btn("Most overbought","screenpreset","high")+'</div></div>'+grid,"Daily Stoch RSI %D: 0–20 oversold, 80–100 overbought. Missing values always sort last; provisional/separate-source values are labelled. Price returns use matched completed closes; no invented technical history.")+attentionPanel("SCREENER","Research attention · opportunities")+brokerOpportunityPanel()+card("Discovery tools",'<div class="inside"><p>Screen the cached Pareto universe, or open a broader external screener. External tools open separately; no third-party scripts or portfolio data are loaded.</p><p><a href="https://www.tradingview.com/screener/" target="_blank" rel="noopener noreferrer">TradingView stock screener</a> · <a href="https://www.tradingview.com/etf-screener/" target="_blank" rel="noopener noreferrer">ETF screener</a> · <a href="https://www.isaham.my/" target="_blank" rel="noopener noreferrer">iSaham Malaysia</a></p></div>');
}

function brokerSymbol(id){return ({SPX:"US500",NDX:"USTEC",XAUUSD:"XAUUSD",USDJPY:"USDJPY",EURUSD:"EURUSD"})[id]??null;}
function brokerEntry(id){return snapshot.biquoteTechnical?.entries?.find(x=>x.symbol===brokerSymbol(id)||x.symbol===id);}
function brokerValue(x,symbol){return Number.isFinite(x)?esc(x.toLocaleString("en-US",{maximumFractionDigits:symbol==="EURUSD"?6:symbol==="USDJPY"?3:2})):"—";}
function brokerReadState(e){return e.status==="RETAINED"?"RETAINED":e.result?.status??"UNAVAILABLE";}

// On-demand read state is separate from refresh/snapshot. Nothing is fetched
// during rendering or navigation; no licensed cash-equity row is overwritten.
const brokerExtras=new Map(),brokerExtraPending=new Set();
const extraSymbols=["NVDA","MSFT","ORCL","SPYUSDT","QQQUSDT","SMHUSDT"];
function brokerExtraCell(symbol,interval){
 const k=symbol+"|"+interval,r=brokerExtras.get(k),p=brokerExtraPending.has(k);
 return p?'<span class="small">Reading…</span>':r?'<span class="small">'+esc(r.status)+(r.failure?' · '+esc(r.failure.replaceAll("_"," ")):"")+'</span> '+btn("Recheck","brokerextra",k):btn("Load D/W","brokerextra",k);
}
async function loadBrokerExtra(key){
 const [symbol,interval]=key.split("|");
 if(!window.paretoReadBrokerExtra||brokerExtraPending.has(key)||!["EURUSD","USDJPY","XAUUSD","US500","USTEC",...extraSymbols].includes(symbol)||!(interval==="1d"&&extraSymbols.includes(symbol)))return;
 brokerExtraPending.add(key);render();
 try{brokerExtras.set(key,await window.paretoReadBrokerExtra(symbol,interval));}catch{brokerExtras.set(key,{status:"UNAVAILABLE",result:null});}
 finally{brokerExtraPending.delete(key);render();}
}
function extraBandCell(b,symbol){
 if(!b)return "—";
 const basis=esc(b.status)+" · "+esc(b.sampleCount)+"/"+esc(b.required)+" bars";
 return '<div class="small">'+basis+'</div>'+(b.status==="INSUFFICIENT"?"":'<b>'+esc(b.position)+'</b><div class="small">'+brokerValue(b.lower,symbol)+' / '+brokerValue(b.ema,symbol)+' / '+brokerValue(b.upper,symbol)+'</div>');
}
function brokerExtraPanel(){
 if(!snapshot.publicResearch||!window.paretoReadBrokerExtra)return "";
 const symbols=extraSymbols.filter(s=>!search||s.toLowerCase().includes(search.toLowerCase()));
 const derivatives=symbols.filter(s=>extraSymbols.includes(s)).map(s=>{
  const q=brokerExtras.get(s+"|1d"),r=q?.result;
  return [esc(r?.label??(s.endsWith("USDT")?s+" linked derivative":s+" stock CFD")),brokerExtraCell(s,"1d"),esc(r?.asOf??"—"),brokerValue(r?.close,s),...["D","W"].map(f=>extraBandCell(r?.frames?.find(x=>x.frame===f)?.bands?.find(x=>x.period===period),s)),momentumCell(r?.frames?.find(x=>x.frame==="D")?.momentum)];
 });
 return card("Daily/weekly stock-linked technicals · on demand",'<div class="inside"><p class="small">Load only the instrument you need. Results are cached for 30 minutes and never block the initial desk. Short warmup and indicative broker data are not confirmed exchange conditions.</p></div>'+(derivatives.length?'<div class="inside"><details><summary>Stock CFD / USDT-linked D/W alternatives</summary>'+table(["Instrument","Read","UTC candle open","Close","D","W","D Stoch RSI"],derivatives)+'</details></div>':"")+'<p class="small"><a href="https://api.biquote.io/" target="_blank" rel="noopener noreferrer">Market data by Biquote</a> · Rolling history: 500 daily bars maximum, no corporate-action adjustment or official market-session guarantee. Derivatives are not substitutes for SPY, QQQ, SMH or individual exchange closes.</p>');
}
function datedMacroRelationships(){
 const m=id=>snapshot.macro?.metrics?.find(x=>x.id===id),ids=["US02Y","US10Y","US30Y","US_30_2","US10Y_REAL","US10Y_BREAKEVEN","US_JP_2Y","US_DE_2Y"];
 const rows=ids.map(id=>{const x=m(id);return [esc(x?.label??id),Number.isFinite(x?.value)?fmt(x.value)+"%":"—",Number.isFinite(x?.["change"+windowN])?fmt(x["change"+windowN])+" bp":"—",esc(x?.date??"Unavailable"),esc(x?.status?.replaceAll("_"," ")??"UNAVAILABLE")];});
 return card("Rates & monetary relationships",table(["Series","Dated level","Change · "+windowN+"D","Observation","State"],rows),"Existing official published observations; lagged values remain dated context, not fresh signals. US 30Y − 2Y here uses the opposite sign to the front-end minus long-end radar check. No manufactured mixed-unit gap.");
}
// Public broker observations are displayed in their own cards, never as cash equity or ETF data.
function brokerVisualCards(entries,mode){
 const eligible=entries.filter(e=>e.status==="READABLE"&&e.result?.status==="INDICATIVE"&&Number.isFinite(e.result.close)&&Number.isFinite(Date.parse(e.result.asOf)));
 if(!eligible.length)return "";
 const scale=signedVisualScale(eligible.flatMap(e=>[1,3,5].map(n=>e.result.returns?.[n])));
 return '<div class="inside"><div class="condition-visual-grid">'+eligible.map(e=>{
  const r=e.result,f=r.frames?.find(x=>x.frame===(mode==="ema"?emaFrame:"D")),b=f?.bands?.find(x=>x.period===period),ready=["READY","SHORT_WARMUP"].includes(b?.status)&&[b.lower,b.ema,b.upper].every(Number.isFinite)&&b.lower<=b.ema&&b.ema<=b.upper;
  const ladder='<div class="vertical-context"><div class="small">'+esc(f?.frame??"D")+' '+period+' EMA · completed broker candle · '+esc(b?.status==="READY"?"strict history":b?.status==="SHORT_WARMUP"?"limited history · indicative only":"unavailable")+'</div><div class="vertical-pair"><div class="vertical-price">'+(ready?verticalLevels(visualBandLevels(b,r.close),v=>brokerValue(v,e.symbol)):'<div class="vertical-empty">EMA band unavailable</div>')+'</div>'+verticalMomentum(f?.momentum,mode==="ema"?emaFrame:"D")+'</div></div>';
  return '<article class="condition-visual-card"><div class="condition-visual-head"><b>'+esc(e.label)+'</b><span class="small">Broker indicative</span></div><div class="condition-number">'+brokerValue(r.close,e.symbol)+'</div><div class="small">UTC candle open · '+esc(r.asOf)+'</div>'+(typeof closePath==="function"?closePath(r.closeHistory,r.close,r.asOf,r.returns?.[3],v=>brokerValue(v,e.symbol)):"")+(mode==="ema"?ladder:signedVerticalBars([1,3,5].map(n=>({label:n+" bar",value:r.returns?.[n]})),"%",scale))+'</article>';
 }).join("")+'</div></div>';
}
function brokerRelationshipCards(relationships){
 const matched=relationships.flatMap(x=>{const w=x.windows?.find(v=>v.n===windowN);return w&&[w.left,w.right,w.gap].every(Number.isFinite)?[{x,w}]:[]});
 if(!matched.length)return "";
 const scale=signedVisualScale(matched.flatMap(({w})=>[w.left,w.right]));
 return '<div class="inside"><div class="condition-visual-grid">'+matched.map(({x,w})=>'<article class="condition-visual-card divergence-visual-card"><div class="condition-visual-head"><b>'+esc(x.label)+'</b><span class="small">Broker candles</span></div><div class="condition-number">'+(w.gap>0?"+":"")+fmt(w.gap)+' pp</div>'+signedVerticalBars([{label:"A",value:w.left},{label:"B",value:w.right}],"%",scale)+'<div class="small">A: '+esc(x.a)+' · B: '+esc(x.b)+'</div><div class="small">UTC candle open · '+esc(w.asOf)+' · '+windowN+' bars</div></article>').join("")+'</div></div>';
}

function brokerEvidencePanel(mode="market"){
 const feed=snapshot.biquoteTechnical;if(!snapshot.publicResearch&&!feed)return "";
 const entries=(feed?.entries??[]).filter(e=>(!search||(e.label+" "+e.symbol).toLowerCase().includes(search.toLowerCase()))&&(mode!=="ema"||momentumFilter==="All"||e.status==="READABLE"&&e.result?.status==="INDICATIVE"&&e.result.frames.some(f=>f.frame==="D"&&f.momentum.status==="INDICATIVE"&&(momentumFilter==="Crossovers"?["BULLISH","BEARISH"].includes(f.momentum.cross):f.momentum.zone===momentumFilter))));
 const source='<p class="small"><a href="https://api.biquote.io/" target="_blank" rel="noopener noreferrer">Market data by Biquote</a> · Direct browser calculations from indicative mid-price candles. Not cash indices, exchange ETF closes or execution-ready signals. Daily candles use supplied UTC periods; broker-session continuity unverified. 500 daily bars maximum; five-times-period warmup. No automatic bias.</p>';
 const rows=entries.map(e=>{const r=e.result;const first=[esc(e.label),esc(brokerReadState(e))+(e.failure?'<div class="small">'+esc(e.failure.replaceAll("_"," "))+'</div>':""),esc(r?.asOf??"—"),brokerValue(r?.close,e.symbol)];
  if(mode!=="ema")return [...first,...[1,3,5].map(n=>'<span class="'+tone(r?.returns?.[n])+'">'+pct(r?.returns?.[n])+'</span>'),r?.closedBars??"—"];
  const cell=f=>{const a=r?.frames.find(x=>x.frame===f),b=a?.bands.find(x=>x.period===period);if(!b||b.status==="INSUFFICIENT")return '<span class="small">Insufficient · '+(a?.bars??0)+' bars</span>';return '<b>'+esc(b.position)+'</b><div class="small">'+esc(b.status)+" · "+b.sampleCount+"/"+b.required+' bars</div><div class="small">'+brokerValue(b.lower,e.symbol)+' / '+brokerValue(b.ema,e.symbol)+' / '+brokerValue(b.upper,e.symbol)+'</div><div class="small">'+esc(a.anchorAt??"—")+'</div>';};
  return [...first,...["D"].map(cell),...["D"].map(f=>momentumCell(r?.frames.find(x=>x.frame===f)?.momentum))];
 });
 const heads=mode==="ema"?["Instrument","Read state","Last closed candle (UTC open)","Last close",...["D"].map(f=>f+" "+period+" EMA · lower / EMA / upper"),"D Stoch RSI"]:["Instrument","Read state","Last closed candle (UTC open)","Last close","1 bar","3 bars","5 bars","Closed bars"];
 return card(mode==="ema"?"FX & CFD · completed candle EMA / SD":"FX & CFD · completed candle returns",'<div class="inside"><p class="small">'+(feed?.readable??0)+' / '+(feed?.expected??5)+' currently readable histories · '+esc(feed?.asOf??"No read receipt")+'</p></div>'+((mode==="ema"&&emaLayout==="Cards"||mode==="market")?brokerVisualCards(entries,mode):"")+(rows.length?'<details class="inside"'+(mode==="ema"&&emaLayout==="Table"?" open":"")+'><summary>Full broker observation table</summary>'+table(heads,rows)+'</details>':empty("Broker history not available in this reader."))+source,mode==="ema"?"20D/50D: 1 SD. Short warmup values are indicative only.":"Returns are between completed supplied candles, not an exchange-certified session series.");
}
function brokerCompassContext(b){
 const e=brokerEntry(b.id),r=e?.result;if(!r)return "";
 const d=r.frames.find(f=>f.frame==="D"),parts=[20,50].map(n=>{const a=d?.bands.find(x=>x.period===n);return a&&a.status==="READY"?n+" EMA "+a.position.toLowerCase():null;}).filter(Boolean);
 return '<div class="small">Broker candle evidence · '+esc(brokerReadState(e))+' · '+esc(r.asOf.slice(0,10))+' · 3-bar '+pct(r.returns?.[3])+(parts.length?' · '+esc(parts.join(" · ")):"")+'</div>';
}
function sharedMarketPanel(){
 const m=snapshot.sharedMarket;if(!m||!snapshot.privateMarket||!["All","Equities","Themes","Bonds"].includes(group))return "";
 const groups={"Water infrastructure":["MWA","XYL","PNR","AWK","WTS"],"Cash-generating technology":["AMZN","GOOGL","MSFT","META","AAPL","IBM"],"Healthcare":["CI","IBB","XBI","CVS"],"Real estate and income":["MAA","O","INVH","PLD"],"Cybersecurity":["PANW","CRWD","FTNT","BUG","NET"],"Power and nuclear":["CEG","BWXT","VST","NUKZ","SMR","CCJ","GEV"],"Semiconductors and AI funding":["NVDA","MU","AVGO","AMD","ORCL","CRWV","NBIS"],"Growth and bonds":["GRAB","VGIT","TLT","SGOV","TTWO","TSLA","XOM"]},rows=Array.isArray(m.rows)?m.rows:[],show=r=>!search||r.symbol.toLowerCase().includes(search.toLowerCase()),make=r=>{const t=r.technical,b=t?.emaBands?.[period],valid=b&&[b.lower,b.basis,b.upper,r.technicalClose].every(Number.isFinite);return '<article class="condition-visual-card"><div class="condition-visual-head"><b>'+esc(r.symbol)+'</b><span class="small">'+esc(r.route.replaceAll("_"," "))+'</span></div><div class="condition-number">'+fmt(r.price)+'</div><div class="small">'+esc(r.session??"No completed close")+' · USD</div>'+closePath(r.closeHistory,r.price,r.session,r.returns?.[3])+(valid?'<div class="small">'+esc(r.technicalSource??"Daily technical")+' · '+period+' EMA · '+(b.warmup==="READY"||!b.warmup&&t.lookbackSessions>=5*period?"warmup met":"short warmup")+'</div>'+(t.contractVersion==="pareto-close-bridge/1"?'<div class="small">Provisional · baseline '+esc(t.baselineSession)+' · '+esc(t.appendedSessions)+' new closes · adjustment parity unverified</div>':"")+'<div class="vertical-pair"><div class="vertical-price">'+verticalLevels(visualBandLevels({lower:b.lower,ema:b.basis,upper:b.upper},r.technicalClose))+'</div>'+verticalMomentum(Number.isFinite(t.stochRsiD)?{status:"INDICATIVE",d:t.stochRsiD,asOf:t.asOf}:null,"D")+'</div>':'<div class="small">Shared technical range unavailable</div>')+(r.disagree?'<div class="small">Source prices differ · review before use</div>':"")+'<div class="small">'+esc(r.sourceName??"No source")+'</div></article>';};
 return card("Shared market coverage",'<div class="inside"><p><b>'+m.coverage.current+' / '+m.coverage.total+'</b> current closes · '+m.coverage.paths+' four-close paths · '+m.coverage.technical+' technical contexts · '+(m.coverage.nativeTechnical??0)+' native · '+(m.coverage.projectedTechnical??0)+' provisional · '+esc(m.session??"Session unavailable")+'</p><p class="small">Pareto native history and grouped closes supply this view. Technical warmup and provider parity remain explicit. No holdings or account data.</p>'+Object.entries(groups).map(([g,tickers],i)=>{const a=tickers.map(t=>rows.find(r=>r.symbol===t)).filter(r=>r&&show(r));return a.length?'<details'+(i<2||search?' open':'')+'><summary><b>'+esc(g)+'</b> · '+a.filter(r=>Number.isFinite(r.price)).length+'/'+a.length+'</summary><div class="condition-visual-grid">'+a.map(make).join("")+'</div></details>':"";}).join("")+'</div>');
}
// Market performance comes from one qualified completed-session series.
let marketWindow=3,marketOrder="Leaders",marketView="Performance";
const marketGroups={
 "Indices":["SPY","QQQ","RSP","IWM","DIA"],
 "Sectors":["XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY"],
 "Macro proxies":["GLD","GLDM","UUP","GDX"],
 "Bonds":["SHY","IEF","TLT","TIP","HYG","LQD","EDV","VGIT","SGOV","ZROZ"],
 "Themes":["SMH","SOXX","NUKZ","IGV","IBB","XBI","BUG","ARKK","VGT"]
};
function marketTapeModel(s){
 const b=s.bulkMarket,session=s.expectedSession,raw=Array.isArray(b?.rows)?b.rows:[];
 // Public reader cannot substitute owner-protected data, and older snapshots
 // cannot be presented as the latest completed session.
 const authorized=!s.publicResearch||!!s.privateMarket;
 const ready=authorized&&!!session&&b?.session===session&&b.sourceUrl==="https://massive.com/docs/rest/stocks/aggregates/daily-market-summary";
 const seen=new Map();for(const r of raw)if(typeof r?.symbol==="string"&&/^[A-Z][A-Z0-9.-]{0,14}$/.test(r.symbol))seen.set(r.symbol,(seen.get(r.symbol)||0)+1);
 const core=new Map((s.rows??[]).map(r=>[r.symbol,r]));
 const rows=ready?raw.filter(r=>seen.get(r.symbol)===1).map(r=>{
  const fromHistory=b.source==="Massive grouped daily · unadjusted price"&&r.source==="Massive daily bars · unadjusted price"&&r.historySource===r.source&&
   ["SPY","IWM","MDY","IJR","IWO","IWN","IWC","KRE"].includes(r.symbol)&&b.sizeRotation?.session===session;
  const native=core.get(r.symbol),valid=r.status==="COMPLETED_CLOSE"&&r.session===session&&(r.source===b.source||fromHistory)&&Number.isFinite(r.close)&&r.close>0;
  return {symbol:r.symbol,label:native?.label??r.symbol,group:Object.entries(marketGroups).find(([,syms])=>syms.includes(r.symbol))?.[0]??"Equities",close:valid?r.close:null,session,returns:Object.fromEntries([1,3,5].map(n=>[n,valid&&Number.isFinite(r.returns?.[n])?r.returns[n]:null])),native:!!native};
 }):[];
 return {session,source:ready?b.source:null,rows,total:rows.length,current:rows.filter(r=>r.close!==null).length};
}
// Index constituent breadth: exact source series only, not tracked instruments.
const breadthIndexPairs=[["S&P 500","S5FI","S5TH"],["Nasdaq 100","NDFI","NDTH"],["Dow Jones Industrials","DIFI","DITH"],["Russell 2000","R2FI","R2TH"]];
// One daily source-dated coverage receipt across the existing evidence pages.
function dailyCloseDesk(s){
 const m=marketTapeModel(s),session=m.session;
 if(!m.rows.length)return null;
 const sectors=["XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY"];
 const bench=["SPY","RSP","QQQ","IWM","SMH"],by=new Map(m.rows.map(r=>[r.symbol,r]));
 const u=s.universeDaily?.session===session?s.universeDaily:null;
 const tech=Array.isArray(u?.rows)?u.rows.filter(r=>r.session===session&&["NATIVE_HISTORY","PROVISIONAL_CLOSE_BRIDGE"].includes(r.basis)):[];
 const events=[...(s.technicalChanges?.items??[]),...(u?.changes??[])].filter(e=>e.asOf===session&&typeof e.id==="string"&&e.frame!=="4H");
 const nativeIds=new Set(events.filter(e=>e.basis!=="PROVISIONAL_CLOSE_BRIDGE").map(e=>e.id));
 const projectedIds=new Set(events.filter(e=>e.basis==="PROVISIONAL_CLOSE_BRIDGE"&&!nativeIds.has(e.id.replace(/^PROVISIONAL\\|/,""))).map(e=>e.id));
 const checks=s.radar?.checks??[];
 const rel=[1,3,5].map(n=>checks.filter(c=>c.windows?.some(w=>w.window===n+"D"&&w.asOf===session&&[w.left,w.right,w.gap].every(Number.isFinite))).length);
 const sr=sectors.flatMap(k=>{const q=by.get(k);return Number.isFinite(q?.returns[1])?[q]:[];});
 const rank=[...sr].sort((x,y)=>y.returns[1]-x.returns[1]);
 const momentum=tech.filter(r=>Number.isFinite(r.stochRsiD)&&r.stochRsiD>=0&&r.stochRsiD<=100);
 const dailyMomentum={native:momentum.filter(r=>r.basis==="NATIVE_HISTORY").length,provisional:momentum.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE").length,overbought:momentum.filter(r=>r.stochRsiD>=80).length,oversold:momentum.filter(r=>r.stochRsiD<=20).length,neutral:momentum.filter(r=>r.stochRsiD>20&&r.stochRsiD<80).length};
 return {session,current:m.current,total:m.total,dailyMomentum,sectorCells:sectors.reduce((n,k)=>n+[1,3,5].filter(w=>Number.isFinite(by.get(k)?.returns[w])).length,0),benchmarks:bench.filter(k=>Number.isFinite(by.get(k)?.close)).length,advancing:sr.filter(q=>q.returns[1]>0).length,sectorCount:sr.length,leader:rank[0],laggard:rank.at(-1),native:tech.filter(r=>r.basis==="NATIVE_HISTORY").length,provisional:tech.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE").length,nativeChanges:nativeIds.size,projectedChanges:projectedIds.size,relationships:rel};
}
function dailyClosePanel(s){
 const d=dailyCloseDesk(s);if(!d)return "";
 const tape=d.current===d.total&&d.sectorCells===33&&d.benchmarks===5?"Completed price tape":"Partial price tape";
 const facts=[["Prices",d.current+"/"+d.total],["XL cells",d.sectorCells+"/33"],["Benchmarks",d.benchmarks+"/5"],["Technical histories",d.native+" native · "+d.provisional+" provisional"],["Daily Stoch RSI",d.dailyMomentum.native+" native · "+d.dailyMomentum.provisional+" provisional · "+Math.max(0,d.total-d.dailyMomentum.native-d.dailyMomentum.provisional)+" unavailable"],["Stoch RSI zones",d.dailyMomentum.overbought+" overbought · "+d.dailyMomentum.neutral+" neutral · "+d.dailyMomentum.oversold+" oversold"],["Dated technical changes",d.nativeChanges+" native · "+d.projectedChanges+" provisional"],["Matched relationships (1/3/5D)",d.relationships.join(" / ")]];
 const assessment=d.sectorCount===11?d.advancing+"/11 sectors advanced; "+d.leader.symbol+" led ("+pct(d.leader.returns[1])+"), "+d.laggard.symbol+" lagged ("+pct(d.laggard.returns[1])+").":"Sector leadership coverage is partial; no whole-sector conclusion.";
 return card("Daily close review · "+d.session,'<div class="inside"><p><b>'+esc(tape)+'</b> · '+esc(s.privateMarket?"Revision "+s.privateMarket.revision:"Source-dated snapshot")+'</p><p>'+esc(assessment)+'</p>'+table(["Measure","Coverage"],facts.map(([k,v])=>[esc(k),esc(v)]))+'</div>',"Recomputed from each existing collector publication. Provisional indicators and short-window comparisons are not qualified trade signals; missing evidence is not no change.");
}
function marketBreadthModel(s){
 const validUrl=u=>typeof u==="string"&&/^https:\/\//.test(u);
 const checks=s.radar?.checks??[];
 return breadthIndexPairs.map(([label,...symbols])=>({label,series:symbols.map((symbol,j)=>{
  const matches=checks.filter(c=>c.id==="breadth-"+symbol),c=matches.length===1?matches[0]:null;
  const sources=(c?.sources??[]).filter(x=>validUrl(x.url)),date=c?.asOf,ok=!!s.expectedSession&&typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<=s.expectedSession&&sources.length>0;
  const read=(label,unit)=>{const a=(c?.metrics??[]).filter(m=>m.label===label&&m.unit===unit&&Number.isFinite(m.value));return ok&&a.length===1?a[0].value:null;};
  const value=read("Level","%"),level=value!==null&&value>=0&&value<=100?value:null;
  return {symbol,period:j===0?50:200,level,date:level!==null?date:null,current:level!==null&&date===s.expectedSession,change:level!==null?read("1 session","pp"):null,change3:level!==null?read("3 sessions","pp"):null,change5:level!==null?read("Latest 5","pp"):null,prior5:level!==null?read("Prior 5","pp"):null,sources:level!==null?sources:[]};
 })}));
}
// Percentage-point velocity, not price ROC. Compare adjacent equal-length windows.
function breadthVelocity(x){
 const five=x.change5,prior=x.prior5,one=x.change;
 if(x.level===null)return {acceleration:null,text:"No verified reading"};
 if(!Number.isFinite(five))return {acceleration:null,text:"Insufficient five-session history"};
 const direction=five>0?"Participation improving":five<0?"Participation deteriorating":"Participation unchanged";
 const acc=Number.isFinite(prior)?Math.round((five-prior)*100)/100:null;
 let detail=acc===null?"Prior five-session window unavailable":five>0&&prior<0?"Reversed from contraction to expansion":five<0&&prior>0?"Reversed from expansion to contraction":five>0?(acc>0?"Expansion accelerating":acc<0?"Expansion slowing":"Expansion steady"):five<0?(acc<0?"Contraction accelerating":acc>0?"Contraction slowing":"Contraction steady"):prior!==0?"Five-session change has stalled":"Both windows flat";
 if(Number.isFinite(one)&&one*five<0)detail+=" · latest session opposes five-session trend";
 return {acceleration:acc,text:direction+" · "+detail};
}
function breadthRegime(r){
 const [a,b]=r.series;if(!a.current||!b.current||a.date!==b.date)return "Matched current 50D/200D readings required";
 const gap=a.level-b.level,level=a.level>=50&&b.level>=50?"Majority above both averages":a.level<50&&b.level<50?"Minority above both averages":a.level>=50?"Shorter-term participation stronger than long-term participation":"Shorter-term participation weaker than long-term participation";
 const x=a.change5,y=b.change5,flow=Number.isFinite(x)&&Number.isFinite(y)?x>0&&y>0?"Both breadth horizons improving":x<0&&y<0?"Both breadth horizons deteriorating":x>0&&y<0?"Near-term repair while long-term breadth weakens":x<0&&y>0?"Near-term deterioration despite long-term improvement":"Mixed or flat five-session changes":"Five-session confirmation unavailable";
 return level+" · "+flow+" · 50D minus 200D: "+(gap>0?"+":"")+gap.toFixed(2)+" pp";
}
function marketBreadthPanel(s){
 // An anonymous research snapshot intentionally excludes owner-only market
 // evidence. Distinguish access state from source coverage before rendering.
 if(s.publicResearch&&!s.privateMarket){
  const state=s.marketAccess??"SIGNED_OUT";
  const message=state==="CONNECTING"?"Connecting to the authorized breadth snapshot…":state==="READ_FAILED"?"The protected snapshot could not be read. Retry within Pareto.":state==="SESSION_MISMATCH"?"The protected snapshot has a different completed session. Retry within Pareto.":state==="AUTH_FAILED"?"Sign-in was unsuccessful. Reconnect authorized exchange data.":"Sign in to view the automatically collected index breadth, including 1D, 3D and 5D changes.";
  const action=["SIGNED_OUT","AUTH_FAILED"].includes(state)?btn("Connect exchange data","exchangeaccess","yes"):["READ_FAILED","SESSION_MISMATCH"].includes(state)?btn("Retry snapshot","exchangeretry","yes"):"";
  return card("Index breadth watch",'<div class="inside"><p><b>Protected breadth snapshot</b></p><p>'+esc(message)+'</p>'+action+'<p class="small">S&P 500 · Nasdaq 100 · Dow Jones · Russell 2000-style · 50D / 200D SMA</p></div>',"Access is separate from ingestion coverage. Sign in once to remember this browser for 30 days of inactivity; use Refresh to retry a snapshot.");
 }
 const rows=marketBreadthModel(s),cell=x=>{
  const value=x.level,known=value!==null,cls=known?(value>=80?"up":value<=20?"down":""):"muted";
  const computed=x.sources.some(q=>q.label?.includes("calculated SMA breadth"));const link='<a href="https://www.tradingview.com/symbols/INDEX-'+esc(x.symbol)+'/" target="_blank" rel="noopener noreferrer">'+esc(x.symbol)+'</a>'+(computed?' <span class="small">· computed equivalent</span>':"");
  const chart=known?'<svg width="100%" height="12" viewBox="0 0 100 12" preserveAspectRatio="none" role="img" aria-label="'+esc(value.toFixed(2)+"% of constituents above "+x.period+"D SMA")+'"><rect width="100" height="12" fill="#e9eae4"/><rect width="'+value+'" height="12" fill="'+(value>=50?"#39835d":"#b85850")+'"/><line x1="50" x2="50" y1="0" y2="12" stroke="#53645b" stroke-width=".7"/></svg>':"";
  const delta=v=>Number.isFinite(v)?'<span class="'+tone(v)+'">'+(v>0?"+":"")+v.toFixed(2)+" pp"+'</span>':"—";const velocity=breadthVelocity(x);
  return '<div><b class="'+cls+'">'+(known?value.toFixed(2)+"%":"—")+'</b> · '+link+'</div>'+chart+'<div class="small">'+(known?esc(x.date)+(x.current?" · current":" · lagged"):"No verified source reading")+'</div>'+(known?'<div class="small">1D '+delta(x.change)+' · 3D '+delta(x.change3)+' · 5D '+delta(x.change5)+'</div><div class="small">Prior 5D '+delta(x.prior5)+' · acceleration '+delta(velocity.acceleration)+'</div><div class="small"><b>'+esc(velocity.text)+'</b></div>':"")+x.sources.map(q=>'<a class="small" href="'+esc(q.url)+'" target="_blank" rel="noopener noreferrer">'+esc(q.label??"Source")+'</a>').join(" ");
 };
 const coverage=rows.flatMap(r=>r.series).filter(x=>x.current).length;
 return card("Index breadth watch",'<div class="inside"><p class="small">'+coverage+' / 8 current breadth series · '+esc(s.expectedSession??"Expected session unavailable")+' · 50% majority reference</p>'+table(["Index","Above 50-day SMA","Above 200-day SMA"],rows.map(r=>[esc(r.label)+'<div class="small">'+esc(breadthRegime(r))+'</div>',...r.series.map(cell)]))+'</div>',"Current-member index breadth and separately labelled Russell-style proxy; never tracked-desk counts. Computed series are not official ticker closes. Changes are percentage points; acceleration = latest 5-session change minus previous 5-session change (11 contiguous observations). 20%/80% are descriptive extremes, not trade signals. Missing or lagged readings do not establish current confirmation.");
}
function marketPerformancePanel(m){
 if(!m.rows.length)return card("Completed-session market tape",'<div class="inside"><p><b>'+esc(snapshot.publicResearch&&!snapshot.privateMarket?"Sign in to load protected exchange closes":"No matched completed-session tape loaded")+'</b></p><p class="small">The market ranking uses one source and one completed session. Indicative prices remain separately identified below.</p>'+ (snapshot.publicResearch&&!snapshot.privateMarket?btn("Connect exchange data","exchangeaccess","yes"):btn("Retry market snapshot","exchangeretry","yes"))+'</div>');
 const valid=m.rows.filter(r=>Number.isFinite(r.returns[marketWindow])),filter=m.rows.filter(r=>(group==="All"||r.group===group)&&(!search||(r.symbol+" "+r.label).toLowerCase().includes(search.toLowerCase())));
 const rank=(rows,n=marketWindow,order=marketOrder)=>[...rows].sort((a,b)=>{const x=a.returns[n],y=b.returns[n];return order==="Symbol"?a.symbol.localeCompare(b.symbol):!Number.isFinite(x)?!Number.isFinite(y)?a.symbol.localeCompare(b.symbol):1:!Number.isFinite(y)?-1:(order==="Laggards"?x-y:y-x)||a.symbol.localeCompare(b.symbol);});
 const ordered=rank(filter),leaders=rank(valid,marketWindow,"Leaders"),laggards=rank(valid,marketWindow,"Laggards"),adv=valid.filter(r=>r.returns[marketWindow]>0).length,dec=valid.filter(r=>r.returns[marketWindow]<0).length;
 const cap=Math.max(.01,...valid.map(r=>Math.abs(r.returns[marketWindow])));
 const stat=(label,value)=>'<div><span class="small">'+esc(label)+'</span><b>'+esc(value)+'</b></div>';
 const bar=v=>{if(!Number.isFinite(v))return "";const width=Math.min(50,50*Math.abs(v)/cap);return '<svg class="market-return-bar" viewBox="0 0 100 9" preserveAspectRatio="none" role="img" aria-label="'+esc(pct(v))+'"><rect width="100" height="9" fill="#eef0e8"/><rect x="'+(v>=0?50:50-width).toFixed(2)+'" width="'+width.toFixed(2)+'" height="9" fill="'+(v>=0?"#39835d":"#b85850")+'"/><line x1="50" x2="50" y1="0" y2="9" stroke="#7b8579" stroke-width=".6"/></svg>';};
 const value=v=>'<span class="'+tone(v)+'">'+pct(v)+'</span>';
 const controls='<div class="xl-controls"><div class="toolbar">'+[1,3,5].map(n=>btn(n+"D","marketwindow",n,n===marketWindow)).join("")+'</div><div class="toolbar">'+["Leaders","Laggards","Symbol"].map(o=>btn(o,"marketorder",o,o===marketOrder)).join("")+'</div></div>';
 const movers=(title,rows)=>'<div><h3>'+esc(title)+'</h3>'+table(["Instrument","Close",marketWindow+"D"],rows.slice(0,5).map(r=>[btn(r.symbol,"instrument",r.symbol),fmt(r.close),value(r.returns[marketWindow])]))+'</div>';
 const core=marketGroups.Indices.concat(["SMH","GLD","UUP","HYG","TLT"]).map(s=>m.rows.find(r=>r.symbol===s)).filter(Boolean);
 const tableRows=ordered.map(r=>[btn(r.symbol,"instrument",r.symbol),esc(r.group),fmt(r.close),...([1,3,5].map(n=>value(r.returns[n]))),bar(r.returns[marketWindow])]);
 return card("Cross-market performance · "+m.current+"/"+m.total+" closes",'<div class="inside market-performance">'+controls+'<div class="xl-stats">'+stat("Advancing",adv+" / "+valid.length)+stat("Declining",dec+" / "+valid.length)+stat("Leader",leaders.length?leaders[0].symbol+" "+pct(leaders[0].returns[marketWindow]):"—")+stat("Laggard",laggards.length?laggards[0].symbol+" "+pct(laggards[0].returns[marketWindow]):"—")+'</div><p class="small">'+esc(m.session)+' · '+esc(m.source)+' · '+valid.length+' matched '+marketWindow+'D returns. Tracked-universe participation, not exchange-wide breadth.</p><h3>Cross-asset benchmarks</h3>'+table(["Instrument","Close (USD)","1D","3D","5D"],core.map(r=>[btn(r.symbol,"instrument",r.symbol),fmt(r.close),...[1,3,5].map(n=>value(r.returns[n]))]))+'<div class="grid2 market-movers">'+movers("Top movers",leaders)+movers("Bottom movers",laggards)+'</div><h3>All tracked instruments · '+ordered.length+' / '+m.total+'</h3>'+filterBar()+table(["Instrument","Group","Close (USD)","1D","3D","5D",marketWindow+"D direction"],tableRows)+'</div>',"Unadjusted completed cash-market closes, not total return. Corporate actions may distort returns. No mixed provider prices in rankings.");
}
function markets(){
 const m=marketTapeModel(snapshot),rows=visible();
 const modes='<div class="toolbar">'+["Performance","Technical cards","Indicative markets"].map(v=>btn(v,"marketview",v,v===marketView)).join("")+'</div>';
 if(marketView==="Indicative markets")return modes+ecbReferencePanel()+brokerEvidencePanel("market")+macroStrip();
 if(marketView==="Technical cards")return modes+universeDailyPanel()+filterBar()+'<div class="toolbar">'+[20,50,100,200].map(n=>btn(n,"period",n,n===period)).join("")+'</div>'+sharedMarketPanel()+'<div class="cards">'+rows.filter(r=>Number.isFinite(r.price)).map(r=>'<button class="quote" data-instrument="'+esc(r.symbol)+'">'+rail(r)+'</button>').join("")+'</div>';
 return modes+marketPerformancePanel(m)+(group==="All"||group==="Sectors"?sectorComparison():"")+(group==="All"?macroStrip():"")+'<details class="card folded-panel"><summary>Indicative FX, indices, commodities and crypto · separate feed</summary>'+brokerEvidencePanel("market")+'</details>';
}

function legacyMomentumCell(m){if(!m||m.status!=="INDICATIVE")return '<span class="small">— · unavailable</span>';return '<b>D '+fmt(m.d)+'</b> <span class="'+tone(m.deltaD)+'">'+(m.deltaD>0?"+":"")+fmt(m.deltaD)+' pts</span><div class="small">K '+fmt(m.k)+' · '+esc(m.zone)+' · '+esc(m.cross==='NONE'?"No cross":m.cross+" cross")+'</div><div class="small">'+esc(m.asOf)+' · '+esc(m.zoneChange.replaceAll("_"," "))+'</div>';}
function momentumTable(r){return table(["Frame","%K","%D","ΔK pts","ΔD pts","D zone","Cross","Zone change","As of"],r.momentum.map(m=>[esc(m.frame),fmt(m.k),fmt(m.d),fmt(m.deltaK),fmt(m.deltaD),esc(m.zone),esc(m.cross),esc(m.zoneChange.replaceAll("_"," ")),esc(m.asOf??"—")]));}
function ema(){return technicalDesk()+'<div class="toolbar">'+[20,50].map(n=>btn(n+" EMA","period",n,n===period)).join("")+'</div>'+filterBar()+card("Completed bar conditions",table(["Instrument","Close","Daily","Weekly","Monthly","Stoch RSI 1D","Stoch RSI 1W"],visible().map(r=>[ticker(r),fmt(r.price),...["D","W","M"].map(f=>{const b=band(r,f);return b?'<button class="button" data-band="'+esc(r.symbol+"|"+f+"|"+period)+'">'+esc(b.warmup==="READY"?b.band.replaceAll("_"," "):"Short history")+'</button>':"—"}),...r.momentum.filter(m=>m.frame!=="M").map(momentumCell)])),"Stoch RSI 14/14/3/3 · changes vs previous completed candle, percentage points. D determines zones at 80/20.")}
function attentionPanel(view,title){
 const desk=snapshot.attentionDesk,all=desk?.byView?.[view]??[],now=Date.now();
 const state=f=>Date.parse(f.reviewBy)<=now||f.qualification==="RULES_EXECUTED"&&f.session!==snapshot.expectedSession?"REVIEW DUE":f.evidence.replaceAll("_"," ");
 const render=f=>'<article class="story-row"><div class="ps-top"><b>'+esc(f.title)+'</b><span class="tag">'+esc(state(f))+'</span></div><p class="small">'+esc(f.sourceDate)+' · '+esc(f.assets.join(" / "))+(f.opportunityKind?' · '+esc(f.opportunityKind.replaceAll("_"," ")):"")+'</p><p><b>'+ (view==="CHANGES"?"Previously: ":"Expectation: ")+'</b>'+esc(f.prior)+'</p><p><b>'+ (view==="CHANGES"?"New evidence: ":"Observation: ")+'</b>'+esc(f.observation)+'</p><p>'+esc(f.implication)+'</p><p><b>Next test:</b> '+esc(f.nextTest)+'</p><details><summary>Countercase, limitations and sources</summary><p>'+esc(f.countercase)+'</p><p>'+esc(f.limitations)+'</p><p class="small">Assessed '+esc(f.asOf)+' · review by '+esc(f.reviewBy)+' · '+esc(f.lenses.join(" / ").replaceAll("_"," "))+'</p>'+(f.conditions.length?'<p>'+esc(f.conditions.join(" · "))+'</p>':"")+(f.priorReference?'<p class="small">Prior reference: '+esc(f.priorReference)+'</p>':"")+reportLink({marker:f.marker})+'<p class="small">Original reports: '+esc(f.sourceMarkers.join(", "))+'</p>'+f.sourceLinks.map(u=>'<p><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Original source</a></p>').join("")+'</details></article>';
 const active=all.filter(f=>state(f)!=="REVIEW DUE"),dated=all.filter(f=>state(f)==="REVIEW DUE"),ordered=[...active,...dated];
 const technical=active.filter(f=>f.qualification==="RULES_EXECUTED").length;
 const note=view==="SCREENER"?technical+" current rule-qualified technical candidates · "+active.filter(f=>f.opportunityKind==="RESEARCH_LEAD").length+" research leads; no executable signal.":"";
 return card(title,'<div class="inside">'+(note?'<p class="small">'+esc(note)+'</p>':"")+(ordered.length?ordered.slice(0,4).map(render).join(""):empty("No source-qualified handoff in loaded reports. Missing coverage is not a quiet market."))+(ordered.length>4?'<details><summary>Other dated findings · '+(ordered.length-4)+'</summary>'+ordered.slice(4,12).map(render).join("")+'</details>':"")+'</div>',"Existing research reports; dated interpretation, not fresh price data or a trade recommendation.");
}
function brokerRelationshipPanel(){
 const r=snapshot.brokerResearch;if(!r)return "";
 return card("Matched FX & CFD relationships",'<div class="inside"><p class="small">'+r.valid+' / '+r.expected+' readable dated broker histories. Exact matching UTC candle open-time windows only; no ETF or cash-index substitution.</p></div>'+brokerRelationshipCards(r.relationships)+table(["Relationship", "A return","B return","Gap · pp","Candle date (UTC open)"],r.relationships.map(x=>{const w=x.windows.find(v=>v.n===windowN);return [esc(x.label),pct(w?.left),pct(w?.right),Number.isFinite(w?.gap)?fmt(w.gap):"—",esc(w?.asOf??"Unmatched")]})),"Market data by Biquote · Indicative broker candles, not confirmed exchange sessions. Gold versus equity performance and currency pairs are descriptive comparisons, not causal claims.");
}
function brokerChangePanel(){
 const r=snapshot.brokerResearch;if(!r)return "";
 const ev=r.events.filter(x=>(!x.period||[20,50].includes(x.period))&&(!search||(x.symbol+" "+x.label).toLowerCase().includes(search.toLowerCase()))&&(changeFrame==="All"||changeFrame==="1D")&&(changeFilter==="All"||changeFilter==="EMA breaks"&&["BAND_BREAK","BAND_REENTRY","SUPPORT_RETEST","RESISTANCE_RETEST"].includes(x.kind)||changeFilter==="Stoch RSI"&&["ZONE_EXIT","STOCH_CROSS","MOMENTUM_SHIFT"].includes(x.kind)));
 return card("FX & CFD · completed-candle changes",'<div class="inside"><p class="small">'+r.valid+' / '+r.expected+' readable histories · '+ev.length+' matching events · UTC open-time dates</p>'+(ev.length?ev.slice(0,8).map(x=>'<div class="regime-item"><div><b>'+esc(x.symbol+' · '+(x.period?x.period+' EMA · ':"")+x.description)+'</b><div class="small">'+esc(x.asOf)+(Number.isFinite(x.level)?' · '+brokerValue(x.level,x.symbol):"")+'</div></div><span class="tag '+(x.direction==="UP"?"up":"down")+'">'+esc(x.kind.replaceAll("_"," "))+'</span></div>').join(""):empty("No qualifying changes in the selected readable broker observations."))+(ev.length>8?'<details><summary>Other changes · '+(ev.length-8)+'</summary>'+ev.slice(8).map(x=>'<p>'+esc(x.symbol+' · '+x.description+' · '+x.asOf)+'</p>').join("")+'</details>':"")+'</div>',"Daily completed supplied candles only. Prior-band retest uses frozen preceding band; no intraday sequence or trade inferred.");
}
function brokerOpportunityPanel(){
 const r=snapshot.brokerResearch;if(!r)return "";
 return card("FX & CFD · indicative technical research",'<div class="inside">'+(r.candidates.length?r.candidates.slice(0,4).map(x=>'<article class="story-row"><b>'+esc(x.symbol+' · '+x.kind.replaceAll("_"," "))+'</b><p>'+esc(x.why)+'</p><p class="small">'+esc(x.asOf)+' · '+esc(x.nextTest)+'</p></article>').join(""):empty("No qualified indicative broker cue from readable completed candles."))+'</div>',"Separate broker research cues. Calendar/venue and execution parity unverified; not US equity opportunity qualification or trade signals.");
}
function thesisHistoryChanges(){
 const t=snapshot.thesisChanges;if(!t)return "";
 const cs=t.ledger?.candidates??[],rs=t.reviews?.candidates??[];
 const row=(title,old,next,clock,fields,reference)=>'<article class="story-row"><b>'+esc(title)+'</b><div class="small">'+esc(clock)+' · '+esc(fields.join(", "))+'</div><p><b>Previously:</b> '+esc(old)+'</p><p><b>Later:</b> '+esc(next)+'</p><p class="small">'+esc(reference)+'</p></article>';
 const list=[...cs.map(x=>row(x.title,x.previousThesis,x.currentThesis,x.priorAsOf+" → "+x.asOf,x.changedFields,"Bluebelly v"+x.previousVersion+" → v"+x.currentVersion)),...rs.map(x=>row(x.slot,x.previousThesis,x.thesis,x.priorAsOf+" → "+x.asOf,x.changedFields,x.priorMarker+" → "+x.marker))];
 return card("Version comparisons · review required",'<div class="inside"><p class="small">Compare the dated evidence and competing interpretations. Wording changes alone do not establish a thesis revision.</p>'+(list.length?'<details><summary>Compare previous and later versions</summary>'+list.slice(0,12).join("")+'</details>':empty("No valid adjacent version comparison in the loaded records."))+'</div>',"Historical or draft differences only; material source-qualified revisions appear separately above.");
}
function divergencePriorityPanel(checks,expected){
 const focus=[["Credit stress","credit"],["AI financing","ai-financing"],["Chip leadership","chips"],["AI relative strength","ai"],["Dollar / gold","gold-dollar"],["Yen / dollar","yen-dollar"],["Broad participation","broad"],["Defensive rotation","defensive"]];
 const rows=focus.map(([label,id])=>{const c=checks.find(x=>x.id===id),w=c?.windows?.find(x=>x.window===windowN+"D");
 return [esc(label),esc(c?.title??"Not available"),Number.isFinite(w?.gap)?'<span class="'+tone(w.gap)+'">'+fmt(w.gap)+' pp</span>':"—",esc(w?.asOf??"—"),esc(w?w.asOf===expected?"Matched current":"Dated":"Unavailable"),esc(c?.nextTest??"Await matched evidence")];});
 return card("Priority market relationships",table(["Research focus","Relationship",windowN+"D gap","Session","State","Next test"],rows),"Research priority order, not a measured conviction ranking. ETF relationships are not direct credit spreads, flows or spot prices.");
}
function divergences(){
 const checks=snapshot.radar?.checks??[],expected=snapshot.expectedSession;
 const price=checks.filter(c=>c.windows.length||c.leftLabel&&c.rightLabel&&c.metrics.length===0);
 const rows=price.map(c=>({c,w:c.windows.find(w=>w.window===windowN+"D")})); 
 const ready=rows.filter(x=>x.w&&x.w.asOf===expected).sort((a,b)=>Math.abs(b.w.gap)-Math.abs(a.w.gap)),dated=rows.filter(x=>x.w&&x.w.asOf!==expected),missing=rows.filter(x=>!x.w);
 const row=({c,w})=>['<strong>'+esc(c.title)+'</strong><div class="small">'+esc(c.chart)+'</div>',pct(w?.left),pct(w?.right),Number.isFinite(w?.gap)?'<b class="'+tone(w.gap)+'">'+fmt(w.gap)+'</b>':"—",esc(w?.asOf??"Unavailable"),esc(!w?"No matched window":c.windowBasis==="BULK_COMPLETED_CLOSE"?"Grouped closes · short window only":w.asOf!==expected?"Lagged history":"Matched history")];
 const heads=["Relationship","A return","B return","Gap · pp","Session","Basis"];
 const full=checks.filter(c=>c.historyAvailable&&c.asOf===expected).length;
 const info='<div class="inside"><p><b>'+ready.length+'/'+price.length+' current price relationships</b> · '+full+'/'+checks.length+' current full-history checks · '+dated.length+' lagged · '+missing.length+' unmatched</p><p class="small">Ranked by absolute return gap, not by trading conviction. Short-window evidence does not establish longer-term correlation or breadth.</p></div>';
 const matrix=card("Matched-session relationships",info+divergenceVisualCards(ready)+(ready.length?'<details class="inside"><summary>Full current comparison table · '+ready.length+'</summary>'+table(heads,ready.map(row))+'</details>':empty("No current matched price comparisons in this browser snapshot."))+(dated.length?'<details class="inside"><summary>Older matched observations · '+dated.length+'</summary>'+table(heads,dated.map(row))+'</details>':"")+(missing.length?'<details class="inside"><summary>Unmatched relationships · '+missing.length+'</summary>'+table(heads,missing.map(row))+'</details>':""),"Each return gap uses matching sessions and one source basis. No missing value is interpreted as zero.");
 const units=checks.filter(c=>c.metrics.length&&c.windows.length===0);
 const other=card("Measured rates, credit & participation",units.length?table(["Relationship","Window measurements","Date","History"],units.map(c=>[esc(c.title),c.metrics.filter(m=>["1 session","3 sessions","Latest 5","Spread level","Spread","Level",windowN+"D price return",windowN+"D level change"].includes(m.label)).map(m=>esc(m.label)+": "+fmt(m.value)+" "+esc(m.unit)).join(" · "),esc(c.asOf??"—"),c.historyAvailable?"Matched history":"Partial history"])):empty("No matched rate, credit or breadth measurements in this snapshot."),"Mixed units remain separate; no fabricated percentage-point gaps.");
 return '<div class="toolbar">'+[1,3,5].map(n=>btn(n+"D","window",n,n===windowN)).join("")+'</div>'+attentionPanel("DIVERGENCES","Research attention · divergences")+divergencePriorityPanel(checks,expected)+creditWatchPanel(snapshot)+ratesTransmissionPanel(snapshot.macro?.metrics??[])+matrix+overviewEvidenceGroup("Other rates, participation and sector evidence",brokerRelationshipPanel()+datedMacroRelationships()+card("Sector price / sentiment",xlSentimentPanel(xlComparisonModel(snapshot,5,"SPY"),true))+other);
}
function biasLabel(b){return b.status==="CURRENT"?b.assessment.direction.replaceAll("_"," "):b.status==="EXPIRED"?"REVIEW DUE":"NOT ASSESSED";}
function biasTone(b){return b.status!=="CURRENT"?"unknown":b.assessment.direction.includes("BULLISH")?"bull":b.assessment.direction.includes("BEARISH")?"bear":"mixed";}
function horizonBar(h){
 const a=h.status==="CURRENT"?h.assessment:null,w=a?.bullishWeight;
 // SVG geometry, not inline CSS, so existing strict content security policy stays intact.
 const bar=Number.isInteger(w)?'<div class="horizon-split" role="img" aria-label="'+w+' percent bullish weight, '+(100-w)+' percent bearish weight"><svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="0" width="'+w+'" height="8" fill="#39835d"/><rect x="'+w+'" y="0" width="'+(100-w)+'" height="8" fill="#b85850"/></svg></div><div class="horizon-values"><b class="bull-value">'+w+'%</b><b class="bear-value">'+(100-w)+'%</b></div>':'<div class="horizon-missing">— / — · '+(h.status==="EXPIRED"?"Review due":a?"Weights not supplied":"Not assessed")+'</div>';
 return '<div class="horizon-row"><div class="horizon-top"><b>'+esc(h.label)+'</b><span>'+esc(h.range)+'</span></div>'+bar+'<div class="horizon-note">'+(a?esc(a.thesis):esc(h.unavailableReason??"Awaiting dated research"))+'</div></div>';
}
// Prefer an exact recent/last-session observation; otherwise prefer a fresh,
// explicitly identified broker mid/CFD over stale quotes and proxy closes.
// Never convert a CFD/ETF into a cash index or splice its price history.
function compassPrice(b,r,now=Date.now()){
 const q=snapshot.compassQuotes?.find(q=>q.id===b.id);
 const qAt=Date.parse(q?.observedAt),qValid=q&&Number.isFinite(q.price)&&q.price>0&&Number.isFinite(qAt)&&qAt<=now;
 const qFresh=qValid&&(q.status==="LAST_SESSION"||q.status==="RECENT"&&now-qAt<=15*60000);
 const qState=qFresh?q.status:"STALE";
 const broker=snapshot.biquoteQuotes?.quotes?.find(x=>x.symbol===brokerSymbol(b.id)),read=snapshot.biquoteQuotes?.status,brokerAt=Date.parse(broker?.at);
 const brokerValid=broker&&Number.isFinite(broker.mid)&&broker.mid>0&&Number.isFinite(brokerAt)&&brokerAt<=now+120000&&now-brokerAt<=7*86400000&&["READABLE","RETAINED"].includes(read);
 const brokerFresh=brokerValid&&read==="READABLE"&&broker.status==="INDICATIVE"&&now-brokerAt<=300000;
 const brokerState=read==="RETAINED"?"RETAINED":brokerFresh?"INDICATIVE":broker?.status==="CLOSED_LAST"?"CLOSED_LAST":"STALE";
 const proxy=r&&Number.isFinite(current(r))&&current(r)>0;
 const direct=()=>'<div class="compass-price"><span class="price">'+esc(q.price.toLocaleString("en-US",{minimumFractionDigits:q.precision,maximumFractionDigits:q.precision}))+'</span><span class="'+tone(qFresh?q.changePct:null)+'">'+pct(qFresh?q.changePct:null)+'</span></div><div class="small">'+esc(q.symbol)+' · '+esc(q.unit)+' · '+esc(q.provider)+' · '+esc(qState.replaceAll("_"," "))+'</div><div class="small">'+esc(q.observedAt)+'</div>';
 const proxyLabel=()=>esc(b.proxy)+(b.id==="SEMIS"?" ETF":" proxy")+' · '+esc(quoteStatus(r))+' · '+esc(quoteTime(r));
 const proxyDisplay=()=>'<div class="compass-price"><span class="price">'+fmt(current(r))+'</span><span class="'+tone(change(r))+'">'+pct(change(r))+'</span></div><div class="small">'+proxyLabel()+'</div>';
 const brokerDisplay=()=>'<div class="compass-price"><span class="price">'+brokerValue(broker.mid,broker.symbol)+'</span><span class="'+tone(brokerFresh?broker.change:null)+'">'+pct(brokerFresh?broker.change:null)+'</span></div><div class="small">'+esc(broker.label)+' · Biquote · '+esc(brokerState)+'</div><div class="small">'+esc(broker.at)+'</div>'+(proxy?'<div class="small">Separate reference: '+proxyLabel()+' · '+fmt(current(r))+'</div>':"");
 if(qFresh)return direct();
 if(brokerFresh)return brokerDisplay();
 if(proxy)return proxyDisplay();
 if(qValid&&(!brokerValid||qAt>=brokerAt))return direct();
 if(brokerValid)return brokerDisplay();
 return '<div class="compass-price"><span class="price">—</span></div><div class="small">Price unavailable'+(b.proxy?' · '+esc(b.proxy)+' fallback not available':'')+'</div>';
}
function biasCards(){return '<section class="bias-section"><div class="bias-heading"><div><div class="eyebrow">Market compass · multiple time horizons</div><h2>Market biases</h2></div><span class="small">'+snapshot.biases.flatMap(b=>b.horizons).filter(h=>h.status==="CURRENT").length+' / 18 horizons assessed</span></div><div class="bias-legend"><span><i class="bull-key"></i> Bullish bias</span><span><i class="bear-key"></i> Bearish bias</span><span>Qualitative weights, not backtested probabilities or statistical percentiles</span></div><div class="bias-grid">'+snapshot.biases.map(b=>{const a=b.status==="CURRENT"?b.assessment:null,r=b.proxy?rowFor(b.proxy):null;return '<article class="bias-card '+biasTone(b)+'"><div class="bias-top"><h3>'+esc(b.label)+'</h3><span class="bias-label">'+esc(biasLabel(b))+'</span></div><div class="small">Headline: short term'+(a?' · '+esc(a.confidence)+' confidence':'')+'</div>'+compassPrice(b,r)+(a?'<p class="bias-thesis">'+esc(a.thesis)+'</p><ol class="bias-reasons">'+a.reasons.filter(e=>e.effect==="SUPPORTS").slice(0,3).map(e=>'<li>'+esc(e.claim)+'</li>').join("")+'</ol>':'<p class="bias-thesis">'+(b.status==="EXPIRED"?"Previous short-term assessment expired.":"Awaiting independent research.")+'</p><div class="small">Drivers to investigate · not findings</div><ul class="bias-reasons">'+b.drivers.map(d=>'<li>'+esc(d)+'</li>').join("")+'</ul>')+'<div class="horizon-block">'+b.horizons.map(horizonBar).join("")+'</div>'+(a?'<p class="bias-trigger"><b>Watch:</b> '+esc(a.reviewTrigger)+'</p><div class="small">'+esc(a.asOf)+'</div>':'')+'<div class="bias-bottom">'+btn("Why / evidence","bias",b.id)+(r?btn("Market detail","instrument",b.proxy):"")+'</div></article>'}).join("")+'</div><p class="small">Each horizon is assessed independently. ETF prices are explicitly labelled proxies; they are not cash index or spot prices.</p></section>';}
// Private review candidates are context only, never approved directional weights.
function compassReview(b,h,now=Date.now()){
 const v=snapshot.researchVault;
 if(!["CONNECTED","PARTIAL"].includes(v?.status))return null;
 const horizon=h.id==="SHORT"?"1–5 sessions":h.range;
 const r=(v.reviews??[]).find(x=>x.kind==="MARKET"&&x.instrument===b.id&&x.horizon===horizon);
 if(!r||!Number.isFinite(Date.parse(r.asOf))||Date.parse(r.asOf)>now||!Number.isFinite(Date.parse(r.reviewBy)))return null;
 if(h.status==="CURRENT"&&(!h.assessment||!Number.isFinite(Date.parse(h.assessment.asOf))||Date.parse(r.asOf)<=Date.parse(h.assessment.asOf)))return null;
 return {...r,due:Date.parse(r.reviewBy)<=now||r.status==="REVIEW_DUE",afterApproved:h.status==="CURRENT"&&!!h.assessment};
}
function compassReviewDetail(b,h){
 const r=compassReview(b,h);if(!r)return "";
 return '<article class="story-row"><b>'+esc(r.due?"Research review due":(r.afterApproved?"Newer research · ":"Conditional research · ")+r.stance.replaceAll("_"," "))+'</b><p>'+esc(r.thesis)+'</p><p><b>Countercase:</b> '+esc(r.countercase)+'</p><p><b>Review trigger:</b> '+esc(r.trigger)+'</p><p><b>Limitations:</b> '+esc(r.limitations)+'</p><p class="small">'+esc(r.observation)+' · '+esc(r.confidence)+' confidence · '+esc(r.asOf)+' · review by '+esc(r.reviewBy)+'</p><p class="small">'+esc(Date.now()-Date.parse(snapshot.generatedAt)>86400000?"Snapshot stale; refresh before technical review":r.technical?.label??"Technical context unavailable")+' · no entry trigger verified</p>'+reportLink(r)+'<p class="small">Qualitative research only; not an approved market bias. The approved edition is unchanged. No calibrated probability or trade instruction.</p></article>';
}
function biasDetail(id){const b=snapshot.biases.find(x=>x.id===id);if(!b)return;detail(b.label+" · horizon outlooks",b.horizons.map(h=>{const a=h.assessment;return card(h.label+" · "+h.range,'<div class="inside">'+horizonBar(h)+(a?'<p><b>'+esc(a.direction.replaceAll("_"," "))+'</b> · '+esc(h.status)+' · '+esc(a.confidence)+' confidence</p><p>'+esc(a.thesis)+'</p><div class="small">'+esc(a.asOf)+'</div>'+a.reasons.map(e=>'<article class="bias-evidence"><b>'+esc(e.effect)+'</b><p>'+esc(e.claim)+'</p><a href="'+esc(e.url)+'" target="_blank" rel="noopener noreferrer">'+esc(e.source)+'</a><div class="small">'+esc(e.observedAt)+'</div></article>').join("")+'<p><b>Countercase:</b> '+esc(a.countercase)+'</p><p><b>Review trigger:</b> '+esc(a.reviewTrigger)+'</p><p class="small">Review by '+esc(a.reviewBy)+' · edition '+esc(a.editionId)+'</p>':'<p>No valid approved assessment for this horizon.</p>')+compassReviewDetail(b,h)+'</div>');}).join(""));}
let changeFilter="All",changeFrame="All",changeExpanded=false;
const changeTypes={All:null,"EMA breaks":["BAND_BREAK","BAND_REENTRY","EMA_CROSS","HOLD"],"Stoch RSI":["ZONE_EXIT","ZONE_ENTRY","STOCH_CROSS","MOMENTUM_SHIFT"],"Conflicts":["TIMEFRAME_CONFLICT"]};
function ecbReferencePanel(){
 const e=snapshot.ecbReference;if(!e||!Array.isArray(e.rows))return "";
 const n=(v)=>Number.isFinite(v)?Number(v.toPrecision(7)).toString():"—";
 return card("ECB · daily FX reference rates",'<div class="inside"><p class="small">'+esc(e.asOf??"No observations")+' · '+esc(e.status.replaceAll("_"," "))+' · '+e.coverage.allFour+'/'+e.coverage.total+' all four daily EMA bands · <a href="'+esc(e.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Official ECB source</a></p>'+table(["Pair","Reference","1D","EMA 20","EMA 50","EMA 100","EMA 200","Stoch RSI D"],e.rows.map(r=>[esc(r.symbol),n(r.price),pct(r.changePct),...[20,50,100,200].map(p=>n(r.bands.find(b=>b.period===p)?.ema)),fmt(r.stochRsiD)]))+'</div>',"Daily central-bank reference observations, not executable quotes or broker candles. Same-date derived crosses; no intraday signals.");
}
// Read only the compact completed-session projection. Do not promote a
// close-only row, a short warmup, or a provisional bridge into a native scan.
function universeEmaModel(s,period){
 const u=s.universeDaily;
 if((s.publicResearch&&!s.privateMarket)||!u||u.session!==s.expectedSession||!Array.isArray(u.rows))return null;
 const counts=new Map();for(const r of u.rows)counts.set(r.symbol,(counts.get(r.symbol)??0)+1);
 const rows=u.rows.filter(r=>counts.get(r.symbol)===1&&r.session===u.session).map(r=>{
  const usable=["NATIVE_HISTORY","PROVISIONAL_CLOSE_BRIDGE"].includes(r.basis)&&Number.isFinite(r.technicalClose)&&r.technicalClose>0;
  const all=usable?[...(r.bands??[]).map(b=>({...b,frame:"D"})),...(r.higherBands??[])]:[];
  const frames=Object.fromEntries(["D","W","M"].map(frame=>{
   const found=all.filter(b=>b.frame===frame&&b.period===period);
   const b=found.length===1?found[0]:null;
   const anchorOK=frame==="D"?(!b?.anchorDay||b.anchorDay===u.session):typeof b?.anchorDay==="string"&&b.anchorDay<u.session;
   return [frame,b&&anchorOK&&["READY","SHORT_WARMUP"].includes(b.warmup)&&[b.lower,b.ema,b.upper].every(Number.isFinite)&&b.lower<=b.ema&&b.ema<=b.upper?b:null];
  }));
  return {...r,frames,group:Object.entries(marketGroups).find(([,syms])=>syms.includes(r.symbol))?.[0]??"Equities"};
 });
 const coverage=Object.fromEntries(["D","W","M"].map(f=>[f,{native:rows.filter(r=>r.basis==="NATIVE_HISTORY"&&r.frames[f]?.warmup==="READY").length,provisional:rows.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE"&&r.frames[f]?.warmup==="READY").length,total:u.coverage.total}]));
 return {session:u.session,rows,coverage};
}
function technicalRefreshHealth(){
 const u=snapshot.universeDaily;if(!u||snapshot.publicResearch&&!snapshot.privateMarket)return "";
 const c=u.coverage,session=u.session,rev=snapshot.privateMarket?.revision??"local",core=["SPY","QQQ","GLD","SMH"];
 return card("Technical refresh health",'<div class="inside"><p><b>Revision '+esc(rev)+'</b> · '+esc(snapshot.privateMarket?.asOf??snapshot.generatedAt??"—")+' · completed session '+esc(session)+'</p><p>Stored histories '+c.stored+'/'+c.total+' · native ready '+c.native+' · provisional ready '+c.projected+' · short warmup '+(c.shortWarmup??0)+'</p></div>'+table(["Compass proxy","History session","Basis / reason"],core.map(symbol=>{const r=u.rows.find(x=>x.symbol===symbol);return [esc(symbol),esc(r?.historySession??r?.baselineSession??"—"),esc((r?.basis??"UNAVAILABLE")+" · "+(r?.reason??"NO_RECEIPT"))];})),"Technical receipt is separate from quote availability; developing values do not qualify as confirmed signals.");
}
function scannerBandChoice(r,f,period,session){
 const valid=b=>!!b&&["READY","SHORT_WARMUP"].includes(b.warmup)&&[b.lower,b.ema,b.upper].every(Number.isFinite)&&b.lower<=b.ema&&b.ema<=b.upper&&b.lower>0;
 const base=valid(r.frames[f])?r.frames[f]:null;
 const extra=f==="W"?(r.extendedHigherBands??[]).find(b=>b.frame===f&&b.period===period&&b.source==="EXTENDED_PROVIDER_PERIOD_CLOSE"&&b.state==="COMPLETED_PERIOD_CONTEXT"&&b.anchorDay<session&&valid(b)):null;
 return extra&&(!base||extra.sampleCount>(base.sampleCount??0))?{b:extra,context:true}:{b:base,context:false};
}
function scannerDisplayCoverage(m,period){
 return Object.fromEntries(["D","W"].map(f=>{let native=0,provisional=0,context=0,limited=0,scannerReady=0,sensitive=0,near=0;for(const r of m.rows){const {b,context:extended}=scannerBandChoice(r,f,period,m.session);if(!b)continue;
 if(extended)context++;else if(b.warmup==="READY"&&r.basis==="NATIVE_HISTORY")native++;else if(b.warmup==="READY"&&r.basis==="PROVISIONAL_CLOSE_BRIDGE")provisional++;else limited++;
 if(b.scanner?.state==="STABLE"&&b.sampleCount>=3*period&&!b.scanner.nearBoundary)scannerReady++;
 if(b.scanner?.state==="SEED_SENSITIVE")sensitive++;
 if(b.scanner?.nearBoundary)near++;
 }return [f,{native,provisional,limited,context,available:native+provisional+limited+context,scannerReady,sensitive,near,total:m.coverage[f].total}];}));
}
function universeDailyPanel(){
 const m=universeEmaModel(snapshot,period);if(!m)return "";
 const u=snapshot.universeDaily,c=u.coverage,rows=m.rows.filter(r=>(group==="All"||r.group===group)&&(!search||r.symbol.toLowerCase().includes(search.toLowerCase())));
 const cell=(r,f)=>{const {b,context}=scannerBandChoice(r,f,period,m.session);if(!b)return "— · unavailable";
 const stable=b.scanner?.state==="STABLE"&&b.sampleCount>=3*period;
 const label=b.scanner?.nearBoundary?"Near boundary · verify chart":b.scanner?.state==="SEED_SENSITIVE"?"Seed sensitive · verify chart":stable?"Scanner ready":b.scanner?"Limited history":b.warmup==="READY"?"Strict history · convergence pending":"Limited history";
 const position=stable&&!b.scanner.nearBoundary?(r.technicalClose>b.upper?"Above band":r.technicalClose<b.lower?"Below band":"Inside band"):"";
 return esc(label)+(position?'<div class="small">'+esc(position)+'</div>':"")+'<div class="small">'+fmt(b.lower)+' / '+fmt(b.ema)+' / '+fmt(b.upper)+'</div><div class="small">Anchor '+esc(b.anchorDay??m.session)+'</div><div class="small">'+esc(b.sampleCount??"—")+' bars · '+(context?"Extended weekly provider context":r.basis==="PROVISIONAL_CLOSE_BRIDGE"?"Provisional close bridge":"Native history")+(b.warmup==="READY"&&!context?" · strict history ready":"")+'</div>'+(Number.isFinite(b.scanner?.deltaPct)?'<div class="small">Seed stress '+esc(b.scanner.deltaPct)+'%</div>':"");};
 const developing=(r,f)=>{const base=(r.developingBands??[]).find(b=>b.frame===f&&b.period===period&&b.state==="DEVELOPING_FROM_DAILY_CLOSE"&&b.anchorDay===m.session),extra=(r.extendedDevelopingBands??[]).find(b=>b.frame===f&&b.period===period&&b.state==="DEVELOPING_FROM_DAILY_CLOSE"&&b.anchorDay===m.session&&b.source==="EXTENDED_PROVIDER_PERIOD_CLOSE"&&displayBandValid(b));const b=extra&&(!base||extra.sampleCount>base.sampleCount)?extra:base;return b&&displayBandValid(b)?fmt(b.lower)+" / "+fmt(b.ema)+" / "+fmt(b.upper)+'<div class="small">Developing · latest completed daily close · '+esc(b.warmup==="READY"?"Ready":"Limited history")+'</div>':"—";};
 const displayed=scannerDisplayCoverage(m,period);
 const frames=["D"].map(f=>{const q=displayed[f];return '<b>1'+f+'</b> '+q.available+'/'+q.total+' values · '+q.scannerReady+' scanner ready · '+q.sensitive+' seed sensitive · '+q.near+' near boundary · '+Math.max(0,q.total-q.available)+' unavailable';}).join(" | ");
 const controls='<div class="toolbar">'+[20,50].map(n=>btn(n+" EMA","period",n,n===period)).join("")+'</div>';
 const body=table(["Instrument","Grouped close","Technical close","1D","Daily Stoch RSI D","Basis"],rows.map(r=>[btn(r.symbol,"instrument",r.symbol),fmt(r.close),fmt(r.technicalClose),cell(r,"D"),r.dailyStochRsi?.asOf===m.session&&r.dailyStochRsi?.d===r.stochRsiD?momentumCell(r.dailyStochRsi):fmt(r.stochRsiD),esc(r.basis.replaceAll("_"," "))+(r.historySession?'<div class="small">History '+esc(r.historySession)+'</div>':"")+(r.reason?'<div class="small">'+esc(r.reason.replaceAll("_"," "))+'</div>':"")]));
 return card("Full-universe EMA scanner · "+c.prices+"/"+c.total+" closes",'<div class="inside">'+controls+'<p><b>'+period+' EMA coverage</b> · '+esc(m.session)+'</p><p>'+frames+'</p><p class="small">'+c.stored+' stored histories · current completed daily close. Scanner ready requires 3× period plus a numerical stability check; near-boundary readings need chart verification. Native and provisional source labels remain separate. Strict signal/Quant qualification is unchanged.</p><details'+(page==="ema-scanner"||search?' open':'')+'><summary>All '+rows.length+' instruments · 20D/50D bands and daily Stoch RSI</summary>'+body+'</details></div>',"20D/50D EMA ±1 SD. Scanner readiness is descriptive only; not a crossing, hold, execution or Quant signal.");
}
function dailyTechnicalEvent(e){return e?.frame==="1D"&&(!/EMA/i.test(e.title??"")||/^(20|50) daily EMA\b/i.test(e.title));}
function universeDailyAttention(){
 const u=snapshot.universeDaily;if(!u||u.session!==snapshot.expectedSession||!Array.isArray(u.changes))return "";
 const seen=new Set(snapshot.technicalChanges.items.map(e=>e.id));
 const rows=u.changes.filter(e=>dailyTechnicalEvent(e)&&e.asOf===snapshot.expectedSession&&["NATIVE_HISTORY","PROVISIONAL_CLOSE_BRIDGE"].includes(e.basis)&&!seen.has(e.id)&&(!changeTypes[changeFilter]||changeTypes[changeFilter].includes(e.kind))&&(changeFrame==="All"||changeFrame==="1D"));
 const list=changeExpanded?rows:rows.slice(0,8);
 return card("Full-universe daily attention · "+rows.length,'<div class="inside"><p class="small">Native and provisional research attention are labelled separately; no projected trade, retest, hold or Quant signals.</p>'+ (list.length?table(["Instrument","Change","Frame","Basis","Session"],list.map(e=>[btn(e.symbol,"instrument",e.symbol),esc(e.title)+'<div class="small">'+esc(e.detail)+'</div>',esc(e.frame),esc(e.basis.replaceAll("_"," ")),esc(e.asOf)])):empty("No additional qualifying daily changes in available histories."))+(rows.length>8?'<div class="toolbar">'+btn(changeExpanded?"Show fewer":"Show all "+rows.length,"changeexpand","yes")+'</div>':"")+'</div>');
}
function technicalDesk(){
 const t=snapshot.technicalChanges,all=t.items.filter(dailyTechnicalEvent),items=all.filter(e=>(!changeTypes[changeFilter]||changeTypes[changeFilter].includes(e.kind))&&(changeFrame==="All"||changeFrame==="1D"));
 const list=changeExpanded?items:items.slice(0,8);
 const controls='<div class="toolbar">'+Object.keys(changeTypes).map(k=>btn(k,"changefilter",k,k===changeFilter)).join("")+'</div><div class="toolbar">'+["All","1D"].map(k=>btn(k,"changeframe",k,k===changeFrame)).join("")+'</div>';
 const summary='<div class="change-summary">'+[["EMA",t.coverage.ema],["Daily momentum",t.coverage.dailyMomentum],["Weekly momentum",t.coverage.weeklyMomentum]].map(([k,v])=>'<div><b>'+v+'</b><span>'+esc(k)+' covered</span></div>').join("")+'</div>';
 const body=list.length?'<div class="change-list">'+list.map(e=>'<button class="change-row" data-change="'+esc(e.id)+'"><span class="change-arrow '+(e.direction==="UP"?"up":e.direction==="DOWN"?"down":"muted")+'">'+(e.direction==="UP"?"↑":e.direction==="DOWN"?"↓":"↕")+'</span><span class="change-text"><b>'+esc(e.symbol)+' · '+esc(e.title)+'</b><span class="small">'+esc(e.detail)+'</span></span><span class="change-meta"><b>'+esc(e.frame)+'</b><span class="small">'+esc(e.asOf)+'</span></span></button>').join("")+'</div>':empty(t.status==="UNAVAILABLE"?"No validated technical coverage yet. Connect histories to reveal changes.":all.length?"No changes match this filter.":"No qualifying changes in available completed observations.");
 return card("Technical changes · "+all.length, '<div class="inside">'+controls+body+(items.length>8?'<div class="toolbar">'+btn(changeExpanded?"Show fewer":"Show all "+items.length,"changeexpand","yes")+'</div>':"")+'</div>',"Ranked by event type, not expected return. Indicative completed daily observations; 20D and 50D EMA only.")+universeDailyAttention();
}
function changeDetail(id){const e=snapshot.technicalChanges.items.find(x=>x.id===id);if(!e)return;detail(e.symbol+" · "+e.title,card("Observed technical change",'<div class="inside"><p><b>'+esc(e.frame)+'</b> · '+esc(e.asOf)+'</p><p>'+esc(e.detail)+'</p><p class="small">Indicative observation. Not a trading signal.</p><p><a href="'+esc(e.source)+'" target="_blank" rel="noopener noreferrer">Source reference</a></p>'+(rowFor(e.symbol)?btn("Full instrument detail","instrument",e.symbol):"")+'</div>'));}
function macroValue(m){return m.value===null?"—":fmt(m.value)+(m.unit==="percent"?"%":m.unit==="thousands"?"k":m.unit==="usd_billions"?" USD bn":m.unit==="usd_barrel"?" USD/bbl":m.unit==="million_barrels"?"M bbl":m.unit==="thousand_bpd"?"k b/d":m.unit==="myr_per_usd"||m.unit==="myr_per_sgd"?" MYR":"");}
function macroDelta(v){return v===null?"—":'<span class="'+tone(v)+'">'+(v>0?"+":"")+fmt(v)+' bp</span>';}
function macroStrip(){const ids=["US02Y","US10Y","US30Y","US05Y_REAL","US10Y_REAL","US30Y_REAL","US05Y_BREAKEVEN","US10Y_BREAKEVEN","US_30_2","US_JP_2Y"];return card("Macro drivers",'<div class="macro-grid">'+ids.map(id=>{const m=snapshot.macro.metrics.find(x=>x.id===id);if(!m)return '';return '<button class="macro-tile" data-macro="'+esc(id)+'"><span class="small">'+esc(m.label)+'</span><span class="price">'+macroValue(m)+'</span><span>'+macroDelta(m.change1)+'</span><span class="small">'+esc(m.date??"No observation")+' · '+esc(m.status.replaceAll("_"," "))+'</span></button>';}).join("")+'</div><div class="inside">'+btn("All macro conditions","page","market-conditions")+'</div>',"Published yields and matched-date spreads; not live bond quotes.");}
function macroDetail(id){const m=snapshot.macro.metrics.find(x=>x.id===id);if(!m)return;detail(m.label,card("Latest measured observation",'<div class="inside"><span class="price">'+macroValue(m)+'</span><p>'+esc(m.status)+' · '+esc(m.date??"Unavailable")+'</p><p>1D '+macroChange(m,m.change1)+' · 3D '+macroChange(m,m.change3)+' · 5D '+macroChange(m,m.change5)+'</p><p>'+esc(m.source)+'</p>'+(m.url?'<a href="'+esc(m.url)+'" target="_blank" rel="noopener noreferrer">Source reference</a>':"")+'</div>',snapshot.macro.note));}
function publicOpportunityPanel(){
 const p=snapshot.publicOpportunities;if(!p)return "";
 const f=p.finra?.value,o=p.openrouter?.value,h=p.huggingface?.value,b=p.boc?.value;
 const status=(k)=>esc(p[k]?.status?.replaceAll("_"," ")??"UNAVAILABLE");
 const href=(k)=>'<a href="'+esc(p[k].sourceUrl)+'" target="_blank" rel="noopener noreferrer">Source</a>';
 const n=x=>Number.isFinite(x)?Number(x.toPrecision(7)).toString():"—";
 return card("Public research sources · positioning, AI economics and FX",'<div class="inside"><details><summary>FINRA short-sale volume · '+status("finra")+' · '+(f?.rows?.length??0)+' tracked instruments</summary><p class="small">'+esc(f?.session??"No observations")+' · FINRA-reported off-exchange trades only; short volume is not short interest. '+href("finra")+'</p>'+(f?table(["Instrument","Short volume","Short exempt","Reported volume","Short / total"],f.rows.map(r=>[esc(r.symbol),fmt(r.shortVolume),fmt(r.shortExemptVolume),fmt(r.totalVolume),pct(r.shortPct)])):empty("No validated daily file."))+'</details><details><summary>OpenRouter pricing · '+status("openrouter")+'</summary><p class="small">'+esc(o?.asOf??"No observations")+' · unweighted paid text catalog, changing composition, not global inference prices or demand. '+href("openrouter")+'</p>'+(o?table(["Paid models","Free models","Median input $/M","Median output $/M","Median context"],[[o.paidTextModels,o.freeTextModels,n(o.medianInputUsdPerMillion),n(o.medianOutputUsdPerMillion),fmt(o.medianContext)]]):empty("No validated catalog."))+'</details><details><summary>Hugging Face model metadata · '+status("huggingface")+'</summary><p class="small">'+esc(h?.asOf??"No observations")+' · Hub-reported download counts, not inference usage. '+href("huggingface")+'</p>'+(h?table(["Model","Downloads","Likes","Pipeline"],h.rows.map(r=>[esc(r.id),fmt(r.downloads),fmt(r.likes),esc(r.pipeline??"—")])):empty("No validated metadata."))+'</details><details><summary>Bank of Canada FX averages · '+status("boc")+'</summary><p class="small">'+esc(b?.asOf??"No observations")+' · official daily averages and same-date derived crosses, not broker close. '+href("boc")+'</p>'+(b?table(["Date","USD/CAD","JPY/CAD","EUR/CAD","USD/JPY","EUR/USD"],b.rows.slice(-5).reverse().map(r=>[esc(r.date),n(r.usdCad),n(r.jpyCad),n(r.eurCad),n(r.usdJpy),n(r.eurUsd)])):empty("No validated reference rates."))+'</details></div>',"Private research summaries; source dates and acquisition status remain separate.");
}
function officialExtensionsPanel(){
 const p=snapshot.officialExtensions;if(!p)return "";
 const m=p.mof?.value,j=p.jodi?.value,b=p.boe?.value,g=p.gold?.value,s=p.nport?.value,i=p.imfgold?.value;
 const section=(id,title,body)=>'<details><summary>'+esc(title)+' · '+esc(p[id]?.value?.asOf??"Unavailable")+'</summary><p class="small"><a href="'+esc(p[id].sourceUrl)+'" target="_blank" rel="noopener noreferrer">'+esc(p[id].source)+'</a> · '+esc(p[id].attemptStatus??"NOT_RUN")+'</p>'+body+'</details>';
 const countries=j?j.countries.map(c=>{const r=j.rows.filter(x=>x.country===c&&x.period===j.latestPeriod)[0];return [esc(c),...["production","imports","exports","refineryIntake","closingStocks"].map(k=>r?.metrics?.[k]?fmt(r.metrics[k].value)+'<div class="small">Quality '+esc(r.metrics[k].assessment??"unreported")+'</div>':"—")];}):[];
 return card("Official global flows · oil, rates and reserves",'<div class="inside">'+section("mof","Japan weekly securities flows",'<p class="small">100 million JPY · positive = net acquisition · designated major investors only.</p>'+(m?table(["Week end","Foreign equity","Foreign long debt","Foreign short debt","Foreign total","Japan equity","Japan long debt","Japan total"],m.rows.slice(-8).reverse().map(r=>[esc(r.date),fmt(r.foreignEquityNet),fmt(r.foreignLongDebtNet),fmt(r.foreignShortDebtNet),fmt(r.foreignTotalNet),fmt(r.japanEquityNet),fmt(r.japanLongDebtNet),fmt(r.japanTotalNet)])):empty("No validated observation.")))+section("jodi","JODI monthly crude oil",'<p class="small">'+esc(j?.latestPeriod??"No period")+' · flow kb/d · stocks thousand barrels · missing countries not imputed. Source: Joint Organisations Data Initiative (JODI).</p>'+(j?table(["Country","Production","Imports","Exports","Refinery intake","Closing stocks"],countries):empty("No validated observation.")))+section("boe","Bank of England rates",b?table(["Date","Bank Rate %","SONIA %","5Y %","10Y %","20Y %","20Y−5Y pp"],b.rows.slice(-8).reverse().map(r=>[esc(r.date),fmt(r.bankRate),fmt(r.sonia),fmt(r.gilt5),fmt(r.gilt10),fmt(r.gilt20),fmt(r.spread20_5)])):empty("No validated observation."))+section("gold","US Treasury-owned physical gold",'<p class="small">US only; no inference about worldwide official gold demand.</p>'+(g?table(["Month end","Fine troy ounces","Metric tonnes"],g.rows.slice(-6).reverse().map(r=>[esc(r.date),fmt(r.fineTroyOunces),fmt(r.tonnes)])):empty("No complete reserve month.")))+section("imfgold","IMF physical gold reserves",'<p class="small">Reported volumes, not inferred central-bank purchases. Each country has its own latest month; missing periods and countries are not filled.</p>'+(i?table(["Country","Latest month","Tonnes","Monthly change (t)"],i.countries.map(c=>{const x=i.rows.find(r=>r.country===c),r=x?.rows?.at(-1);return [esc(c),esc(x?.asOf??"Unavailable"),fmt(r?.tonnes??null),fmt(r?.monthlyTonnesChange??null)];})):empty("No validated IMF gold observations.")))+section("nport","SEC quarterly N-PORT archive catalog",'<p class="small">Archive discovery only. Holdings not loaded into the market cache.</p>'+(s?table(["Archive","Official ZIP"],s.rows.slice().reverse().map(r=>[esc(r.quarter),'<a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Download from SEC</a>'])):empty("No verified archive catalog.")))+'</div>',"Dated source observations; no synthetic live quotes or portfolio signals.");
}
function officialPanel(){const o=snapshot.official;return officialExtensionsPanel()+publicOpportunityPanel()+card("Futures positioning · CFTC",o?.positioning?.length?table(["Market","Report date","Noncommercial net","Weekly change","Net / OI","52-report percentile"],o.positioning.map(p=>[esc(p.market),esc(p.date),fmt(p.net),fmt(p.weeklyNetChange),pct(p.netPctOI),p.percentile===null?"—":fmt(p.percentile)+"%"])):empty("No validated positioning reports."),"Legacy futures-only noncommercial category; not hedge-fund-only positions. Latest report is a dated snapshot, not live positioning.")+card("Official source changes",o?.changes?.length?table(["Source","Last content change","Last successful check"],o.changes.map(c=>[esc(c.id),esc(c.changedAt),esc(c.checkedAt)])):empty("No official source cache connected."));}
// Prediction/compute intelligence: bounded projections from existing research bodies.
// No browser provider calls, extra database writes, or portfolio/bias mutations.
const signalPrefix="PARETO_SIGNALS_V1 ";
const signalKinds=new Set(["PREDICTION","GPU","POSITIONING"]);
const sentiPrefix="PARETO_SENTISENSE_V1 ";
function sentiSenseReports(vault){return [...new Map([...(vault?.reports??[]),...(vault?.sentimentReports??[])].filter(r=>r?.marker).map(r=>[r.marker,r])).values()];}
function readSentiSense(reports,session,now=Date.now(),kind=null){
 const today=new Date(now).toISOString().slice(0,10);
 const dateOK=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d&&d<=today;
 const short=(v,n)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
 const list=(Array.isArray(reports)?reports:[]).filter(r=>r?.lane==="INVESTIGATION"&&dateOK(r.report_day)&&short(r.marker,100)).sort((a,b)=>b.report_day.localeCompare(a.report_day)||(Date.parse(b.loggedAt)||0)-(Date.parse(a.loggedAt)||0)||b.marker.localeCompare(a.marker));
 let emptyMarker=null;
 for(const r of list){
  if(!["COMPLETE","PARTIAL","LIMITED","RECOVERED"].includes(r.status)||typeof r.body!=="string"||r.body.length>100000)continue;
  const lines=r.body.split("\n").filter(l=>l.startsWith(sentiPrefix));
  if(!lines.length)continue;
  if(lines.length!==1||lines[0].length>10000)return {rows:[],state:"INVALID",marker:r.marker};
  let p;try{p=JSON.parse(lines[0].slice(sentiPrefix.length));}catch{return {rows:[],state:"INVALID",marker:r.marker};}
  if(p?.version!==1||!Array.isArray(p.rows)||p.rows.length>20)return {rows:[],state:"INVALID",marker:r.marker};
  const seen=new Set(),rows=[];
  for(const x of p.rows){
   if(!x||!["MARKET","SECTOR","TICKER"].includes(x.kind)||!short(x.label,60)||!dateOK(x.asOf)||x.asOf>r.report_day||!["BULLISH","BEARISH","NEUTRAL","MIXED","UNKNOWN"].includes(x.stance)||!short(x.note,300))return {rows:[],state:"INVALID",marker:r.marker};
   if(x.kind==="SECTOR"&&(!["XLB","XLC","XLE","XLF","XLI","XLK","XLP","XLRE","XLU","XLV","XLY"].includes(x.label)||!["HOTTER","COOLER","IN_LINE","UNKNOWN"].includes(x.relativeTone)||x.windowDays!==7))return {rows:[],state:"INVALID",marker:r.marker};
   const key=x.kind+"|"+x.label.toUpperCase();if(seen.has(key))return {rows:[],state:"INVALID",marker:r.marker};seen.add(key);
   rows.push({...x,freshness:!dateOK(session)||x.asOf>session?"SESSION UNMATCHED":x.asOf<session?"OLDER OBSERVATION":"MATCHED SESSION"});
  }
  if(!rows.length){emptyMarker??=r.marker;continue;}
  if(kind&&!rows.some(x=>x.kind===kind))continue;
  return {rows,state:r===list[0]?"DATED":"RETAINED",marker:r.marker,reportDay:r.report_day,emptyMarker};
 }
 return {rows:[],state:emptyMarker?"EMPTY":"UNAVAILABLE",marker:emptyMarker};
}
function sentiSensePanel(compact=false){
 const reports=sentiSenseReports(snapshot.researchVault),p=readSentiSense(reports,snapshot.expectedSession),sectorPacket=readSentiSense(reports,snapshot.expectedSession,Date.now(),"SECTOR");
 const rows=p.rows.filter(x=>x.kind!=="SECTOR").slice(0,compact?6:9);
 const sectors=sectorPacket.rows.filter(x=>x.kind==="SECTOR");
 const sectorTable=sectors.length?'<div class="inside"><h3>Sector narrative vs market</h3><div style="overflow-x:auto"><table><thead><tr><th>Sector</th><th>Relative tone</th><th>Observation</th></tr></thead><tbody>'+sectors.map(x=>'<tr><td><b>'+esc(x.label)+'</b></td><td>'+esc(x.relativeTone.replaceAll("_"," "))+'</td><td>'+esc(x.asOf)+' · '+esc(x.freshness)+'</td></tr>').join("")+'</tbody></table></div><p class="small">Relative news/social tone, not ETF returns or flows. See XL comparison for matched price tests.</p></div>':"";
 const tones={BULLISH:"#39835d",BEARISH:"#b85850",NEUTRAL:"#888",MIXED:"#a47d35",UNKNOWN:"#888"};
 const cards=rows.map(x=>'<article class="ps-card"><div class="small">'+esc(x.kind)+' · '+esc(x.asOf)+' · '+esc(x.freshness)+'</div><h3>'+esc(x.label)+'</h3><div style="border-left:4px solid '+tones[x.stance]+';padding-left:10px"><b>'+esc(x.stance)+'</b></div><p>'+esc(x.note)+'</p></article>').join("");
 const context='<div class="inside"><p class="small">'+esc(p.state)+' · '+p.rows.length+' dated observations'+(p.emptyMarker?' · latest empty delivery; retained earlier evidence':"")+(p.reportDay?' · research '+esc(p.reportDay):"")+' · <a href="https://sentisense.ai/" target="_blank" rel="noopener noreferrer">SentiSense</a> '+(p.marker?btn("Source report","report",p.marker):"")+'</p></div>';
 const adanos=snapshot.marketAccess==="CONNECTED"&&snapshot.privateMarket?snapshot.adanosSentiment:null;
 const social=(adanos?.rows??[]).filter(x=>Number.isFinite(x.expiresAt)&&x.expiresAt>Date.now());
 const overlay=adanos?'<div class="inside"><h3>Adanos · cross-platform context</h3><p class="small">Owner-only · UTC inclusive source windows, not exchange-session-aligned. Buzz is attention, not trading volume or positioning.</p>'+(social.length?'<div data-adanos-table style="overflow-x:auto"><table><thead><tr><th>Asset / source</th><th>Window UTC</th><th>Buzz / trend</th><th>Mentions</th><th>Net bullish</th></tr></thead><tbody>'+social.slice(0,compact?6:20).map(x=>'<tr data-adanos-expiry="'+esc(x.expiresAt)+'"><td><b>'+esc(x.symbol)+'</b> · '+esc(x.source)+'</td><td>'+esc(x.from)+' – '+esc(x.to)+'</td><td>'+esc(x.buzz)+' / '+esc(x.trend)+'</td><td>'+esc(x.mentions)+'</td><td>'+esc((x.bullishPct-x.bearishPct>0?"+":"")+(x.bullishPct-x.bearishPct).toFixed(1))+' pp</td></tr>').join("")+'</tbody></table></div><p data-adanos-empty hidden>No recent eligible Adanos observations.</p><p class="small">Net bullish = bullish minus bearish share; not the provider sentiment score. Cross-source overlap is not independent evidence.</p>':empty("No recent eligible Adanos observations."))+'</div>':snapshot.marketAccess==="CONNECTED"&&snapshot.privateMarket?'<div class="inside"><p class="small">Adanos: awaiting authorized private snapshot. No public feed or automatic score changes.</p></div>':"";
 return card("Sentiment intelligence",context+(rows.length?'<div class="ps-grid">'+cards+'</div>':empty("Awaiting a delivered sentiment report. Check Data Health for packet and delivery diagnostics."))+sectorTable+overlay,"Qualitative research context, not live quotes or trade signals. Observation and report dates differ; older evidence cannot confirm the current session. No sentiment-only rank uplift.");
}
function sentiSenseHealth(){
 const reports=sentiSenseReports(snapshot.researchVault).filter(r=>r.lane==="INVESTIGATION");
 const p=readSentiSense(reports,snapshot.expectedSession),sectorPacket=readSentiSense(reports,snapshot.expectedSession,Date.now(),"SECTOR");
 const packets=reports.filter(r=>typeof r.body==="string"&&r.body.split("\n").some(l=>l.startsWith(sentiPrefix))).length;
 const state=p.state==="INVALID"?"Packet rejected":p.state==="UNAVAILABLE"?(packets?"No eligible packet":"Awaiting delivered SentiSense packet"):p.rows.length?(p.emptyMarker?"Retained after empty delivery":"Parsed"):"Empty packet";
 return card("SentiSense · delivery diagnostics",'<div class="inside"><p><b>'+esc(state)+'</b> · '+p.rows.length+' admitted observations</p><p class="small">'+reports.length+' loaded Investigation reports · '+packets+' packet-bearing reports · '+sectorPacket.rows.filter(r=>r.kind==='SECTOR').length+'/11 sector observations · dedicated reader '+esc(snapshot.delivery?.['sentiment-reports']?.state??'UNAVAILABLE')+' · '+(p.reportDay?'Latest packet research date '+esc(p.reportDay):'No admitted packet date')+'</p><p class="small">The panel reads delivered research, not the provider directly. Missing packets do not establish failed authentication. Review source observation dates separately.</p>'+(p.marker?btn("Source report","report",p.marker):"")+'</div>');
}
function signalBody(body){return typeof body==="string"?body.split("\n").filter(l=>!l.startsWith(signalPrefix)&&!l.startsWith(sentiPrefix)).join("\n"):"";}
function readResearchSignals(reports,now=Date.now()){
 const groups=new Map();let rejected=0;
 const short=(x,n)=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
 const numeric=(x,lo,hi)=>typeof x==="number"&&Number.isFinite(x)&&x>=lo&&x<=hi;
 const opt=(x,lo,hi)=>x===null||numeric(x,lo,hi);
 const stamp=x=>{if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x))return NaN;const t=Date.parse(x),canonical=x.includes(".")?x:x.slice(0,-1)+".000Z";return Number.isFinite(t)&&new Date(t).toISOString()===canonical?t:NaN;};
 const source=(x,kind)=>{if(!short(x,600))return false;try{const u=new URL(x);if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash)return false;return kind==="GPU"?["ornn.com","data.ornn.com","www.ornn.com"].includes(u.hostname):["polymarket.com","www.polymarket.com"].includes(u.hostname)&&(/^\/(?:event|market)\//.test(u.pathname)||u.pathname==="/tech/compute");}catch{return false;}};
 if(!Array.isArray(reports)||!Number.isFinite(now))return {rows:[],rejected:0,conflicts:0};
 for(const r of reports.slice(0,25)){
  if(!r||!["MACRO","AI16"].includes(r.lane)||!["COMPLETE","PARTIAL","LIMITED","RECOVERED"].includes(r.status)||!short(r.marker,100)||typeof r.body!=="string"||r.body.length>100000)continue;
  const lines=r.body.split("\n").filter(l=>l.startsWith(signalPrefix));
  if(!lines.length)continue;
  if(lines.length!==1||lines[0].length>18000){rejected++;continue;}
  let packet;try{packet=JSON.parse(lines[0].slice(signalPrefix.length));}catch{rejected++;continue;}
  if(packet?.version!==1||!Array.isArray(packet.rows)||packet.rows.length>16){rejected++;continue;}
  const duplicateKeys=new Set(),local=new Set();for(const x of packet.rows){const k=x?.kind+"|"+x?.id;if(local.has(k))duplicateKeys.add(k);local.add(k);}
  for(const x of packet.rows){
   const t=stamp(x?.asOf),kind=x?.kind;
   const laneOK=kind==="GPU"?r.lane==="AI16":kind==="PREDICTION"||kind==="POSITIONING";
   if(!x||!signalKinds.has(kind)||!laneOK||!short(x.id,160)||!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(x.id)||!short(x.label,240)||!short(x.note,600)||!source(x.sourceUrl,kind)||!Number.isFinite(t)||t>now||now-t>14*86400000){rejected++;continue;}
   const k=kind+"|"+x.id;
   if(duplicateKeys.has(k)){rejected++;continue;}
   const base={kind,id:x.id,label:x.label,note:x.note,sourceUrl:x.sourceUrl,asOf:x.asOf,marker:r.marker};
   let row;
   if(kind==="PREDICTION"){
    const end=stamp(x.deadline);
    if(!numeric(x.value,0,100)||!opt(x.change24h,-100,100)||!opt(x.change7d,-100,100)||!opt(x.volumeUsd,0,1e12)||!opt(x.liquidityUsd,0,1e12)||!opt(x.spreadPp,0,100)||!["MID","LAST"].includes(x.quoteType)||!Number.isFinite(end)||end<=t||!short(x.resolution,600)){rejected++;continue;}
    row={...base,value:x.value,change24h:x.change24h,change7d:x.change7d,volumeUsd:x.volumeUsd,liquidityUsd:x.liquidityUsd,spreadPp:x.spreadPp,quoteType:x.quoteType,deadline:x.deadline,resolution:x.resolution};
   }else if(kind==="GPU"){
    if(!["H100","H200","B200","B300"].includes(x.id)||!numeric(x.value,0.000001,10000)||!opt(x.change24h,-100,10000)||!opt(x.change7d,-100,10000)||!opt(x.change30d,-100,10000)||x.unit!=="USD/GPU-hour"||!short(x.observedOn,10)||!/^\d{4}-\d{2}-\d{2}$/.test(x.observedOn)||!Number.isFinite(Date.parse(x.observedOn))||new Date(Date.parse(x.observedOn)).toISOString().slice(0,10)!==x.observedOn||Date.parse(x.observedOn)>t){rejected++;continue;}
    row={...base,value:x.value,change24h:x.change24h,change7d:x.change7d,change30d:x.change30d,unit:x.unit,observedOn:x.observedOn};
   }else{
    if(x.metric!=="EXECUTED_NOTIONAL_USD"||!numeric(x.value,0.01,1e12)||!["YES","NO","MIXED"].includes(x.side)||!short(x.market,240)){rejected++;continue;}
    row={...base,value:x.value,metric:x.metric,side:x.side,market:x.market};
   }
   const v=groups.get(k)??[];v.push(row);groups.set(k,v);
  }
 }
 const rows=[];let conflicts=0;
 for(const v of groups.values()){
  v.sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf)||a.marker.localeCompare(b.marker));
  const a=v[0],sig=x=>{const {marker,...rest}=x;return JSON.stringify(rest);};
  if(v.some(x=>x.asOf===a.asOf&&sig(x)!==sig(a))){conflicts++;continue;}
  const age=now-Date.parse(a.asOf),observationAge=a.kind==="GPU"?now-Date.parse(a.observedOn):age;
  const state=a.kind==="PREDICTION"&&Date.parse(a.deadline)<=now?"EXPIRED":Math.max(age,observationAge)>48*3600000?"STALE":"DATED";
  rows.push({...a,state});
 }
 return {rows:rows.sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf)||a.id.localeCompare(b.id)),rejected,conflicts};
}
function researchSignalPanel(kind,compact=false){
 const title={PREDICTION:"Prediction markets",GPU:"AI compute economics",POSITIONING:"Positioning intelligence"}[kind];
 const {rows,rejected,conflicts}=readResearchSignals(snapshot.researchVault?.reports);
 const data=rows.filter(x=>x.kind===kind).slice(0,compact?3:12);
 const foot=kind==="PREDICTION"?"Probability is market pricing, not a calibrated forecast. Changes are percentage points; expired markets are historical.":kind==="GPU"?"Ornn executed-rental index, USD per GPU-hour; changes are percent, not probability. Capture date and benchmark date are distinct.":"Public executed trades, aggregate only. Not holdings, verified skill, or evidence of informed trading.";
 const source=x=>'<div class="small">'+esc(x.asOf)+' · '+esc(x.state)+' · <a href="'+esc(x.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Original source</a> · '+btn("Read source report","report",x.marker)+'</div>';
 const delta=(v,unit)=>v===null?"—":(v>0?"+":"")+fmt(v)+unit;
 const detail=x=>'<details><summary>Research context</summary><p>'+esc(x.note)+'</p>'+(x.resolution?'<p><b>Resolution:</b> '+esc(x.resolution)+' · '+esc(x.deadline)+'</p>':"")+'</details>';
 const probability=x=>'<svg viewBox="0 0 100 5" role="img" aria-label="'+esc(fmt(x.value)+" percent Yes")+'" width="100%" height="10"><rect width="100" height="5" rx="2.5" fill="currentColor" opacity=".12"/><rect width="'+x.value+'" height="5" rx="2.5" fill="currentColor" opacity=".8"/></svg>';
 const cards=data.map(x=>'<article class="ps-card"><div class="small">'+esc(x.kind==="GPU"?x.id:x.kind==="PREDICTION"?x.quoteType:x.side)+'</div><h3>'+esc(x.label)+'</h3><div class="condition-number">'+(kind==="PREDICTION"?fmt(x.value)+"%": "$"+fmt(x.value))+'</div>'+(kind==="PREDICTION"?probability(x)+'<p>24h '+delta(x.change24h," pp")+' · 7d '+delta(x.change7d," pp")+'</p><p class="small">Liquidity '+(x.liquidityUsd===null?"—":"$"+fmt(x.liquidityUsd))+' · Volume '+(x.volumeUsd===null?"—":"$"+fmt(x.volumeUsd))+' · Spread '+delta(x.spreadPp," pp")+'</p>':kind==="GPU"?'<p>24h '+delta(x.change24h,"%")+' · 7d '+delta(x.change7d,"%")+' · 30d '+delta(x.change30d,"%")+'</p><p class="small">Benchmark '+esc(x.observedOn)+' · USD/GPU-hour</p>':'<p>'+esc(x.side)+' · '+esc(x.market)+'</p>')+source(x)+detail(x)+'</article>').join("");
 return card(title,data.length?'<div class="ps-grid">'+cards+'</div>':empty("No qualified source-dated observations in the loaded research reports. Unavailable is not zero or unchanged."),foot+(rejected||conflicts?" Reader withheld "+rejected+" invalid observations / packets and "+conflicts+" conflicting latest records.":""));
}

function watchPosition(r,f,n){
 if(!readyVisualRow(r))return "Unavailable";
 const b=band(r,f,n);
 if(!displayBandValid(b)||b.warmup!=="READY"||b.upper<=b.ema)return "Short history";
 const z=(r.price-b.ema)/(b.upper-b.ema);
 const label=(z>0?"+":"")+z.toFixed(2)+"σ";
 return '<button class="button" data-band="'+esc(r.symbol+"|"+f+"|"+n)+'">'+label+'</button><div class="small">'+(Math.abs(z)>1?(z>0?"Above":"Below")+" band":'<meter min="-1" max="1" value="'+z+'" aria-label="Position within band"></meter>')+'</div>';
}
function rateWatch(){
 const metrics=snapshot.macro?.metrics??[],get=id=>metrics.find(x=>x.id===id);
 const valid=m=>Number.isFinite(m?.value)&&m.unit==="percent"&&m.date&&m.date<=snapshot.expectedSession;
 const signed=x=>Number.isFinite(x)?(x>0?"+":"")+x.toFixed(1):"—";
 return focusedYieldPanel(snapshot)+
 card("US nominal and real yields",table(["Series","Yield","1D bp","5D bp","As of","Coverage"],["US02Y","US05Y_NOMINAL","US10Y","US20Y","US30Y","US10Y_REAL"].map(id=>{const m=get(id);return valid(m)?[esc(m.label),m.value.toFixed(2)+"%",signed(m.change1),signed(m.change5),esc(m.date),esc(m.status)]:[id,"—","—","—","—","Unavailable"]})))+
 card("Dollar confirmation",table(["Instrument","20D","50D","20W","50W"],["DXY","UUP"].map(id=>[id,...["D","W"].flatMap(f=>[20,50].map(n=>watchPosition(snapshot.rows?.find(r=>r.symbol===id),f,n)))])),"UUP is a proxy. Weekly bands use the latest close.");
}
function usEconomicWatch(){
 const metrics=snapshot.macro?.metrics??[], groups=[
 ["Employment",["US_PAYROLLS","US_UNEMPLOYMENT","US_JOB_OPENINGS","US_HIRES","US_SEPARATIONS","US_INITIAL_CLAIMS","US_CONTINUING_CLAIMS","US_WAGE_GROWTH"]],
 ["Inflation",["US_CPI_YOY","US_CORE_CPI_YOY","US_PCE_YOY","US_CORE_PCE_YOY","US_PPI_MOM","US10Y_BREAKEVEN"]],
 ["Growth",["US_ISM_MFG","US_ISM_SERVICES","US_PHILLY_ORDERS","US_REAL_RETAIL_YOY","US_IPI_YOY","US_HOUSING_STARTS_YOY","US_REAL_GDP","US_BUILDING_PERMITS"]],
 ["Corporate health",["US_CORE_CAPGOODS_YOY","US_DALLAS_SERVICES_REVENUE","US_CORPORATE_PROFITS","US_EARNINGS_REVISIONS","US_PROFIT_MARGIN"]],
 ["Financial conditions",["US_HY_OAS","US_IG_OAS","US10Y_REAL","US_CI_LOANS_YOY","US_LENDING_STANDARDS","US_SOFR_IORB"]]];
 const labels={US_INITIAL_CLAIMS:"Initial claims",US_CONTINUING_CLAIMS:"Continuing claims",US_WAGE_GROWTH:"Wage growth",US_REAL_GDP:"Real GDP growth",US_BUILDING_PERMITS:"Building permits",US_CORPORATE_PROFITS:"Corporate profits",US_EARNINGS_REVISIONS:"Earnings revisions",US_PROFIT_MARGIN:"Profit margins",US_IG_OAS:"Investment-grade OAS",US_LENDING_STANDARDS:"Bank lending standards",US_SOFR_IORB:"SOFR minus IORB"};
 const body=groups.map(([name,ids])=>{const rows=ids.map(id=>{const m=metrics.find(x=>x.id===id);return [esc(m?.label??labels[id]??id),Number.isFinite(m?.value)?esc(m.value.toLocaleString("en-US",{maximumFractionDigits:3})+" "+(m.unit==="percent"?"%":m.unit??"")):"—",esc(m?.date??"—"),esc(m?.status??"NOT CONNECTED")];});const count=ids.filter(id=>{const m=metrics.find(x=>x.id===id);return Number.isFinite(m?.value)&&!String(m.status).includes("STALE");}).length;return '<details class="inside"><summary>'+esc(name)+' · '+count+'/'+ids.length+' available and not flagged stale</summary>'+table(["Indicator","Latest","Observation date","Coverage"],rows)+'</details>';}).join("");
 return card("US Economic Watch",body,"Five-pillar evidence from existing stored metrics. Observation dates are not release dates. Missing series are explicit; no new requests on page load. Corporate capex and services revenue are proxies, not earnings revisions.");
}
function watchDesk(){
 const feed=selectedCalendar("Auto");
 const events=(feed?.events??snapshot.calendar?.events??[]).filter(e=>Math.abs(Date.parse(e.scheduledAt)-Date.now())<604800000).sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
 return regimeDimensionsPanel(snapshot)+focusedYieldPanel(snapshot)+overviewEvidenceGroup("Economic releases · ±7 days",card("Upcoming and recent releases",events.length?calendarRows(events):'<div class="inside">No dated events available</div>',esc(feed?.provider??"Official releases")+" · Provider surprises are indicative until matched to a frozen forecast."))+usEconomicWatch()+overviewEvidenceGroup("Economic release and trend evidence",officialReleasePanel(snapshot)+macroReleaseGroups(snapshot.macro.metrics))+deskBrief([["MACRO","MacroPulse"]],"Economic trends and confirmation");
}
const macroTabs=["Conditions","Economic Watch","System liquidity","Financial stress","Asset impact","Expectations","Regime timeline"];
let macroView="Conditions";
function macroChange(m,v){
 if(!Number.isFinite(v)||m.status==="STALE_OR_LAGGED"||m.status==="UNAVAILABLE")return "—";
 const unit=m.changeUnit==="bps"?"bp":m.changeUnit;
 if(!unit)return "—";
 return '<span class="'+tone(v)+'">'+(v>0?"+":"")+fmt(v)+' '+esc(unit)+'</span>';
}
function macroCoverage(m){
 const current=m.filter(x=>Number.isFinite(x.value)&&x.status!=="STALE_OR_LAGGED"&&x.status!=="UNAVAILABLE").length;
 const lagged=m.filter(x=>Number.isFinite(x.value)&&x.status==="STALE_OR_LAGGED").length;
 return {current,lagged,missing:m.length-current-lagged};
}
function macroAssetImpact(){
 const rows=snapshot.biases.map(b=>{
  const short=b.horizons.find(h=>h.id==="SHORT"),a=short?.assessment,r=short?compassReview(b,short):null;
  const current=short?.status==="CURRENT"&&a;
  const activeReview=r&&!r.due;
  const thesis=activeReview?r.thesis:current?a.thesis:"No current source-qualified assessment.";
  const state=activeReview?"Research · "+r.stance.replaceAll("_"," "):current?"Approved · "+a.direction.replaceAll("_"," "):"Not currently assessed";
  const counter=activeReview?r.countercase:current?a.countercase:null;
  const next=activeReview?r.trigger:current?a.reviewTrigger:null;
  return '<article class="story-row"><div class="ps-top"><b>'+esc(b.label)+'</b><span class="tag">'+esc(state)+'</span></div><p>'+esc(thesis)+'</p>'+(counter?'<p><b>Countercase:</b> '+esc(counter)+'</p>':"")+(next?'<p><b>Next test:</b> '+esc(next)+'</p>':"")+'<div class="small">'+esc(activeReview?r.asOf:current?a.asOf:"—")+(activeReview?" · qualitative research, not approved bias":"")+'</div><details><summary>Driver checklist (not findings)</summary><p>'+esc(b.drivers.join(" · "))+'</p></details>'+btn("All horizons and evidence","bias",b.id)+(activeReview?reportLink(r):"")+'</article>';
 });
 return card("Asset implications · short-term research",rows.length?'<div class="inside">'+rows.join("")+'</div>':empty("No asset assessments supplied."),"Dated conditional research and approved assessments are distinct. Missing or expired judgments are not neutral scores. The available compass universe is shown; other sector and asset assessments require qualified records.");
}
function macroReleaseGroups(metrics){
 const groups=[
  ["Policy and liquidity",x=>["FED_UPPER","ECB_DEPOSIT","BOJ_POLICY","FED_ASSETS","US_TGA","US_RESERVES","US_RRP","US_M2_YOY"].includes(x.id)],
  ["Inflation",x=>/CPI|PCE|HICP|PPI/.test(x.id)&&!x.id.startsWith("MY_")],
  ["Labour, growth and credit demand",x=>/^US_(PAYROLLS|UNEMPLOYMENT|JOB_OPENINGS|HIRES|SEPARATIONS|ISM_|IPI_|CAPACITY_|REAL_RETAIL|CORE_CAPGOODS|CI_LOANS|HOUSING_STARTS)/.test(x.id)],
  ["Physical energy",x=>x.id.startsWith("EIA_")||["WTI_SPOT","BRENT_SPOT"].includes(x.id)],
  ["Malaysia",x=>x.id.startsWith("MY_")],
  ["International government yields",x=>["DE02Y","JP02Y"].includes(x.id)]
 ];
 return card("Other macro drivers",'<div class="inside">'+groups.map(([label,test])=>{const rows=metrics.filter(test),c=macroCoverage(rows);if(!rows.length)return "";return '<details class="story-row"><summary><b>'+esc(label)+'</b> · '+c.current+'/'+rows.length+' latest · '+c.lagged+' lagged · '+c.missing+' unavailable</summary>'+table(["Indicator","Value","Observation date","Status"],rows.map(x=>[btn(x.label,"macro",x.id),macroValue(x),esc(x.date??"—"),esc(x.status.replaceAll("_"," "))]))+'</details>';}).join("")+'</div>',"Release dates and observation periods may differ. Expand a driver or open its source drawer for details.");
}
function macroReceiptPanel(){
 const r=snapshot.officialReceipt;if(!r||!Array.isArray(r.results))return "";
 const problems=r.results.filter(x=>!["CACHED","UPDATED","UNCHANGED"].includes(x.status));
 return card("Official-source acquisition",'<div class="inside"><p class="small">Last receipt '+esc(r.asOf??"—")+' · '+r.results.length+' source checks · '+problems.length+' exceptions</p>'+(problems.length?'<details><summary>Inspect source exceptions</summary>'+table(["Source","Outcome","Reason"],problems.map(x=>[esc(x.id),esc(x.status),esc(x.reason??"—")]))+'</details>':empty("No exceptions in this receipt."))+'</div>',"A successful check may return the same observation; an access or rights exception must not be interpreted as a market signal.");
}
/* Credit watch v1: source links and matched grouped price proxies, not OAS. */
function creditWatchModel(s){
 const session=s?.expectedSession,b=s?.bulkMarket;
 const rows=Array.isArray(b?.rows)&&b.session===session&&typeof session==="string"?b.rows:[];
 const pairs=[["HYG","LQD","High yield / investment grade"],["HYG","IEI","High yield / 3–7Y Treasury"],["HYG","IEF","High yield / 7–10Y Treasury"]];
 const valid=r=>!!r&&typeof session==="string"&&r.session===session&&r.status==="COMPLETED_CLOSE"&&Number.isFinite(r.close)&&r.close>0;
 return pairs.map(([a,z,label])=>{
  const x=rows.find(r=>r.symbol===a),y=rows.find(r=>r.symbol===z),ready=valid(x)&&valid(y);
  const returns=Object.fromEntries([1,3,5].map(n=>{
   const l=x?.returns?.[n],r=y?.returns?.[n];
   return [n,ready&&Number.isFinite(l)&&Number.isFinite(r)&&l>-100&&r>-100?100*((1+l/100)/(1+r/100)-1):null];
  }));
  return {a,b:z,label,session:ready?session:null,ratio:ready?x.close/y.close:null,returns,state:!ready||returns[5]===null?"UNAVAILABLE":returns[5]>0?"RISING":returns[5]<0?"FALLING":"FLAT"};
 });
}
function creditWatchPanel(s){
 const model=creditWatchModel(s),series=[["High yield","BAMLH0A0HYM2"],["CCC and lower","BAMLH0A3HYC"],["Investment grade","BAMLC0A0CM"],["BBB","BAMLC0A4CBBB"]];
 const link=(label,url)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
 const chart=(a,b)=>link(a+"/"+b,"https://www.tradingview.com/chart/?symbol="+encodeURIComponent("AMEX:"+a+"/AMEX:"+b));
 const direct=table(["Actual OAS","FRED / TradingView symbol","Coverage"],series.map(([label,id])=>[esc(label),link("FRED:"+id,"https://fred.stlouisfed.org/series/"+id),"Source link · not ingested (rights pending)"]));
 const proxy=table(["Price ratio proxy","1D","3D","5D","Session","Direction (5D)"],model.map(r=>[chart(r.a,r.b),pct(r.returns[1]),pct(r.returns[3]),pct(r.returns[5]),esc(r.session??"—"),esc(r.state)]));
 return card("Credit spreads & risk appetite",'<div class="inside"><p><b>Actual credit spreads</b> · widening means higher risk compensation. Narrowing supports recovery; CCC widening alone suggests weaker-borrower stress.</p>'+direct+'<p class="small">ICE data rights restrict systematic ingestion and numeric republication. Open the original series for dated values; missing is not stable.</p><h3>Matched completed-session ETF ratios</h3>'+proxy+'<p class="small">Rising ratios generally support credit risk appetite; falling ratios challenge it. Exact ratio returns, not subtraction of price returns or OAS. Unadjusted prices, duration and distributions can distort comparisons. 20-session change is not available from this grouped window. '+(s?.bulkMarket?.session===s?.expectedSession?'Completed session '+esc(s.expectedSession)+'.':'Current grouped evidence unavailable; sign in for authorized market coverage if applicable.')+'</p><p>Cross-check '+link("VIX","https://www.tradingview.com/symbols/CBOE-VIX/")+', '+link("MOVE","https://www.tradingview.com/symbols/TVC-MOVE/")+', Treasury yields, RSP/SPY and SMH/QQQ before confirming the recovery.</p></div>',"Daily OAS source links and market-price proxies; no composite risk score.");
}
/* End credit watch v1 */
function systemLiquidityPanel(s,compact=false){
 const m=s?.publicResearch?s.ownerSystemLiquidity:s?.macro?.liquidity,latest=m?.latest;
 const n=x=>Number.isFinite(x)?(x<0?"−":x>0?"+":"")+Math.abs(x).toFixed(2)+"B":"—",level=x=>Number.isFinite(x)?"$"+x.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+"B":"—";
 if(!latest||m.basis!=="WEDNESDAY_MIXED_BASIS_USD_BN")return card("US system liquidity",empty("No matched weekly observations available. Owner access and an official refresh may be required."));
 const a=m.changes??{},stale=Date.now()-Date.parse(latest.date)>9*86400000;
 const direction=stale?"Prior observation · check due":!a.w4?"Four-week change unavailable":a.w4.net>0?"Liquidity expanding (4W)":a.w4.net<0?"Liquidity contracting (4W)":"Liquidity flat (4W)";
 const source=m.sources?.find(x=>x.ticker==="RRPONTSYD"),res=m.sources?.find(x=>x.ticker==="WRESBAL");
 const rows=[["Fed assets",latest.assets,"assets","WALCL"],["TGA (subtract)",latest.tga,"tga","WTREGEN"],["Overnight RRP (subtract)",latest.rrp,"rrp","RRPONTSYD"],["Net liquidity proxy",latest.net,"net",null],["Bank reserves (cross-check)",latest.reserves,"reserves","WRESBAL"]];
 const trend=Array.isArray(m.history)?m.history.slice(-26):[],ys=trend.map(x=>x.net),lo=Math.min(...ys),hi=Math.max(...ys);
 const chart=trend.length>=2?'<svg viewBox="0 0 420 100" width="100%" role="img" aria-label="Weekly net liquidity trend"><polyline fill="none" stroke="currentColor" stroke-width="2" points="'+trend.map((x,i)=>(10+400*i/(trend.length-1))+','+(85-70*(x.net-lo)/Math.max(hi-lo,1))).join(" ")+'"/></svg><p class="small">'+esc(trend[0].date)+' → '+esc(latest.date)+' · '+esc(level(lo))+' – '+esc(level(hi))+'</p>':"";
 const detail=table(["Component / source","Level USD bn","1W contribution","4W contribution","13W contribution"],rows.map(([label,v,k,t])=>[(t?'<a href="https://fred.stlouisfed.org/series/'+t+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':esc(label)),esc(level(v)),esc(n(a.w1?.[k])),esc(n(a.w4?.[k])),esc(n(a.w13?.[k]))]));
 const sourceDates=(m.sources??[]).map(x=>esc(x.ticker)+' '+esc(x.date??"missing")+' (checked '+esc(x.observedAt??"unknown")+')').join(" · ");
 return card("US system liquidity",'<div class="inside"><div class="eyebrow">'+esc(direction)+'</div><h3>'+esc(level(latest.net))+'</h3><p>1W <b>'+esc(n(a.w1?.net))+'</b> · 4W <b>'+esc(n(a.w4?.net))+'</b> · 13W <b>'+esc(n(a.w13?.net))+'</b></p><p class="small">Matched week '+esc(latest.date)+' · reserves 4W '+esc(n(a.w4?.reserves))+'</p>'+(compact?'<details><summary>Drivers & source dates</summary>'+detail+'<p class="small">'+sourceDates+'</p></details>':chart+detail+'<p class="small">'+sourceDates+'</p>')+'<p>Daily RRP: '+esc(level(source?.value))+' ('+esc(source?.date??"missing")+') · latest reserves: '+esc(level(res?.value))+' ('+esc(res?.date??"missing")+')</p><p class="small">WALCL minus WTREGEN minus RRPONTSYD, same Wednesday observation date. WALCL and RRP are point levels; TGA and reserves are weekly averages. Signed contributions show proxy impact, not cash flowing into equities. Bank reserves are a separate cross-check; no forecast or score.</p></div>');
}
// Six distinct evidence families. Do not count each rate, ETF proxy or
// company metric as an independent vote. Unknown is not neutral.
function regimeDimensions(s,now=Date.now()){
 const metrics=Array.isArray(s?.macro?.metrics)?s.macro.metrics:[],session=s?.expectedSession,day=86400000;
 const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d&&Date.parse(d)<=now;
 const metric=id=>{const rows=metrics.filter(m=>m.id===id);return rows.length===1?rows[0]:null;};
 const current=m=>!!m&&Number.isFinite(m.value)&&validDate(m.date)&&["LATEST_AVAILABLE","LATEST_RELEASE","LATEST_REPORTED_POLICY","LATEST_PUBLISHED_OBSERVATION"].includes(m.status);
 const n=(v,d=2)=>Number.isFinite(v)?(v>0?"+":"")+v.toFixed(d):"—";
 const result=(id,label,state,evidence,next,route)=>({id,label,state,evidence,next,route});
 const agree=values=>values.every(v=>v>0)?"IMPROVING":values.every(v=>v<0)?"DETERIORATING":"MIXED / FLAT";
 const l=s?.publicResearch?(s.privateMarket?s.ownerSystemLiquidity:null):s?.macro?.liquidity;
 const w=l?.changes?.w4,week=l?.latest?.date;
 const liquidity=l?.basis==="WEDNESDAY_MIXED_BASIS_USD_BN"&&validDate(week)&&now-Date.parse(week)<=9*day&&validDate(w?.from)&&Date.parse(week)-Date.parse(w.from)===28*day&&Number.isFinite(w.net);
 const pmi=["US_ISM_MFG","US_ISM_SERVICES"].map(metric),pmiReady=pmi.every(m=>current(m)&&m.unit==="index"&&m.value>=0&&m.value<=100)&&pmi[0].date===pmi[1].date;
 const regional=[["US_PHILLY_FUTURE_ORDERS","Philly future orders"],["US_DALLAS_SERVICES_FUTURE_REVENUE","Dallas future services revenue"]].map(([id,label])=>({m:metric(id),label})).filter(({m})=>current(m)&&m.unit==="index"&&m.value>=-100&&m.value<=100);
 const regionalContext=regional.length?" Regional forward-demand context: "+regional.map(({m,label})=>label+" "+n(m.value,1)+" ("+m.date+")").join("; ")+". Zero neutral; regional levels only, not national PMI or an acceleration signal.":" Regional forward-demand readings also unavailable.";
 const releases=Array.isArray(s?.macro?.cpiReleases)?s.macro.cpiReleases:[];
 const eligible=releases.filter(r=>r?.basis==="DATED_BLS_RELEASE_ARCHIVE"&&validDate(r.ref)&&r.ref.endsWith("-01")&&validDate(r.releaseDate)&&Number.isFinite(Date.parse(r.observedAt))&&Date.parse(r.observedAt)<=now&&Number.isFinite(r.headlineMoM)&&Number.isFinite(r.coreMoM)).sort((a,b)=>a.ref.localeCompare(b.ref));
 const last=eligible.at(-1),prev=eligible.at(-2),prior=last?new Date(Date.parse(last.ref)):null;if(prior)prior.setUTCMonth(prior.getUTCMonth()-1);
 const inflation=!!last&&!!prev&&eligible.filter(r=>r.ref===last.ref).length===1&&eligible.filter(r=>r.ref===prev.ref).length===1&&prev.ref===prior.toISOString().slice(0,10)&&now-Date.parse(last.releaseDate)<=40*day;
 const credit=["US_HY_OAS","US_CCC_OAS","US10Y_REAL"].map(metric);
 const creditReady=!!session&&credit.every(m=>current(m)&&m.date===session&&m.changeUnit==="bps"&&Number.isFinite(m.change5));
 const mood=paretoMarketMood(s),marketReady=mood.coverage===4&&mood.session===session;
 const transition=marketReady?currentBulkMoodTransition(s):null;
 const moodState=mood.label==="Risk-on leaning"?"ON":mood.label==="Risk-off leaning"?"OFF":mood.label==="Mixed / transitional"?"MIXED":null;
 const trans=transition&&transition.date===session&&transition.state===moodState?transition.transition:null;
 const structureState=!marketReady?"INSUFFICIENT EVIDENCE":["OFF_TO_MIXED","MIXED_TO_ON","OFF_TO_ON"].includes(trans)?"IMPROVING":["ON_TO_MIXED","MIXED_TO_OFF","ON_TO_OFF"].includes(trans)?"DETERIORATING":mood.label==="Mixed / transitional"?"MIXED / FLAT":"CURRENT CONDITIONS ONLY";
 const companies=s?.fundamentals?.coverage?.withMetrics;
 return [
 result("liquidity","Liquidity",liquidity?agree([w.net]):"INSUFFICIENT EVIDENCE",liquidity?"Four-week net liquidity proxy "+n(w.net)+" USD bn · "+week:"Matched current four-week liquidity comparison unavailable.","Confirm with reserves and funding markets; this is a mixed-basis proxy, not investable cash.","System liquidity"),
 result("growth","Growth",pmiReady?pmi.every(m=>m.value>50)?"EXPANSION · LEVEL ONLY":pmi.every(m=>m.value<50)?"CONTRACTION · LEVEL ONLY":"MIXED / FLAT":"INSUFFICIENT EVIDENCE",pmiReady?"Manufacturing "+pmi[0].value.toFixed(1)+" / services "+pmi[1].value.toFixed(1)+" · "+pmi[0].date:"Matched national manufacturing and services PMI unavailable."+regionalContext,"Check changes in new orders, payrolls and consumption; PMI levels alone do not establish acceleration.","growth"),
 result("inflation","Inflation",inflation?agree([prev.headlineMoM-last.headlineMoM,prev.coreMoM-last.coreMoM]):"INSUFFICIENT EVIDENCE",last?"Official CPI MoM: headline "+n(last.headlineMoM,1)+"%, core "+n(last.coreMoM,1)+"% · "+last.ref+(inflation?" vs "+prev.ref:"; exact prior archive not current or unavailable"):"No verified dated CPI archive loaded.","Compare consecutive official SA releases, PCE and expectations. Cooling inflation is not automatically a growth tailwind.","inflation"),
 result("financial","Financial conditions",creditReady?agree(credit.map(m=>-m.change5)):"INSUFFICIENT EVIDENCE",creditReady?"5D HY "+n(credit[0].change5,1)+" bp · CCC "+n(credit[1].change5,1)+" bp · real 10Y "+n(credit[2].change5,1)+" bp · "+session:"Direct credit and real-yield changes are not jointly current; ETF ratios are separate proxies.","Distinguish stress-driven falling yields from policy relief. Confirm USD, credit and participation.","Financial stress"),
 result("structure","Market structure",structureState,marketReady?mood.label+" · "+session+(trans?" · "+trans.replaceAll("_"," "):" · no verified transition"):"Current matched participation, equity, leadership and credit-proxy groups incomplete.","Require native trend and actual constituent breadth for structural confirmation; ETF participation is a proxy.","structure"),
 result("valuation","Valuation and earnings","INSUFFICIENT EVIDENCE",Number.isSafeInteger(companies)?companies+" companies with sourced metrics; no comparable aggregate revisions or valuation trend.":"No comparable aggregate earnings and valuation evidence.","Review issuer guidance, FCF, ROIC versus WACC and financing obligations; coverage counts are not earnings growth.","fundamentals")
 ];
}
function regimeDimensionsPanel(s){
 const all=regimeDimensions(s),by=id=>all.find(r=>r.id===id);
 const r=[by("growth"),by("inflation"),{...by("financial"),label:"Monetary conditions",evidence:by("financial").evidence+" "+by("liquidity").evidence,next:by("financial").next}, {...by("structure"),label:"Risk appetite"}];
 const stateTone=v=>v.includes("INSUFFICIENT")?"regime-unavailable":v.includes("DETERIORATING")||v.includes("CONTRACTION")?"down":v.includes("IMPROVING")||v.includes("EXPANSION")?"up":"regime-neutral";
 const dims=r.map(x=>'<article class="condition-visual-card"><div class="condition-visual-head"><b>'+esc(x.label)+'</b><b class="'+stateTone(x.state)+'">'+esc(x.state)+'</b></div><p>'+esc(x.evidence)+'</p><details><summary>Next test</summary><p>'+esc(x.next)+'</p></details></article>').join("");
 const biases=[["XAUUSD","Gold"],["SPX","S&P 500"],["DXY","US Dollar"],["WTI","Crude oil"]].map(([id,label])=>{
  const b=(s.biases??[]).find(x=>x.id===id),h=b?.horizons?.find(x=>x.id==="SHORT");
  const a=h?.status==="CURRENT"?h.assessment:null,review=b&&h?compassReview(b,h):null;
  const active=review&&!review.due?review:null,d=active?.stance??a?.direction??"UNAVAILABLE";
  const cls=d.includes("BULLISH")?"up":d.includes("BEARISH")?"down":d==="NEUTRAL"?"regime-neutral":"regime-unavailable";
  return '<article class="condition-visual-card"><div class="condition-visual-head"><b>'+esc(label)+'</b><b class="'+cls+'">'+esc(d.replaceAll("_"," "))+'</b></div><p>'+esc(active?.thesis??a?.thesis??"No current source-qualified assessment.")+'</p><span class="small">'+esc(active?"Research view · "+active.asOf:a?"Approved · "+a.asOf:"Awaiting evidence")+'</span></article>';
 }).join("");
 return card("Regime compass",'<div class="inside"><div class="condition-visual-grid">'+dims+'</div><h3>Asset bias · 1–5 days</h3><div class="condition-visual-grid">'+biases+'</div><p class="small">Green: improving / bullish; red: deteriorating / bearish; unconfirmed or mixed readings are not trade signals.</p></div>',"Dated independent evidence; no unsupported mechanical trade calls.");
}
function focusedYieldPanel(s){
 const defs=[["EURUSD","DE","US"],["GBPUSD","GB","US"],["AUDUSD","AU","US"],["NZDUSD","NZ","US"],["USDJPY","US","JP"],["USDCHF","US","CH"],["USDCAD","US","CA"]];
 const metrics=s.macro?.metrics??[],values=s.macro?.yieldDifferentials??[];
 const rows=defs.flatMap(([pair,base,quote])=>[2,10].map(tenor=>{
  const d=values.find(x=>x.pair===pair&&x.tenor===tenor);
  const fallback=tenor===2?metrics.find(m=>m.id===(pair==="EURUSD"?"US_DE_2Y":pair==="USDJPY"?"US_JP_2Y":"")):null;
  const spread=Number.isFinite(d?.spread)?d.spread:Number.isFinite(fallback?.value)?fallback.value*100*(pair==="EURUSD"?-1:1):null;
  const date=d?.asOf??fallback?.date??"—",status=d?.status??(fallback?.value!=null?fallback.status:"UNAVAILABLE");
  const band=k=>{const b=d?.bands?.[k];if(!b||!["ABOVE","BELOW","INSIDE"].includes(b.position)||status!=="CURRENT")return '<span class="small">—</span>';
   return '<b class="'+(b.position==="ABOVE"?"up":b.position==="BELOW"?"down":"regime-neutral")+'">'+esc(b.position)+'</b>';};
  return [esc(pair),esc(base+" "+tenor+"Y − "+quote+" "+tenor+"Y"),Number.isFinite(spread)?esc((spread>0?"+":"")+spread.toFixed(1)+" bp"):"—",esc(date),esc(String(status).replaceAll("_"," ")),...["20D","50D","20W","50W"].map(band)];
 }));
 return card("FX yield differentials",table(["Pair","Base − quote","Spread","As of","Status","20D","50D","20W","50W"],rows),"Matched sovereign observations in basis points. Germany proxies EUR. Green above +1 SD / red below −1 SD; within band is neutral. A dash means no confirmed band, not neutral. No carry or directional trade signal is inferred from spread level alone.");
}
function macroDimensionMetrics(metrics,ids){
 return table(["Indicator","Value","Observation date","Status"],ids.map(id=>{const x=metrics.find(m=>m.id===id);return x?[btn(x.label,"macro",x.id),macroValue(x),esc(x.date??"—"),esc(x.status.replaceAll("_"," "))]:[esc(id),"—","—","Unavailable"];}));
}
function officialReleasePanel(s){
 const r=s.macro?.cpiReleases?.at(-1),p=s.macro?.fedPolicyDecision;
 const fields=r?[["Headline CPI MoM (SA)",r.headlineMoM],["Core CPI MoM (SA)",r.coreMoM],["Headline CPI YoY (NSA)",r.headlineYoY],["Core CPI YoY (NSA)",r.coreYoY]]:[];
 return card("Official release evidence",'<div class="inside">'+(p?'<p><b>Fed target range:</b> '+fmt(p.lower)+'–'+fmt(p.upper)+'% · announced '+esc(p.announcementDate)+' · effective '+esc(p.effectiveDate)+' · '+esc(p.basisStatus??"Unknown")+'</p><p class="small">Observed by '+esc(p.observedAt)+'</p>': '<p>Verified policy directive not loaded.</p>')+(r?'<p><b>CPI reference month '+esc(r.ref)+'</b> · released '+esc(r.releaseDate)+' · observed by '+esc(r.observedAt)+'</p>'+table(["Official published measure","Value"],fields.map(([k,v])=>[esc(k),Number.isFinite(v)?fmt(v)+"%":"—"])):empty("No verified dated CPI archive loaded."))+btn("Release details","page","calendar")+'</div>',"Official release values are separate from calculated current-vintage data; no inferred first-print clock or consensus.");
}
function macroPriorityGaps(m){
 const ids=["US_CORE_PCE_MOM","US_CORE_PCE_YOY","US_PAYROLLS","US_UNEMPLOYMENT","US_ISM_MFG","US_ISM_SERVICES","US_JOB_OPENINGS","US_HIRES","US_SEPARATIONS","US10Y_REAL"];
 const rows=ids.map(id=>({id,x:m.find(v=>v.id===id)}));
 const unresolved=rows.filter(({x})=>!x||!Number.isFinite(x.value)||["STALE_OR_LAGGED","UNAVAILABLE"].includes(x.status));
 return card("Priority macro coverage",'<div class="inside"><p><b>'+ (rows.length-unresolved.length)+' / '+rows.length+' priority series available</b> · '+unresolved.length+' missing or lagged</p>'+(unresolved.length?'<details><summary>Show unresolved inputs</summary>'+table(["Series","Last reading","Observation","State"],unresolved.map(({id,x})=>[esc(x?.label??id),x?macroValue(x):"—",esc(x?.date??"—"),esc(x?.status??"UNAVAILABLE")]))+'</details>':"")+'</div>',"Availability only; no assumption that all series should update daily.");
}
function macroPage(){
 const m=snapshot.macro.metrics,c=macroCoverage(m);
 const tabs='<div class="toolbar" aria-label="Market Conditions views">'+macroTabs.map(t=>btn(t,"macroview",t,t===macroView)).join("")+'</div>';
 if(macroView==="Economic Watch")return tabs+watchDesk();
 if(macroView==="System liquidity")return tabs+systemLiquidityPanel(snapshot)+financialStressPanel(snapshot)+creditWatchPanel(snapshot);
 if(macroView==="Financial stress")return tabs+financialStressPanel(snapshot)+creditWatchPanel(snapshot);
 if(macroView==="Asset impact")return tabs+ratesTransmissionPanel(m)+realRateRegimePanel(snapshot)+realYieldCurveEducation(m)+macroAssetImpact()+regimePanel(true);
 if(macroView==="Expectations")return tabs+researchSignalPanel("PREDICTION")+preEventResearchPanel()+card("Economic releases and consensus",'<div class="inside"><p>Compare original releases, dated forecasts and revisions in the calendar. Prediction-market prices are not the same as economist consensus or a rates-futures-implied path.</p>'+btn("Open economic calendar","page","calendar")+'</div>')+deskBrief([["MACRO","Latest macro research"]],"Macro research briefing");
 if(macroView==="Regime timeline")return tabs+regimePanel(true)+thesisHistoryChanges()+historicalThesisPanel()+card("Thesis research",'<div class="inside">'+btn("Open full thesis monitor","page","thesis-monitor")+'</div>',"Upstream history is not a frozen Pareto regime edition. No measured historical regime series is inferred.");
 const coverage=card("Macro coverage",'<div class="inside"><div class="regime-counts"><span>'+c.current+' latest for source cadence</span><span>'+c.lagged+' stale or lagged</span><span>'+c.missing+' unavailable</span></div><p class="small">'+m.length+' indicators · dates are observation dates, not live quotes.</p></div>');
 const full=card("Measured macro conditions",'<div class="inside"><details><summary>Full current comparison table · '+m.length+' indicators</summary>'+table(["Indicator","Value","1D","3D","5D","Date","Status"],m.map(x=>[btn(x.label,"macro",x.id),macroValue(x),macroChange(x,x.change1),macroChange(x,x.change3),macroChange(x,x.change5),esc(x.date??"—"),esc(x.status.replaceAll("_"," "))]))+'</details></div>',snapshot.macro.note);
 const caveat=card("Inflation comparison caveat",'<div class="inside"><p>October 2026 US CPI YoY is unavailable because October 2025 comparison data are missing. <a href="https://www.bls.gov/cpi/notices/2026/12m-changes-202610.htm" target="_blank" rel="noopener noreferrer">BLS notice</a>. MoM is a separate measure.</p></div>');
 return regimeDimensionsPanel(snapshot)+focusedYieldPanel(snapshot)+tabs+deskBrief([["INVESTIGATION","Decision context"],["MACRO","Latest macro research"]],"Market regime briefing")+ratesTransmissionPanel(m)+creditWatchPanel(snapshot)+regimePanel(false)+officialReleasePanel(snapshot)+macroPriorityGaps(m)+coverage+
 overviewEvidenceGroup("Liquidity evidence",systemLiquidityPanel(snapshot))+
 overviewEvidenceGroup("Growth evidence",macroDimensionMetrics(m,["US_ISM_MFG","US_ISM_SERVICES","US_PAYROLLS","US_UNEMPLOYMENT","US_JOB_OPENINGS","US_HIRES","US_SEPARATIONS","US_IPI_YOY","US_REAL_RETAIL_YOY","US_CORE_CAPGOODS_YOY"])+card("Regional forward-demand surveys",'<div class="inside"><p>Philadelphia manufacturing new orders and Dallas services revenue: current and future diffusion indices. Zero is neutral, not 50. These are separate regional measures, not national PMI substitutes or a composite score. ISM data remains subject to source permission.</p></div>'+macroDimensionMetrics(m,["US_PHILLY_ORDERS","US_PHILLY_FUTURE_ORDERS","US_DALLAS_SERVICES_REVENUE","US_DALLAS_SERVICES_FUTURE_REVENUE"]),"Monthly observations; no first-print timestamp inferred."))+
 overviewEvidenceGroup("Inflation evidence",macroDimensionMetrics(m,["US_CPI_MOM","US_CORE_CPI_MOM","US_CPI_YOY","US_CORE_CPI_YOY","US_PCE_MOM","US_CORE_PCE_MOM","US_PCE_YOY","US_CORE_PCE_YOY","US_PPI_MOM","US10Y_BREAKEVEN"])+caveat)+
 overviewEvidenceGroup("Financial conditions evidence",creditWatchPanel(snapshot)+financialStressPanel(snapshot)+ratesTransmissionPanel(m)+realRateRegimePanel(snapshot)+realYieldCurveEducation(m)+macroVisualGroups(m))+
 overviewEvidenceGroup("Market structure evidence",paretoMarketMoodPanel(snapshot)+marketBreadthPanel(snapshot)+sectorComparison(true)+pageLink("EMA scanner","ema-scanner")+pageLink("Divergences","divergences"))+
 overviewEvidenceGroup("Valuation and earnings evidence",earningsQualityPanel(snapshot)+capitalHurdlePanel(snapshot)+pageLink("Fundamentals","fundamentals")+pageLink("Power Stack","power-stack"))+
 overviewEvidenceGroup("Additional releases and source receipts",macroReleaseGroups(m)+full+macroReceiptPanel()+officialPanel()+sentiSensePanel());
}
let calendarView="This week",calendarImpact="High + medium",calendarRegion="All",calendarZone="MYT",calendarFeed="Auto";
const calendarZones={MYT:"Asia/Kuala_Lumpur",ET:"America/New_York",UK:"Europe/London"};
const calendarRegions=["All","US","EU","JP","UK","CN","AU","CA","NZ","MY","CH","DE","FR","HK","SG","IN","KR","BR","MX","ZA","TR","NO","SE","GLOBAL"];
function eventValue(v,unit){return !v?"—":fmt(v.value)+(unit==="percent"?"%":unit==="thousands"?"k":unit==="bps"?" bp":"");}
function eventTime(e){if(e.timeMode==="date_only")return e.scheduledAt.slice(0,10)+" · Time unconfirmed";return new Date(e.scheduledAt).toLocaleString("en-GB",{timeZone:calendarZones[calendarZone],weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" "+calendarZone;}
function calendarDay(stamp,zone=calendarZone){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:calendarZones[zone],year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(stamp)).map(p=>[p.type,p.value]));return p.year+"-"+p.month+"-"+p.day;}
function calendarWindow(now=Date.now(),view=calendarView){
 const day=calendarDay(now),d=new Date(day+"T00:00:00Z"),monday=new Date(+d-((d.getUTCDay()+6)%7)*86400000),start=monday.toISOString().slice(0,10),end=new Date(+monday+7*86400000).toISOString().slice(0,10);
 // Sunday is a planning day: next Monday–Sunday by default.
 const next=d.getUTCDay()===0;
 return view==="Today"?[day,day]:view==="This week"?next?[end,new Date(+monday+14*86400000-86400000).toISOString().slice(0,10)]:[start,new Date(+monday+6*86400000).toISOString().slice(0,10)]:view==="Next 7 days"?[day,new Date(+d+6*86400000).toISOString().slice(0,10)]:null;
}
function calendarState(e,now=Date.now()){if(e.timeMode==="date_only")return "DATE_ONLY";if(e.providerValues)return Date.parse(e.scheduledAt)>now?"UPCOMING":e.providerValues.actual?"OBSERVED":"AWAITING_ACTUAL";return e.firstActual?"RELEASED":Date.parse(e.scheduledAt)>now?"UPCOMING":e.metricReadings?.some(r=>r.releaseValue||r.latest)?"OBSERVED":"AWAITING_ACTUAL";}
function calendarBasis(v,fallback){return v?.basis==="DATED_BLS_RELEASE_ARCHIVE"?"Official archived release":v?.basis==="OFFICIAL_DECISION_OBSERVED_BY"?"Official decision · observed by":v?.basis==="DATE_VINTAGE"?"Release-day vintage":fallback;}
function calendarObserved(v,unit,label){return v?eventValue(v,unit)+'<div class="small">'+esc(label)+(v.vintageDate?' · '+esc(v.vintageDate):'')+'</div>':"—";}
function providerRows(events){return table([calendarZone,"Impact","Release","Region","Prior","Forecast","Actual (reported)","Surprise (reported)","Status"],events.map(e=>{const v=e.providerValues;return [esc(eventTime(e)),esc(e.importance),btn(e.title,"event",e.id)+'<div class="small">'+esc(e.period)+' · '+esc(e.providerConfidence.replaceAll("_"," "))+(e.providerStatus==="tentative"?" · tentative":"")+'</div>',esc(e.region),esc(v.previous??"—")+(v.revisedPrior!=null?'<div class="small">Revised: '+esc(v.revisedPrior)+'</div>':""),esc(v.forecast??"—"),esc(v.actual??"—")+(v.actualRetained?' <span class="small">retained</span>':""),v.surprise?fmt(v.surprise.value)+esc(v.surprise.unit):"—",esc(calendarState(e).replaceAll("_"," "))];}));}
function calendarRows(events){if(events.length&&events.every(e=>e.providerValues))return providerRows(events);return table([calendarZone,"Impact","Release","Region","Prior","Forecast","Actual / latest","Surprise","Status"],events.map(e=>[esc(eventTime(e)), '<span class="tag '+(e.importance==="HIGH"?"calendar-high":"")+'">'+esc(e.importance)+'</span>',btn(e.title,"event",e.id)+'<div class="small">'+esc(e.period)+(e.metricReadings?.length?" · "+esc(e.metricReadings[0].label):"")+(e.scheduleBasis==="DATED_OFFICIAL_BOOTSTRAP"?" · dated schedule":"")+'</div>',esc(e.region),e.previous?eventValue(e.previous,e.unit):calendarObserved(e.metricReadings?.[0]?.priorVintage??e.metricReadings?.[0]?.priorLatest,e.metricReadings?.[0]?.unit,e.metricReadings?.[0]?.priorVintage?"Pre-release vintage":"Latest vintage"),eventValue(e.forecast,e.unit),e.firstActual?eventValue(e.firstActual,e.unit):calendarObserved(e.metricReadings?.[0]?.releaseValue??e.metricReadings?.[0]?.latest,e.metricReadings?.[0]?.unit,calendarBasis(e.metricReadings?.[0]?.releaseValue??e.metricReadings?.[0]?.latest,e.metricReadings?.[0]?.releaseValue?"Release-day vintage":"Latest vintage")),e.surprise==null?"—":fmt(e.surprise)+(e.unit==="percent"?" pp":e.unit==="thousands"?"k":""),esc(calendarState(e).replaceAll("_"," "))]));}
function selectedCalendar(feed=calendarFeed){
 const smt=snapshot.providerCalendar,bq=snapshot.biquoteCalendar,available=p=>p?.events?.length>0;
 if(feed==="Official releases")return null;
 if(feed==="ShowMyTrades")return available(smt)?{...smt,provider:"ShowMyTrades"}:null;
 if(feed==="Biquote")return available(bq)?{...bq,provider:"Biquote"}:null;
 const order=calendarView==="Released"||calendarView==="Awaiting actual"?[[bq,"Biquote"],[smt,"ShowMyTrades"]]:[[smt,"ShowMyTrades"],[bq,"Biquote"]];
 const p=order.find(([x])=>available(x)&&x.status==="READABLE")??order.find(([x])=>available(x));
 return p?{...p[0],provider:p[1]}:null;
}
function calendarPreview(){const p=selectedCalendar("Auto"),events=(p?.events??snapshot.calendar?.events??[]).filter(e=>calendarState(e)==="UPCOMING"&&e.importance==="HIGH").sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt)).slice(0,5);return card("Next catalysts",events.length?calendarRows(events):empty("No upcoming release data supplied."),(p?p.provider+" · "+p.status:"Official schedule")+" · source-specific estimates, not averaged.",btn("Full calendar","page","calendar"));}
function preEventResearchPanel(){
 const items=snapshot.calendarPreparation??[];
 if(!items.length)return "";
 const outcome=e=>{
  const o=e.outcome;if(!o)return '<p class="small">'+(Date.parse(e.scheduledAt)>Date.now()?"Awaiting scheduled release.":"Outcome review unavailable; no reaction inferred.")+'</p>';
  const rows=o.reactions??[];
  return '<div class="story-row"><h3>What actually happened</h3><p class="small">Official first release · '+esc(o.releasedAt)+' · reviewed '+esc(o.asOf)+'</p><p>'+esc(o.actual)+'</p><p><b>Research comparison · '+esc(o.judgment.toLowerCase())+':</b> '+esc(o.interpretation)+'</p>'+(rows.length?table(["Instrument","Window","Reported matched change","Basis"],rows.map(r=>[esc(r.instrument),esc(r.window.replaceAll("_"," ")),esc(fmt(r.change)+(r.unit==="percent"?"%":" bp")),'<div>'+esc(r.basis)+'</div><div class="small">'+esc(r.windowStart)+' → '+esc(r.windowEnd)+'</div><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.source)+'</a>'])):empty("No qualified matched reaction observations."))+'<p class="small">Windows without any admitted observation: '+esc(o.missingWindows.join(", ")||"None; instrument coverage may still be partial")+'</p><details><summary>Countercase, limitations and next test</summary><p>'+esc(o.countercase)+'</p><p>'+esc(o.limitations)+'</p><p>'+esc(o.nextTest)+'</p><p><a href="'+esc(o.releaseUrl)+'" target="_blank" rel="noopener noreferrer">Original official release</a></p>'+reportLink({marker:o.marker})+'</details></div>';
 };
 return card("Pre-event research and outcomes",'<div class="inside">'+items.map(e=>'<article class="story-row"><div class="ps-top"><b>'+esc(e.title)+'</b><span class="tag">'+esc(e.outcome?"Outcome reviewed":Date.parse(e.scheduledAt)>Date.now()?"Before decision":"Outcome review required")+'</span></div><p class="small">'+esc(new Date(e.scheduledAt).toLocaleString("en-MY",{timeZone:"Asia/Kuala_Lumpur"}))+' MYT · research frozen '+esc(e.preparedAt)+' · '+esc(Math.floor(e.leadHours))+' hours before the displayed official schedule</p><p><b>Expectation:</b> '+esc(e.expectation)+'</p><p>'+esc(e.setup)+'</p><p><b>Conditional interpretation:</b> '+esc(e.conditionalView)+'</p><p><b>Next test:</b> '+esc(e.nextTest)+'</p><details><summary>Frozen preparation, countercase and evidence</summary><p>'+esc(e.countercase)+'</p><p>'+esc(e.limitations)+'</p><p class="small">'+esc(e.storyTitle)+'</p><p><a href="'+esc(e.scheduleUrl)+'" target="_blank" rel="noopener noreferrer">Official schedule</a></p>'+reportLink({marker:e.marker})+e.earlierMarkers.map(marker=>'<p>'+reportLink({marker})+'</p>').join("")+'</details>'+outcome(e)+'</article>').join("")+'</div>',"Frozen conditional research and separately dated analyst outcome reviews. Reported matched observations do not establish causality or forecast accuracy; missing windows remain unknown.");
}
function calendarPage(){
 const views=["This week","Today","Next 7 days","Upcoming","Released","Awaiting actual"];
 const bars='<div class="toolbar">'+views.map(k=>btn(k,"calendarview",k,k===calendarView)).join("")+'</div>';

 const provider=selectedCalendar(),market=!!provider;const all=market?provider.events:snapshot.calendar?.events??[],range=calendarWindow(),items=all.filter(e=>{
 const day=e.timeMode==="date_only"?e.scheduledAt.slice(0,10):calendarDay(e.scheduledAt),state=calendarState(e);
 return (calendarRegion==="All"||e.region===calendarRegion)&&(calendarImpact==="All impact"||calendarImpact==="High only"&&e.importance==="HIGH"||calendarImpact==="High + medium"&&e.importance!=="LOW")&&(!search||(e.title+" "+e.region+" "+e.period).toLowerCase().includes(search.toLowerCase()))&&(range?day>=range[0]&&day<=range[1]:calendarView==="Upcoming"?state==="UPCOMING":calendarView==="Released"?["RELEASED","OBSERVED"].includes(state):state==="AWAITING_ACTUAL");}).sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
 const grouped=new Map();for(const e of items){const day=e.timeMode==="date_only"?e.scheduledAt.slice(0,10):calendarDay(e.scheduledAt);if(!grouped.has(day))grouped.set(day,[]);grouped.get(day).push(e);}
 const checked=all.map(e=>e.scheduleCheckedAt).filter(Boolean).sort().at(-1);
 return preEventResearchPanel()+'<div class="toolbar">'+["Auto","ShowMyTrades","Biquote","Official releases"].map(k=>btn(k,"calendarfeed",k,k===calendarFeed)).join("")+'</div>'+card("Calendar source",'<div class="inside"><p>'+(market?'<a href="'+(provider.provider==="Biquote"?"https://api.biquote.io/":"https://showmytrades.com/tools/economic-calendar")+'" target="_blank" rel="noopener noreferrer">Calendar by '+esc(provider.provider)+'</a> · '+esc(provider.status)+' · '+(provider.provider==="Biquote"?"retrieved":"source time")+' '+esc(provider.asOf??"unknown")+' · provider-reported figures, not verified first prints. '+(provider.provider==="Biquote"?"Rolling past and future 14-day window; date-only events have no verified clock.":"Next 14 days and previous six hours; retained past observations may be shown.")+' Switch source to compare differing estimates.':'Official agency schedules and FRED/ALFRED observations.'+(calendarFeed!=="Official releases"?' Selected market provider unavailable; showing official fallback.':""))+'</p></div>')+bars+'<div class="toolbar">'+["High + medium","High only","All impact"].map(k=>btn(k,"calendarimpact",k,k===calendarImpact)).join("")+'</div><div class="toolbar">'+calendarRegions.map(k=>btn(k,"calendarregion",k,k===calendarRegion)).join("")+'</div><div class="toolbar">'+Object.keys(calendarZones).map(k=>btn(k,"calendarzone",k,k===calendarZone)).join("")+'</div>'+card("Economic calendar · "+items.length+" events",'<div class="inside"><p>'+esc(range?range[0]+" – "+range[1]:calendarView)+' · '+esc(calendarZone)+' · last source check '+esc(checked??"unavailable")+'</p><p class="small">Official schedule coverage is partial. Missing forecast or actual means unavailable, never zero. A dated ALFRED value is not a verified first print. Sunday defaults to the coming trading week. <a href="https://www.tradingview.com/economic-calendar/" target="_blank" rel="noopener noreferrer">External global calendar</a></p></div>')+(items.length?[...grouped].map(([day,rows])=>card(day,calendarRows(rows))).join(""):card("No matched records",empty("No verified events in this view. Expand filters or check official source schedules; this is not proof that no events are scheduled.")));
}
function calendarDetail(id){const e=[...(snapshot.providerCalendar?.events??[]),...(snapshot.biquoteCalendar?.events??[]),...(snapshot.calendar?.events??[])].find(x=>x.id===id);if(!e)return;if(e.providerValues){const v=e.providerValues;detail(e.title,card("Provider release record",'<div class="inside"><p>'+esc(eventTime(e))+' · '+esc(e.period)+' · '+esc(e.providerConfidence)+'</p><p><a href="'+(e.providerName==="Biquote"?"https://api.biquote.io/":"https://showmytrades.com/tools/economic-calendar")+'" target="_blank" rel="noopener noreferrer">Economic calendar by '+esc(e.providerName??"ShowMyTrades")+'</a> · captured '+esc(e.scheduleCheckedAt)+'</p>'+[["Previous (reported)",v.previous],["Previous captured before release",v.priorBeforeRelease],["Revised previous (if observed)",v.revisedPrior],["Provider forecast",v.forecast],["Forecast captured before release",v.capturedForecast??(v.forecastBasis==="PRE_RELEASE_OBSERVED"?v.forecast:null)],["Actual (provider reported, not first-print verified)",v.actual]].map(([name,x])=>'<p><b>'+esc(name)+'</b> · '+esc(x??"—")+'</p>').join("")+'</div>'));return;}const readings=e.metricReadings??[];const v=(x,unit)=>x?eventValue(x,unit)+'<div class="small">'+esc(x.vintageDate??x.referenceDate??"")+' · <a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.source??"Source")+'</a></div>':"—";detail(e.title,card("Release record",'<div class="inside"><p>'+esc(eventTime(e))+' · '+esc(e.period)+' · '+esc(e.importance)+'</p><p><a href="'+esc(e.scheduleUrl)+'" target="_blank" rel="noopener noreferrer">Official release schedule</a> · checked '+esc(e.scheduleCheckedAt)+'</p>'+[["Prior",e.previous],["Pre-release consensus",e.forecast],["Verified first actual",e.firstActual],["Latest verified revision",e.latestActual]].map(([name,x])=>'<p><b>'+name+'</b> · '+v(x,e.unit)+'</p>').join("")+'</div>')+(readings.length?card("Official observations and date vintages",table(["Metric","Prior before release","Prior on release date","Official archive / date vintage","Latest observed"],readings.map(r=>[esc(r.label),v(r.priorVintage??r.priorLatest,r.unit),v(r.revisedPrior,r.unit),v(r.releaseValue,r.unit)+(r.releaseValue?'<div class="small">'+esc(calendarBasis(r.releaseValue,"Date vintage"))+'</div>':"")+(r.dateVintage?'<details><summary>Independent date vintage</summary>'+v(r.dateVintage,r.unit)+'</details>':""),v(r.latest,r.unit)+(r.latest?.effectiveDate?'<div class="small">Effective '+esc(r.latest.effectiveDate)+'</div>':"")])),"Official archived releases and policy directives retain their observed-by clocks. ALFRED date vintages are separate, not timestamped original news releases. Consensus remains separate."):""));}

function overview(){return biasCards()+technicalDesk()+macroStrip()+calendarPreview()+'<div class="quotes">'+["SPY","QQQ","RSP","UUP","GLD","HYG"].map(s=>quote(rowFor(s))).join("")+'</div><div class="review"><strong>No frozen research edition connected</strong>'+btn("Workspace","workspace","open")+'</div><section class="card insight"><div class="inside"><div class="eyebrow">Independent research assessment</div><h2>No current assessment available.</h2><p>Market evidence and GPT interpretations remain separate. No synthetic narrative is shown.</p></div></section><div class="grid2">'+card("Sector rotation",table(["Sector","1D","5D"],snapshot.rows.filter(r=>r.group==="Sectors").map(r=>[ticker(r),pct(change(r)),pct(r.returns?.[5])])))+card("Cross-asset divergences",snapshot.radar.leads.length?'<div class="inside">'+snapshot.radar.leads.slice(0,5).map(l=>'<p><b>'+esc(l.title)+'</b><br>'+esc(l.summary)+'</p>').join("")+'</div>':empty("No qualifying matched observations."))+'</div>'+card("Market coverage",'<div class="inside"><span class="price">'+snapshot.coverage.available+' / '+snapshot.coverage.total+'</span><p>Current pilot ETF histories</p><span class="price">'+snapshot.quoteCoverage.available+' / '+snapshot.quoteCoverage.total+'</span><p>Recent / last-session provider quotes</p>'+btn("Data health","page","data-health")+'</div>')}
const later={"market-conditions":["Conditions","Asset impact","Expectations","Regime timeline"],intelligence:["Material events","News","Creator Intelligence","X Wire","Research archive"],fundamentals:["Companies","Industry / AI"],calendar:["Upcoming","Released"],"quant-lab":["Studies","Forward validation"],"power-stack":["Attention","Holdings","Watchlist","History"]};
function researchReviewPanel(kind,compact=false){
 const v=snapshot.researchVault;
 if(!v||!["CONNECTED","PARTIAL"].includes(v.status))return card(kind==="MARKET"?"Market outlook":"Equity research watchlist",empty("Research not connected."));
 const all=(v.reviews??[]).filter(x=>x.kind===kind);
 const stale=Date.now()-Date.parse(snapshot.generatedAt)>86400000;
 const invalid=(v.reports??[]).filter(x=>x.review_validation==="INVALID").length;
 const rows=compact?all.slice(0,4):all;
 return card(kind==="MARKET"?"Market outlook":"Equity research watchlist",
 '<div class="inside">'+
 (rows.length?rows.map(x=>{
  const due=Date.parse(x.reviewBy)<=Date.now(),tech=stale?"Snapshot stale; refresh before technical review":x.technical.label;
  return '<article class="story-row"><div class="ps-top"><div><b>'+esc(x.label)+'</b><div class="small">'+esc(x.horizon)+' · '+esc(x.observation)+'</div></div><span class="tag">'+(due?"REVIEW DUE":esc(x.stance.replaceAll("_"," ")))+'</span></div><p>'+esc(x.thesis)+'</p><details><summary>Countercase, confirmation and source</summary><p><b>Countercase:</b> '+esc(x.countercase)+'</p><p><b>Watch for:</b> '+esc(x.trigger)+'</p><p><b>Limitations:</b> '+esc(x.limitations)+'</p><div class="small">Confidence '+esc(x.confidence)+' · drafted '+esc(x.asOf)+' · review by '+esc(x.reviewBy)+'</div>'+reportLink(x)+'</details><p class="small"><b>Technical context:</b> '+esc(tech)+' · no entry trigger verified</p></article>';
 }).join(""):empty("No qualified review candidates supplied."))+'</div>',
 "Unapproved qualitative research; no probability weights, verified entry triggers, holdings, allocations or orders. Dated outlook coverage is tracked separately.");
}
function reportLink(r){return r.report_url?'<a href="'+esc(r.report_url)+'" target="_blank" rel="noopener noreferrer">Read source report</a>':btn("Read source report","report",r.marker);}
function reportDetail(marker){const r=[...(snapshot.researchVault?.reports??[]),...(snapshot.researchVault?.reviewArchive??[])].find(x=>x.marker===marker);if(r){renderReportDetail(r);return;}if(window.paretoReadReport){window.paretoReadReport(marker).then(x=>{if(x)renderReportDetail(x);else detail("Research source unavailable",empty("Original report could not be read."));}).catch(()=>detail("Research source unavailable",empty("Original report read failed.")));}}
function renderReportDetail(r){detail(r.title,card("Research summary",'<div class="inside"><p class="small">'+esc(r.lane)+' · '+esc(r.report_day)+' · '+esc(r.status)+' · '+(r.body?"Full report":"Summary only")+'</p><p>'+esc(r.summary)+'</p><p><b>Limitations:</b> '+esc(r.limitations)+'</p></div>')+card("Research findings",r.body?'<div class="inside research-body">'+esc(signalBody(r.body))+'</div>':empty("Full report content has not yet been imported. Summary and limitations are available.")),"creator");}
function reportIndex(lanes=null,compact=false){
 const v=snapshot.researchVault;
 if(!v)return card("Research reports",empty("Research archive not connected."));
 if(!["CONNECTED","PARTIAL"].includes(v.status))return card("Research reports",empty("Report index unavailable. Existing market snapshot is unaffected."));
 const rows=v.reports.filter(r=>!lanes||lanes.includes(r.lane)).slice(0,compact?4:25);
 return card(lanes?"Related research reports":"Research archive",rows.length?'<div class="inside">'+rows.map(r=>'<article class="story-row"><div class="small">'+esc(r.report_day)+'</div><h3>'+esc(r.title)+'</h3><p>'+esc(r.summary)+'</p>'+(researchContext(r)?'<p class="small">'+esc(researchContext(r))+'</p>':"")+'<details><summary>Evidence limitations</summary><p>'+esc(r.limitations)+'</p></details>'+reportLink(r)+'</article>').join("")+'</div>':empty("No verified reports have been admitted."),"Dated research from the existing archive; source dates remain unchanged.");
}
function researchVault(){return card("Market compass · independent research",'<div class="inside"><span class="price">'+snapshot.researchCoverage.current+' / 18</span><p>Current horizon assessments. Open any market to inspect source-dated reasons and countercases.</p>'+snapshot.biases.map(b=>btn(b.label,"bias",b.id)).join(" ")+'</div>', "Dated edition reader; source-dated intelligence below.")}
let psView="Attention",psCategory="All";
const psLabel=x=>({CONSIDER_BUY:"Consider buy",CONSIDER_TRIM:"Consider trim",HOLD:"Hold",WAIT:"Wait",UNASSESSED:"Unassessed"}[x]??x);
function psRail(i){
 const v=i.valuation?.status==="CURRENT"?i.valuation:null,p=i.price;
 if(!v||p===null){
  const r=i.market==="US"?rowFor(i.symbol):null,b=r?band(r,"D",50):null;
  if(r?.status==="INDICATIVE"&&r.session===snapshot.expectedSession&&b?.warmup==="READY"&&[r.price,b.lower,b.ema,b.upper].every(Number.isFinite)){
   const pos=r.price>b.upper?"above":r.price<b.lower?"below":"inside";
   return '<div><div class="rail" data-pos="'+pos+'" aria-label="Completed close versus 50 day EMA"><div>Upper <b>'+fmt(b.upper)+'</b></div><div class="marker">50D EMA <b>'+fmt(b.ema)+'</b></div><div>Lower <b>'+fmt(b.lower)+'</b></div></div><p class="small">Close '+fmt(r.price)+' · '+esc(r.session)+' · technical only; valuation pending</p></div>';
  }
  return '<div class="ps-rail-empty">'+(p===null?"No price":"Valuation and ready technical range unavailable")+'</div>';
 }
 const lo=Math.min(v.low,p),hi=Math.max(v.high,p),y=n=>hi===lo?64:12+104*(hi-n)/(hi-lo);
 return '<svg class="ps-rail" viewBox="0 0 140 128" role="img" aria-label="Price relative to valuation range"><rect x="28" y="'+y(v.high)+'" width="14" height="'+Math.max(2,y(v.low)-y(v.high))+'" rx="4" fill="#c8d7c2"/><line x1="35" x2="35" y1="12" y2="116" stroke="#9da89b" stroke-width="1"/>'+[["High",v.high],["Base",v.base],["Low",v.low]].map(([l,n])=>'<line x1="28" x2="47" y1="'+y(n)+'" y2="'+y(n)+'" stroke="#657565"/><text x="51" y="'+(y(n)+4)+'" font-size="9" fill="#44554a">'+esc(l)+" "+fmt(n)+'</text>').join("")+'<circle cx="35" cy="'+y(p)+'" r="5" fill="#253b32" stroke="#fffefa" stroke-width="1.5"/><text x="2" y="'+(Math.max(8,y(p)-7))+'" font-size="9" fill="#253b32">Price</text></svg>';
}
function psCard(i){
 const c=i.consideration?.status==="CURRENT"?i.consideration:null,r=i.market==="US"?rowFor(i.symbol):null;
 return '<article class="ps-card"><div class="ps-top"><div><b>'+esc(i.symbol)+'</b><div class="small">'+esc(i.name)+' · '+esc(i.market)+' · '+esc(i.category)+'</div></div><span class="tag">'+esc(psLabel(i.attention))+'</span></div><div class="ps-values"><div><span class="price">'+(i.price===null?"—":esc(i.currency)+" "+fmt(i.price))+'</span><div class="small">'+esc(i.priceStatus.replaceAll("_"," "))+' · '+esc(i.priceAsOf??"—")+'</div>'+'<span class="'+tone(i.changePct)+'">'+pct(i.changePct)+'</span> <span class="small">1D change</span>'+(i.holding?'<p class="small">Qty '+esc(i.holding.quantity)+' · avg '+fmt(i.holding.averageCost)+'</p><span class="'+tone(i.pnlPct)+'">'+pct(i.pnlPct)+'</span> <span class="small">unrealised P/L</span>':"")+(i.upsidePct!==null?'<p class="small">Base valuation gap '+pct(i.upsidePct)+'</p>':"")+'</div>'+'</div>'+((i.market==="US"?powerDailyVisual(i.symbol):"")||'<div class="vertical-pair"><div class="vertical-empty">Technical levels unavailable</div>'+verticalMomentum(i.momentum?.find(m=>m.frame==="D"),"D")+'</div>')+(i.valuation?.status==="CURRENT"&&Number.isFinite(i.price)?'<details><summary>Valuation range</summary>'+psRail(i)+'</details>':"")+'<details><summary>Conditions &amp; reasoning</summary>'+(c?'<p class="ps-thesis">'+esc(c.thesis)+'</p><div class="small"><b>Watch:</b> '+esc(c.trigger)+'</div>':'<p class="small">No current researched consideration.</p>')+'<div class="vertical-frames">'+["W","M"].map(f=>verticalMomentum(i.momentum?.find(m=>m.frame===f),f)).join("")+'</div></details><div class="toolbar">'+btn("Details","psitem",i.id)+'</div></article>';
}
function historicalPortfolioPanel(){
 const a=snapshot.portfolioArchive;
 if(!a||a.status!=="HISTORICAL")return "";
 const matches=r=>!search||(r.ticker+" "+r.name+" "+r.market).toLowerCase().includes(search.toLowerCase());
 const h=a.holdings.filter(matches),w=a.watchlist.filter(matches);
 const n=x=>Number.isFinite(x)?x.toLocaleString("en-US",{maximumFractionDigits:8}):"—";
 return card("Recorded positions · reconfirm before trading",'<div class="inside"><p><b>'+a.holdings.length+' recorded positions</b> · '+a.watchlist.length+' archived watchlist items</p><p class="small">Research snapshot '+esc(a.asOf)+' · holdings baseline '+esc(a.holdingsAsOf??"unknown")+' · row-level quantity dates below. No verified cash balance or current account NAV.</p></div>'+
 table(["Instrument","Market","Recorded quantity","Average cost","Quantity as of","Status"],h.map(r=>[esc(r.ticker)+"<div class=\"small\">"+esc(r.name)+"</div>",esc(r.market),n(r.quantity),r.averageCost===null?"—":esc(r.currency??"")+" "+n(r.averageCost),esc(r.quantityAsOf??"Unknown"),esc(r.recordStatus==="LAST_REPORTED"?"Last reported · reconfirm":"Unconfirmed")]))+
 '<div class="inside"><details><summary>Historical watchlist · '+w.length+' items · '+esc(a.watchlistAsOf??"date unknown")+'</summary>'+table(["Instrument","Market","Theme"],w.map(r=>[esc(r.ticker)+"<div class=\"small\">"+esc(r.name)+"</div>",esc(r.market),esc(r.theme??"—")]))+'</details>'+ (a.rejected?'<p class="small">'+a.rejected+' malformed archive record(s) excluded.</p>':"")+'</div>',
 "Historical inventory only. Does not populate live holdings, marked value, position sizing, buy/sell decisions or account cash.");
}
function historicalPowerStackReview(){
 const a=snapshot.powerStackReview;
 if(!a||a.status!=="HISTORICAL")return card("Dated Power Stack research",empty("No authorized historical decision review connected."));
 const rows=a.decisionWatch.filter(r=>!search||(r.ticker+" "+r.summary+" "+(r.watch??"")).toLowerCase().includes(search.toLowerCase()));
 return card("Archived Power Stack decision review",'<div class="inside"><p>Historical edition '+esc(a.asOf)+' · '+a.decisionWatch.length+' research items · '+a.history.length+' historical reviews · not current recommendations.</p><p class="small">These are previously recorded research groupings, not approved orders or refreshed entry levels. Personal allocations and actual positions are excluded; dated analyst levels and valuation assumptions are historical. Reassess against current evidence before action.</p></div>'+'<div class="inside">'+["BUY","SELL","CONSIDER"].map(g=>{const items=rows.filter(r=>r.group===g);return items.length?'<details class="story-row"'+(rows.length<=10&&g==="CONSIDER"?" open":"")+'><summary><b>Previously recorded '+esc(g)+'</b> · '+items.length+'</summary><div class="ps-grid">'+items.map(r=>'<article class="ps-card"><div class="ps-top"><b>'+esc(r.ticker)+'</b><span class="small">'+esc(r.asOf)+'</span></div><p>'+esc(r.summary)+'</p>'+archivedWatchVisual(r.ticker)+'<details><summary>Prior review conditions</summary><p>'+esc(r.condition??"Not supplied")+'</p><p>'+esc(r.watch??"Not supplied")+'</p></details></article>').join("")+'</div></details>':"";}).join("")+'</div>'+'<div class="inside"><details><summary>Historical review log · '+a.history.length+'</summary>'+table(["Date","Instrument / topic","Recorded verdict","Reason"],a.history.map(r=>[esc(r.asOf),esc(r.name),esc(r.verdict),esc(r.why)]))+'</details>'+ (a.rejected?'<p class="small">'+a.rejected+' invalid archive entries excluded.</p>':"")+'</div>',"Read-only historical research. No quantities, allocations, scores or current decisions generated.");
}
function powerContinuityPanel(){
 const c=snapshot.powerStackCoverage;if(!c)return "";
 const q=search.toLowerCase(),rows=c.rows.filter(x=>!q||(x.ticker+" "+x.summary).toLowerCase().includes(q));
 const current=rows.filter(x=>x.state==="CURRENT REVIEW"),rest=rows.filter(x=>x.state!=="CURRENT REVIEW");
 const local=rows.filter(x=>x.scope==="MY_REVIEW"),localCurrent=local.filter(x=>x.state==="CURRENT REVIEW").length;
 const item=x=>'<article class="story-row"><div class="ps-top"><b>'+esc(x.ticker)+'</b><span class="tag">'+esc(x.scope==="OUTSIDE_REVIEW_CONTRACT"?"OUTSIDE REVIEW CONTRACT":x.state)+'</span></div><p class="small">Prior group '+esc(x.group)+' · '+esc(x.asOf)+' (historical only)</p><p><b>Prior thesis:</b> '+esc(x.summary)+'</p>'+archivedWatchVisual(x.ticker)+x.reviews.map(r=>'<div class="inside"><p><b>'+esc(r.horizon)+' · '+esc(Date.parse(r.reviewBy)<=Date.now()?"REVIEW DUE":r.stance.replaceAll("_"," "))+'</b></p><p>'+esc(r.thesis)+'</p><p class="small">'+esc(r.observation)+' · assessed '+esc(r.asOf)+'</p><p><b>Next test:</b> '+esc(r.trigger)+'</p><details><summary>Countercase and limitations</summary><p>'+esc(r.countercase)+'</p><p>'+esc(r.limitations)+'</p><p class="small">Review by '+esc(r.reviewBy)+' · '+esc(r.technical?.label??"Technical context unavailable")+'</p>'+reportLink(r)+'</details></div>').join("")+(x.reviews.length?"":'<p><b>Next prior review condition:</b> '+esc(x.condition??"Not supplied")+'</p><p class="small">No new source-qualified assessment. Historical thesis is not a current recommendation.</p>')+'</article>';
 return card("Power Stack · thesis continuity",'<div class="inside">'+(local.length?'<p class="small">Bursa research · '+localCurrent+'/'+local.length+' current · fundamental-only until exact local technical history is available.</p>':"")+current.map(item).join("")+(rest.length?'<details><summary>Older or missing reviews · '+rest.length+'</summary>'+rest.map(item).join("")+'</details>':"")+'</div>',"Actual issuer evidence and explicit review conditions, not renewed allocations or automatic buy/sell signals.");
}
// Explicit WACC sensitivities, never presented as current issuer estimates.
function capitalHurdleModel(roic,incremental,capital,wacc){
 if(!Number.isFinite(wacc)||wacc<0||wacc>100)return {spread:null,incrementalSpread:null,economicProfit:null};
 return {spread:Number.isFinite(roic)?roic-wacc:null,incrementalSpread:Number.isFinite(incremental)?incremental-wacc:null,economicProfit:Number.isFinite(roic)&&Number.isFinite(capital)&&capital>0?(roic-wacc)*capital/100:null};
}
function capitalHurdlePanel(s,onlyId=null){
 const all=s?.fundamentals?.companies??[],companies=all.filter(c=>onlyId?c.id===onlyId:c.theme!=="Banking"),scenarios=[8,10,12];
 const pct=v=>Number.isFinite(v)?fmt(v)+"%":"—",pp=v=>Number.isFinite(v)?fmt(v)+" pp":"—",multiple=v=>Number.isFinite(v)?fmt(v)+"x":"—";
 const estimates=(s?.capitalCost??[]).filter(x=>!onlyId||x.id===onlyId);
 const readiness=estimates.length?table(["Issuer","Nominal 10Y","ERP / date","Beta (252D vs SPY)","Cost of equity","Modeled WACC","Missing inputs"],estimates.map(x=>[esc(x.id),pct(x.riskFree),pct(x.premium)+" · "+esc(x.erpDate??"—"),Number.isFinite(x.beta)?fmt(x.beta):"—",pct(x.costEquity),pct(x.wacc)+(x.wacc!==null?" · "+esc(x.debtBasis??""):""),esc(x.missing.join(" · ")||"None")])):empty("No dated WACC input records yet.");
 const partialRows=estimates.filter(x=>x.capitalProxy).map(x=>{const p=x.capitalProxy,z=x.conditional;return [esc(x.id),fmt(p.value/1e9)+"B · "+esc(p.priceDate),'<a href="'+esc(p.sharesSource)+'" target="_blank" rel="noopener noreferrer">'+esc(p.sharesDate)+'</a>',z?fmt(z.debt/1e9)+"B · "+esc(z.debtBasis)+" · "+esc(z.debtDate):"—",z?pct(z.debtWeight):"—",z?pct(z.low)+"–"+pct(z.high):"—"];});
 const partialTable=partialRows.length?'<div class="inside"><p><b>Partial-capital-structure sensitivity:</b> indicative common equity = reported dated shares × latest verified close, reviewed single-class issuers only (NVDA/MSFT). Assumes unchanged shares and split basis; dated long-term debt excludes unverified short debt/leases. Assumed 1–4 pp debt premium and 21% federal tax. Not observed market capitalization or full issuer WACC.</p></div>'+table(["Issuer","Indicative equity value (USD)","Share-count date","Partial debt basis","Indicative debt weight","Conditional WACC"],partialRows):"";
 const scenarioRows=estimates.flatMap(x=>(x.scenarios??[]).map(z=>[esc(x.id),fmt(z.debtWeight)+"%",pct(z.low)+"–"+pct(z.high)]));
 const scenarioTable=scenarioRows.length?'<div class="inside"><p><b>Issuer-specific sensitivity, not estimated actual WACC:</b> sourced cost of equity, assumed 0/10/25/40% debt weight, nominal Treasury + 1–4 pp hypothetical borrowing premium, and 21% US federal statutory tax assumption (excludes state and other tax effects). These are illustrative stress scenarios, not observed issuer debt costs, credit spreads, or capital weights. <a href="https://www.irs.gov/irm/part21/irm_21-007-004r" target="_blank" rel="noopener noreferrer">Tax reference</a></p></div>'+table(["Issuer","Assumed debt weight","Conditional WACC range"],scenarioRows):"";
 const rows=companies.map(c=>{const m=c.metrics??[],fy=m.filter(x=>x.id==="REVENUE"&&x.basis==="FY").sort((a,b)=>b.period.localeCompare(a.period))[0],get=id=>fy?m.find(x=>x.id===id&&x.basis==="FY"&&x.period===fy.period)?.value:null,r=get("ROIC_PROXY"),inc=get("INCREMENTAL_ROIC_PROXY"),cap=get("INVESTED_CAPITAL_PROXY"),h=scenarios.map(w=>capitalHurdleModel(r,inc,cap,w));
 return [btn(c.name,"company",c.id),esc(fy?.period??"Unavailable"),multiple(get("CAPEX_DA")),pct(get("FCF_OCF")),pct(get("LONG_TERM_DEBT_GROWTH")),pct(get("HISTORICAL_DEBT_COST_PROXY")),pct(r)+" / "+pct(inc),h.map(x=>pp(x.spread)).join(" / "),h.map(x=>pp(x.incrementalSpread)).join(" / "),h.map(x=>Number.isFinite(x.economicProfit)?esc(c.currency)+" "+fmt(x.economicProfit/1e9)+"B":"—").join(" / "),fy?'<a href="'+esc(fy.url)+'" target="_blank" rel="noopener noreferrer">Filing</a>':"—"];});
 return card("Capital hurdle · ROIC versus WACC",'<div class="inside"><p><b>Economic profit = invested capital × (ROIC − WACC).</b> Positive spread indicates estimated value creation at that hurdle; incremental spread is more relevant for new investment. A narrowing spread is not proof that total economic profit fell.</p><p>WACC = equity weight × (nominal risk-free rate + beta × equity risk premium) + debt weight × marginal pre-tax debt cost × (1 − tax rate). Use market-value weights, consistent currency and dated estimates. Historical interest/debt is not marginal debt cost; real yields are contextual, not a nominal WACC input.</p><p class="small">The 8% / 10% / 12% cases below are illustrative sensitivity hurdles, not sourced issuer WACC or universal buy/sell thresholds. Annual consolidated ROIC proxies exclude separately reported leases and short borrowing; compare with a consistent capital basis. Capex/D&amp;A measures investment intensity, not maintenance spending; FCF/OCF measures cash retained after cash capex. Missing inputs remain blank. Private and non-US evidence may be in AI16 reports.</p></div>'+readiness+partialTable+scenarioTable+ (rows.length?table(["Issuer","FY","Capex / D&amp;A","FCF / OCF","LT debt YoY","Historical debt-cost proxy","ROIC / incremental","Spread at 8/10/12%","Incremental spread at 8/10/12%","Economic profit at 8/10/12%","Source"],rows):empty("No annual sourced issuer records in this selection.")),"Illustrative sensitivity only. No actual WACC inferred, no automatic score or recommendation.");
}
function fundamentalsCollectionNotice(s){
 const c=s?.fundamentalsCollection;if(!c)return '<p class="small">Issuer collection receipt not available in this snapshot.</p>';
 return '<p class="small"><b>SEC coverage: '+esc(c.covered)+'/'+esc(c.expected)+'</b> · '+esc(c.status.replaceAll("_"," "))+' · '+esc(c.asOf??"No check date")+(c.status==="CONTACT_REQUIRED"?" · Configure SEC_USER_AGENT in Actions; research reports are a separate evidence path.":"")+'</p>';
}
function earningsQualityPanel(s,onlyId=null){
 const cohort=[["US:GOOGL","Alphabet"],["US:AMZN","Amazon"],["US:MSFT","Microsoft"],["US:META","Meta"],["US:ORCL","Oracle"],["US:CRWV","CoreWeave"],["PRIVATE:SPACEX","SpaceX"],["US:NVDA","NVIDIA"],["US:AMD","AMD"],["US:MU","Micron"],["KR:SAMSUNG","Samsung"],["PRIVATE:OPENAI","OpenAI"],["PRIVATE:ANTHROPIC","Anthropic"],["US:AVGO","Broadcom"],["TW:2330","TSMC"],["KR:SKHYNIX","SK hynix"]];
 const companies=s?.fundamentals?.companies??[],members=onlyId?[[onlyId,companies.find(c=>c.id===onlyId)?.name??onlyId]]:[...cohort,...companies.filter(c=>!cohort.some(([id])=>id===c.id)&&c.theme!=="Banking").map(c=>[c.id,c.name])];
 const pct=m=>Number.isFinite(m?.value)?fmt(m.value)+"%":"—",pp=m=>Number.isFinite(m?.value)?fmt(m.value)+" pp":"—",money=m=>Number.isFinite(m?.value)?fmt(m.value/1e9)+"B":"—";
 const rows=members.map(([id,name])=>{const c=companies.find(x=>x.id===id),all=c?.metrics??[],anchor=all.filter(m=>m.id==="REVENUE"&&["QUARTER","FY"].includes(m.basis)).sort((a,b)=>b.period.slice(-10).localeCompare(a.period.slice(-10))||(a.basis===b.basis?0:a.basis==="QUARTER"?-1:1))[0],get=k=>anchor?all.find(m=>m.id===k&&m.basis===anchor.basis&&m.period===anchor.period):null;
 const annual=all.filter(m=>m.id==="ROIC_PROXY"&&m.basis==="FY").sort((a,b)=>b.period.localeCompare(a.period))[0],inc=annual?all.find(m=>m.id==="INCREMENTAL_ROIC_PROXY"&&m.basis==="FY"&&m.period===annual.period):null;
 const rg=get("REVENUE_GROWTH"),fg=get("FCF_GROWTH"),gm=get("GROSS_MARGIN_CHANGE"),ci=get("CAPEX_REVENUE_CHANGE"),fm=get("FCF_MARGIN_CHANGE"),complete=[rg,fg,gm,ci,fm].every(m=>Number.isFinite(m?.value)),caution=complete&&rg.value>0&&ci.value>0&&fg.value<0&&(gm.value<0||fm.value<0);
 const fwd=all.filter(m=>m.id==="FORWARD_PE"&&m.basis==="FORWARD").sort((a,b)=>b.observedAt.localeCompare(a.observedAt))[0];
 return [c?btn(name,"company",id):esc(name),esc(anchor?anchor.basis+" · "+anchor.period:"Unavailable"),pct(rg),pct(get("EPS_GROWTH")),pct(get("GROSS_MARGIN"))+" / "+pp(gm),money(get("CAPEX"))+" / "+pct(get("CAPEX_REVENUE"))+" / "+pp(ci),money(get("FCF"))+" / "+pct(fg),pct(get("FCF_MARGIN"))+" / "+pp(fm),pct(annual)+" / "+pct(inc)+(annual?" · "+esc(annual.period):""),fwd?fmt(fwd.value)+"x · "+esc(fwd.period)+" · "+esc(fwd.observedAt.slice(0,10)):"—",!anchor?"No comparable filing":!complete?"Partial economics":caution?"Capital efficiency pressure":"Review economics",anchor?'<a href="'+esc(anchor.url)+'" target="_blank" rel="noopener noreferrer">Filing</a>':"—"];});
 const real=s?.macro?.metrics?.find(m=>m.id==="US10Y_REAL"),rate=real?.status==="LATEST_AVAILABLE"&&Number.isFinite(real.value)?fmt(real.value)+"% · "+esc(real.date)+" · 5D "+(Number.isFinite(real.change5)?fmt(real.change5)+" bp":"—"):"Unavailable";
 return card("Earnings quality & capital efficiency",'<div class="inside">'+fundamentalsCollectionNotice(s)+'<p><b>Growth versus cash returns:</b> Revenue and EPS beats can coexist with margin compression, higher capital intensity, weaker cash flow or lower guidance. Test funded demand, incremental profitability, financing and estimate revisions before changing the thesis.</p><p class="small">10Y real yield: '+rate+'. FCF growth below zero does not imply negative FCF. ROIC proxies annual, exclude separate leases/short borrowing; no comparable data means missing. Forward estimates and event reactions require dated evidence, not inferred consensus.</p></div>'+table(["Company","Actual period","Revenue YoY","EPS YoY","GM / YoY","Capex / revenue / Δ intensity","FCF / YoY","FCF margin / YoY","ROIC / incremental proxy","Forward P/E","Review","Source"],rows),"Reported actuals and qualitative review flag; not a buy/sell rating. Monetary values billions of issuer reporting currency. Private/non-US rows remain missing unless sourced; see AI16 reports for qualitative evidence.");
}
function powerDecisionModel(s,now=Date.now()){
 const c=s.powerStackCoverage,rows=c?.rows??[],other=c?.other??[],reviews=new Map();
 const add=(ticker,r,prior)=>{const as=Date.parse(r.asOf),by=Date.parse(r.reviewBy);if(!Number.isFinite(as)||as>now||!Number.isFinite(by)||by<=as||(prior&&!(as>Date.parse(prior))))return;const key=(r.instrument??ticker)+"|"+r.horizon,old=reviews.get(key);if(!old||as>Date.parse(old.review.asOf)||(as===Date.parse(old.review.asOf)&&r.status==="REVIEW_DUE"))reviews.set(key,{ticker,review:r});};
 for(const x of rows)for(const r of x.reviews??[])add(x.ticker,r,x.asOf);
 for(const r of other)if(/^US:[A-Z][A-Z0-9.-]{0,15}$/.test(r.instrument)||/^MY:(5347|6742|5141)$/.test(r.instrument))add(r.label??r.instrument.slice(3),r,null);
 const research=[...reviews.values()].filter(({review:r})=>r.status!=="REVIEW_DUE"&&Date.parse(r.reviewBy)>now).sort((a,b)=>Date.parse(a.review.reviewBy)-Date.parse(b.review.reviewBy)||a.ticker.localeCompare(b.ticker));
 const items=!s.publicResearch&&s.portfolio?.status==="READY"?s.portfolio.items??[]:[];
 return {research,items,due:rows.filter(x=>x.state==="REVIEW DUE / OLDER").length,missing:rows.filter(x=>x.state==="NO NEW REVIEW"&&x.scope!=="OUTSIDE_REVIEW_CONTRACT").length,outside:rows.filter(x=>x.scope==="OUTSIDE_REVIEW_CONTRACT").length};
}
function powerScenarioCell(i){
 const v=i.valuation,p=i.price;
 if(!v)return '<span class="small">No sourced valuation</span>';
 if(v.status!=="CURRENT")return '<span class="small">Valuation review due · '+esc(v.reviewBy?.slice(0,10)??"Unknown")+'</span>';
 if(!Number.isFinite(p)||p<=0)return '<span class="small">Valuation available; exact listing price unavailable</span>';
 if(!Number.isFinite(i.upsidePct)||![v.low,v.base,v.high].every(n=>Number.isFinite(n)&&n>0)||v.low>v.base||v.base>v.high)return '<span class="small">Valuation not qualified</span>';
 const gap=n=>(n/p-1)*100;
 return '<div class="small">Low '+fmt(v.low)+' · <span class="'+tone(gap(v.low))+'">'+pct(gap(v.low))+'</span></div><div><b>Base '+fmt(v.base)+' · <span class="'+tone(i.upsidePct)+'">'+pct(i.upsidePct)+'</span></b></div><div class="small">High '+fmt(v.high)+' · <span class="'+tone(gap(v.high))+'">'+pct(gap(v.high))+'</span></div><div class="small">Valuation '+esc(v.asOf.slice(0,10))+'</div>';
}
function powerDecisionDesk(){
 const m=powerDecisionModel(snapshot),q=search.toLowerCase(),match=(x)=>!q||x.toLowerCase().includes(q);
 const live=m.items.filter(i=>match(i.symbol+" "+i.name));
 const labels=["CONSIDER_BUY","CONSIDER_TRIM","HOLD","WAIT","UNASSESSED"];
 const counts=labels.map(k=>'<div class="ps-total"><span class="small">'+esc(psLabel(k))+'</span><b>'+live.filter(i=>i.attention===k).length+'</b></div>').join("");
 const positionRows=live.slice().sort((a,b)=>{const rank=k=>{const n=labels.indexOf(k);return n<0?labels.length:n;};return rank(a.attention)-rank(b.attention)||a.symbol.localeCompare(b.symbol);}).map(i=>{const c=i.consideration?.status==="CURRENT"?i.consideration:null;return [btn(i.symbol,"psitem",i.id),esc(i.holding?"Holding":i.watch?"Watchlist":"Tracked"),esc(psLabel(i.attention)),i.price===null?"—<div class=\"small\">Exact price unavailable</div>":esc(i.currency)+" "+fmt(i.price)+"<div class=\"small\">"+esc(i.priceStatus??"Unknown")+" · "+esc(i.priceAsOf?.slice(0,10)??"Unknown")+"</div>",powerScenarioCell(i),c?esc(c.trigger)+"<div class=\"small\">Review by "+esc(c.reviewBy?.slice(0,10)??"Unknown")+"</div><details><summary>Countercase</summary><p>"+esc(c.countercase)+"</p></details>":i.consideration?.status==="REVIEW_DUE"?"Research review overdue":"No current review condition"];});
 const research=m.research.filter(x=>match(x.ticker+" "+(x.review.instrument??"")+" "+x.review.thesis));
 const researchRows=research.map(({ticker,review:r})=>[esc(ticker)+(r.instrument?.startsWith("MY:")?'<div class="small">Bursa · '+esc(r.instrument.slice(3))+'</div>':""),esc(r.horizon),esc(r.stance.replaceAll("_"," "))+"<div class=\"small\">"+esc(r.confidence??"Unspecified")+" evidence confidence</div>",esc(r.trigger)+"<details><summary>Thesis / countercase</summary><p>"+esc(r.thesis)+"</p><p><b>Countercase:</b> "+esc(r.countercase)+"</p><p class=\"small\">"+esc(r.limitations)+"</p></details>",esc(r.asOf.slice(0,10)),esc(r.reviewBy.slice(0,10)),reportLink(r)]);
 return card("Power Stack · decision desk",'<div class="inside"><p>Review priorities and next measurable conditions first. Research stances are not trade orders or approved allocations.</p>'+ (m.items.length?'<div class="ps-totals">'+counts+'</div>':"")+'</div>'+ (positionRows.length?table(["Instrument","Exposure","Attention","Price","Low / base / high valuation gaps","Next review condition"],positionRows):"")+'<div class="inside"><h3>Current equity research · '+research.length+'</h3><p class="small">'+m.due+' historical watch items due / older · '+m.missing+' without a new equity review · '+m.outside+' outside the supported review contract. No new review does not imply hold, buy or sell.</p></div>'+ (researchRows.length?table(["Instrument","Horizon","Research stance","Next test / countercase","Assessed","Review by","Evidence"],researchRows):empty("No matching unexpired source-qualified equity reviews.")),"Uses existing admitted reviews and portfolio attention only. Valuation scenarios are sourced assumptions, not entry zones or probabilities. Expired research and historical decisions are not promoted to current signals.");
}
// Owner-requested observations are memory-only, never persisted or projected.
const bursaQuoteSymbols=new Set(["5347","6742","5141"]),bursaQuoteState=new Map();
const ISAHAM_PRICE_RETIREMENT=Date.parse("2027-01-06T00:00:00+08:00");
const bursaQuoteRetired=(now=Date.now())=>now>=ISAHAM_PRICE_RETIREMENT;
let bursaQuoteEpoch=0;
function qualifiedBursaQuote(symbol,result,now=Date.now()){
 if(!bursaQuoteSymbols.has(symbol)||result?.status!=="OBSERVATION"||result.symbol!==symbol||result.currency!=="MYR"||result.source!=="iSaham"||!Number.isFinite(result.price)||result.price<=0)return null;
 const observed=Date.parse(result.observedAt),retrieved=Date.parse(result.retrievedAt);
 if(typeof result.observedAt!=="string"||!result.observedAt.endsWith("+08:00")||!Number.isFinite(observed)||!Number.isFinite(retrieved)||retrieved>now+60000||observed>retrieved+60000)return null;
 return {symbol,price:result.price,observedAt:result.observedAt,retrievedAt:result.retrievedAt,source:"iSaham",timeBasis:"Provider batch start; not a trade timestamp"};
}
async function requestBursaQuote(symbol){
 if(bursaQuoteRetired()||!bursaQuoteSymbols.has(symbol)||snapshot?.publicResearch||!window.paretoIsSignedIn?.()||typeof window.paretoRequestQuote!=="function"||bursaQuoteState.get(symbol)?.pending)return;
 const epoch=bursaQuoteEpoch,prior=bursaQuoteState.get(symbol)?.observation??null;
 bursaQuoteState.set(symbol,{pending:true,observation:prior,status:"REQUESTING"});render();
 let result;try{result=await window.paretoRequestQuote("MY",symbol);}catch{result={status:"UNAVAILABLE"};}
 if(epoch!==bursaQuoteEpoch||!window.paretoIsSignedIn?.())return;
 const observation=qualifiedBursaQuote(symbol,result);
 const status=observation?"OBSERVATION":["COOLDOWN","QUOTA_LIMIT","PROVIDER_QUOTA_OR_UNAVAILABLE","NO_CREDENTIAL","NOT_ENABLED","PROVIDER_UNAVAILABLE","SIGN_IN_REQUIRED"].includes(result?.status)?result.status:"UNAVAILABLE";
 bursaQuoteState.set(symbol,{pending:false,observation:observation??prior,status});render();
}
function bursaQuoteCell(s,symbol){
 if(s.publicResearch||!window.paretoIsSignedIn?.()||typeof window.paretoRequestQuote!=="function")return '<span class="small">Owner-only quote · sign in</span>';
 const q=bursaQuoteState.get(symbol),o=q?.observation;
 if(bursaQuoteRetired())return '<span class="small">iSaham price endpoint retired · replacement pending</span>';
 return (o?'<b>RM '+fmt(o.price)+'</b><div class="small">'+esc(o.observedAt)+' · iSaham batch time'+(Date.now()-Date.parse(o.observedAt)>24*3600000?' · aged observation':'')+'</div>':"")+(q&&q.status!=="OBSERVATION"?'<div class="small">'+esc(q.status)+(o?' · retained previous observation':'')+'</div>':"")+(q?.pending?'<span class="small">Requesting…</span>':btn("Check quote","bursaquote",symbol));
}
// A batch timestamp is not a verified exchange close or executable quote.
// Compare only a recent, successful owner-requested observation with an
// admitted, unexpired same-currency valuation; never mutate portfolio data.
function bursaValuationComparison(s,id,quote,now=Date.now()){
 if(s?.publicResearch||s?.portfolio?.status!=="READY"||!/^MY:(5347|6742|5141)$/.test(id))return {state:"NOT_CONNECTED"};
 if(now>=Date.parse("2027-01-06T00:00:00+08:00"))return {state:"PROVIDER_RETIRED"};
 const item=s.portfolio.items?.find(i=>i.id===id&&i.market==="MY"&&i.currency==="MYR");
 if(!item)return {state:"NOT_CONNECTED"};
 const v=item.valuation;
 if(!v)return {state:"NO_VALUATION"};
 const assessed=Date.parse(v.asOf),deadline=Date.parse(v.reviewBy);
 if(v.status!=="CURRENT"||!Number.isFinite(deadline)||deadline<=now)return {state:"REVIEW_DUE"};
 if(v.instrumentId!==id||v.currency!=="MYR"||!Number.isFinite(assessed)||assessed>now||deadline<=assessed||![v.low,v.base,v.high].every(x=>Number.isFinite(x)&&x>0)||v.low>v.base||v.base>v.high)return {state:"INVALID_VALUATION"};
 if(quote?.status!=="OBSERVATION"||quote.pending||!quote.observation)return {state:"QUOTE_REQUIRED"};
 const o=quote.observation,at=Date.parse(o.observedAt),retrieved=Date.parse(o.retrievedAt);
 if(o.symbol!==id.slice(3)||o.source!=="iSaham"||!Number.isFinite(o.price)||o.price<=0||!Number.isFinite(at)||!Number.isFinite(retrieved)||at>retrieved+60000||retrieved>now+60000||at>now+60000)return {state:"QUOTE_REQUIRED"};
 if(now-at>24*3600000)return {state:"QUOTE_AGED"};
 const gaps=[v.low,v.base,v.high].map(x=>(x/o.price-1)*100);
 if(!gaps.every(Number.isFinite))return {state:"INVALID_VALUATION"};
 return {state:"COMPARABLE",gaps,levels:[v.low,v.base,v.high],observedAt:o.observedAt,assessedAt:v.asOf,reviewBy:v.reviewBy};
}
// Separate from the retiring iSaham quote path. A dated raw EOD close is
// a comparison anchor, not a verified current/executable price or action.
function bursaEodComparison(s,id,now=Date.now()){
 if(s?.bursaPersonalAccess!=="OWNER"||!/^MY:(5347|6742|5141)$/.test(id))return {state:"NOT_CONNECTED"};
 const matches=(s.bursaValuations??[]).filter(v=>v.instrumentId===id);
 if(matches.length!==1)return {state:"NO_VALUATION"};
 const v=matches[0],a=Date.parse(v.asOf),deadline=Date.parse(v.reviewBy);
 if(v.status!=="CURRENT"||!Number.isFinite(deadline)||deadline<=now)return {state:"REVIEW_DUE"};
 if(v.currency!=="MYR"||!Number.isFinite(a)||a>now||deadline<=a||![v.low,v.base,v.high].every(x=>Number.isFinite(x)&&x>0)||v.low>v.base||v.base>v.high)return {state:"INVALID_VALUATION"};
 const rows=s.bursaPersonal?.status==="CONNECTED"?s.bursaPersonal.rows.filter(r=>r.instrumentId===id):[];
 const p=rows.length===1?rows[0]:null,at=Date.parse(p?.asOf),retrieved=Date.parse(p?.retrievedAt),today=Date.parse(new Date(now+8*3600000).toISOString().slice(0,10));
 if(!p||p.source!=="EODHD"||p.currency!=="MYR"||!Number.isFinite(p.rawClose)||p.rawClose<=0||!Number.isFinite(at)||!Number.isFinite(retrieved)||retrieved>now||at>=Date.parse(new Date(retrieved+8*3600000).toISOString().slice(0,10)))return {state:"QUOTE_REQUIRED",valuation:v};
 if(today-at>4*86400000)return {state:"QUOTE_AGED",valuation:v,priceAsOf:p.asOf};
 const levels=[v.low,v.base,v.high],gaps=levels.map(x=>(x/p.rawClose-1)*100);
 if(!gaps.every(Number.isFinite))return {state:"INVALID_VALUATION"};
 return {state:"COMPARABLE",levels,gaps,price:p.rawClose,priceAsOf:p.asOf,valuation:v};
}
// Dated, public filing inputs and explicitly hypothetical scenario assumptions.
 // Not a user-approved valuation, target price, consensus estimate or position.
// Research records, not frontend literals, own valuation assumptions.
function bursaDraftScenario(s,id,now=Date.now()){
 const c=s.powerStackCoverage,all=[...(c?.rows??[]).flatMap(r=>r.reviews??[]),...(c?.other??[])];
 const candidates=all.filter(r=>r.instrument===id&&r.kind==="EQUITY"&&r.horizon==="3–6 months").sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf));
 const r=candidates[0];
 if((s.researchVault?.reviewConflicts??[]).some(x=>x.kind==="EQUITY"&&x.instrument===id&&x.horizon==="3–6 months"&&(!r||Date.parse(x.asOf)>=Date.parse(r.asOf))))return {state:"CONFLICT"};
 if(!r)return {state:"NO_RESEARCH"};
 if(r.status==="REVIEW_DUE"||!(Date.parse(r.reviewBy)>now))return {state:"REVIEW_DUE",reviewBy:r.reviewBy};
 if(r.bursaSensitivityState!=="VALID"||!r.bursaSensitivity)return {state:r.bursaSensitivityState==="INVALID"?"INVALID":"NO_QUALIFIED_SCENARIO"};
 const m=r.bursaSensitivity,levels=m.cases.map(c=>m.method==="EPS_PE"?c.eps*c.pe:c.eps*c.payout/c.yield);
 const ttm=m.fyEps-m.priorEps+m.currentEps;
 const tmp={...s,bursaValuations:[{instrumentId:id,currency:"MYR",status:"CURRENT",low:levels[0],base:levels[1],high:levels[2],asOf:r.asOf,reviewBy:r.reviewBy}]};
 const p=bursaEodComparison(tmp,id,now);
 return {...m,state:"CURRENT_DRAFT",asOf:r.asOf,reviewBy:r.reviewBy,marker:r.marker,thesis:r.thesis,countercase:r.countercase,trigger:r.trigger,ttm,levels,gaps:p.state==="COMPARABLE"?p.gaps:null,priceAsOf:p.state==="COMPARABLE"?p.priceAsOf:null};
}
function bursaDraftCell(s,id){
 if(s.bursaPersonalAccess!=="OWNER")return "";
 const d=bursaDraftScenario(s,id);
 if(d.state!=="CURRENT_DRAFT")return '<div class="small">'+esc(({NO_RESEARCH:"Awaiting scheduled valuation research",CONFLICT:"Conflicting research records · review required",REVIEW_DUE:"Draft review overdue",INVALID:"Draft failed validation",NO_QUALIFIED_SCENARIO:"Latest review has no qualified scenario"})[d.state]??"Unavailable")+'</div>';
 const details=d.cases.map((c,i)=>["Low","Base","High"][i]+": EPS RM"+c.eps.toFixed(3)+(c.pe!==undefined?" × "+c.pe+"x P/E":" × "+(c.payout*100).toFixed(0)+"% payout ÷ "+(c.yield*100).toFixed(2)+"% yield")).join("; ");
 return '<details><summary>Research sensitivity · not approved</summary><div class="small">'+esc(d.fiscalYear)+' · '+esc(d.method==="EPS_PE"?"EPS × P/E":"Dividend yield")+'<br>Approx. trailing EPS RM '+d.ttm.toFixed(4)+' · '+esc(d.filingPeriod)+' · filing '+esc(d.filingDate)+'</div>'+d.levels.map((x,i)=>'<div class="small">'+["Low","Base","High"][i]+' RM '+fmt(x)+(d.gaps?' · '+pct(d.gaps[i]):'')+'</div>').join("")+(d.priceAsOf?'<div class="small">Illustrative gap vs raw EOD '+esc(d.priceAsOf)+' · not live</div>':"")+'<p class="small">'+esc(details)+'</p><p class="small"><b>Thesis:</b> '+esc(d.thesis)+'</p><p class="small"><b>Cash and financing:</b> '+esc(d.cashEvidence)+'</p><p class="small"><b>Next test:</b> '+esc(d.trigger)+'</p><p class="small"><b>Countercase:</b> '+esc(d.countercase)+'</p><p class="small">'+esc(d.limitations)+'</p><p class="small">Forecast '+esc(d.forecastDate)+' · <a href="'+esc(d.forecastSource)+'" target="_blank" rel="noopener noreferrer">Forecast source</a> · <a href="'+esc(d.filingSource)+'" target="_blank" rel="noopener noreferrer">Filing</a><br>Review by '+esc(d.reviewBy.slice(0,10))+' · '+esc(d.marker??"")+'</p></details>';
}
function bursaValuationCell(s,id){
 if(s.bursaPersonalAccess!=="OWNER")return '<span class="small">Sign in for private valuation</span>';
 const c=bursaEodComparison(s,id),v=c.valuation;
 if(c.state!=="COMPARABLE")return '<span class="small">'+esc(({NOT_CONNECTED:"Not connected",NO_VALUATION:"No approved valuation",REVIEW_DUE:"Valuation review due",INVALID_VALUATION:"Valuation not qualified",QUOTE_REQUIRED:"Dated EOD close required",QUOTE_AGED:"Close older than 4 calendar days"})[c.state]??"Unavailable")+'</span>'+bursaDraftCell(s,id);
 return ["Low","Base","High"].map((label,i)=>'<div class="small">'+label+' RM '+fmt(c.levels[i])+' · <span class="'+tone(c.gaps[i])+'">'+pct(c.gaps[i])+'</span></div>').join("")+'<div class="small">Versus raw EOD close · '+esc(c.priceAsOf)+' · not live<br>Valuation '+esc(v.asOf.slice(0,10))+' · review by '+esc(v.reviewBy.slice(0,10))+'</div><details><summary>Method &amp; assumptions</summary><p>'+esc(v.method)+'</p><p>'+esc(v.assumptions)+'</p><a href="'+esc(v.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Source</a></details>';
}
function bursaDecisionReadiness(s,now=Date.now()){
 const roster=[["MY:5347","TENAGA","https://www.tnb.com.my/suppliers-investors-media-relations/financial-info/"],["MY:6742","YTLPOWR","https://www.ytlpowerinternational.com/press-releases-archive/"],["MY:5141","DAYANG","https://dayang.listedcompany.com/financial_calendar.html"]];
 const c=s.powerStackCoverage,all=[...(c?.rows??[]).flatMap(r=>r.reviews??[]),...(c?.other??[])];
 return roster.map(([id,name,url])=>{
  const latest=new Map();
  for(const r of all.filter(r=>r.instrument===id)){
   const t=Date.parse(r.asOf),b=Date.parse(r.reviewBy),old=latest.get(r.horizon);
   if(!Number.isFinite(t)||t>now||!Number.isFinite(b)||b<=t)continue;
   if(!old||t>Date.parse(old.asOf)||(t===Date.parse(old.asOf)&&r.status==="REVIEW_DUE"))latest.set(r.horizon,r);
  }
  const current=[...latest.values()].filter(r=>r.status!=="REVIEW_DUE"&&Date.parse(r.reviewBy)>now);
  const i=!s.publicResearch&&s.portfolio?.status==="READY"?s.portfolio.items?.find(x=>x.id===id&&x.currency==="MYR"):null;
  const price=Number.isFinite(i?.price)&&i.price>0,valuation=i?.valuation?.status==="CURRENT";
  return {id,name,url,current:current.length,state:current.length?"CURRENT FUNDAMENTAL REVIEW":latest.size?"REVIEW DUE":"NO ADMITTED REVIEW",valuation:!i?"Not connected":!valuation?i.valuation?"Review due":"No sourced valuation":!price?"Exact MYR price missing":"Sourced range available"};
 });
}
// Public research and the owner overlay coexist; publicResearch is true even
// while signed in. The personal access marker comes only from owner-market.js.
function bursaPersonalCell(s,id){
 if(s.bursaPersonalAccess!=="OWNER")return '<span class="small">Sign in for personal EOD history</span>';
 const row=s.bursaPersonal?.rows?.find(r=>r.instrumentId===id);
 if(!row)return '<span class="small">'+esc(s.bursaPersonal?.status==="NO_DATA"?"No stored history":"Private history unavailable")+'</span>';
 const daily=row.frames.find(f=>f.frame==="D"),age=Math.max(row.ageDays,(Date.parse(new Date(Date.now()+8*3600000).toISOString().slice(0,10))-Date.parse(row.asOf))/86400000);
 const bandCell=(f,n)=>{
  const b=f.bands.find(x=>x.period===n);
  if(!b||b.warmup==="INSUFFICIENT")return '<div class="small">'+n+' EMA · insufficient</div>';
  const side=f.adjustedClose>b.ema?"Above":f.adjustedClose<b.ema?"Below":"At";
  return '<div class="small"><b>'+n+' EMA · '+fmt(b.ema)+'</b> · '+side+'<br>SD band '+fmt(b.lower)+'–'+fmt(b.upper)+'<br>'+esc(b.warmup==="READY"?"Warmup ready":"Short warmup")+' · '+f.sampleCount+'/'+b.requiredReadySamples+'</div>';
 };
 return '<b>RM '+fmt(row.rawClose)+'</b><div class="small">Raw EOD close · '+esc(row.asOf)+(age>6?' · aged':'')+'</div><div class="small">EODHD · personal only · calendar unverified</div>'+
 '<details><summary>Daily EMA &amp; Stoch RSI</summary>'+row.frames.filter(f=>f.frame==="D").map(f=>'<div class="small"><b>'+esc(f.frame)+' · '+esc(f.asOf??"Unavailable")+'</b><br>Adjusted close '+fmt(f.adjustedClose)+'</div>'+bandCell(f,20)+bandCell(f,50)+'<div class="small">Stoch RSI D · '+fmt(f.stochRsiD)+'</div>').join("")+'</details>';
}
function bursaDecisionPanel(s){
 const rows=bursaDecisionReadiness(s).filter(r=>!search||(r.name+" "+r.id).toLowerCase().includes(search.toLowerCase()));
 if(!rows.length)return "";
 return card("Bursa · valuation readiness",table(["Issuer / code","Research status","Personal EOD & technical context","Valuation range / dated gap"],rows.map(r=>['<a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.name)+'</a><div class="small">'+esc(r.id.slice(3))+'</div>',esc(r.state)+(r.current?' · '+r.current+" horizon(s)":""),bursaPersonalCell(s,r.id),bursaValuationCell(s,r.id)])), "Fixed research scope, not holdings. Missing evidence is not a buy or sell decision. Use exact MYR listing prices and issuer-specific cash economics before any valuation-gap decision. Personal EODHD observations are available only to the signed-in owner; adjusted indicators and unverified exchange-calendar continuity do not establish trading signals. Valuation gaps use the dated raw close only, not adjusted prices or live quotes. Comparisons older than four calendar days are suppressed.");
}
function powerEvidenceDrawer(label,body){return '<details class="card"><summary><b>'+esc(label)+'</b></summary>'+body+'</details>';}
function psPage(){
 const desk=powerDecisionDesk()+bursaDecisionPanel(snapshot),economics=()=>powerEvidenceDrawer("Fundamentals & capital efficiency",earningsQualityPanel(snapshot)+capitalHurdlePanel(snapshot)),research=()=>powerEvidenceDrawer("Full research, countercases & historical decisions",powerContinuityPanel()+researchReviewPanel("EQUITY")+historicalPowerStackReview()+reportIndex(["AI16","INVESTIGATION","EVENTS"],true));
 if(snapshot.publicResearch)return '<div class="ps-page">'+desk+economics()+research()+card("Position and valuation context",'<div class="inside"><p>Investment research is available without sign-in. Account quantities, cash and cost basis are not included; current entry prices and valuations require verified observations.</p><div class="toolbar">'+pageLink("Company evidence","fundamentals")+pageLink("Market conditions","markets")+pageLink("EMA scanner","ema-scanner")+pageLink("Position sizing tools","research-tools")+'</div></div>')+'</div>';
 return '<div class="ps-page">'+desk+(snapshot.portfolio.status==="READY"?psPageContent():historicalPortfolioPanel()+psPageContent())+powerEvidenceDrawer("Structural recovery & opportunity cost",structuralContextPanel(snapshot,"power",[...new Set(["NVDA","TSLA","MSTR","MAGS",...(snapshot.portfolio?.items??[]).map(i=>i.symbol),...(snapshot.powerStackReview?.decisionWatch??[]).map(i=>i.ticker)])]))+economics()+research()+'</div>';
}
function psPageContent(){
 const p=snapshot.portfolio;
 if(p.status!=="READY")return card("Private portfolio",empty(p.status==="INVALID_INPUT"?"Portfolio input rejected. Correct the private records.":"No portfolio connected. Import a private holdings/watchlist snapshot; no example positions are shown."))+card("Tracked market instruments · not holdings",'<div class="ps-grid">'+["TSLA","TTWO","SMR","XYL","NUKZ","GRAB"].map(s=>{const r=rowFor(s);return r?psCard({id:"US:"+s,symbol:s,name:r.label,market:"US",currency:"USD",category:"Tracked instrument",price:current(r),priceStatus:quoteStatus(r),priceAsOf:quoteTime(r),changePct:change(r),holding:null,upsidePct:null,consideration:null,attention:"UNASSESSED",momentum:r.momentum,valuation:null}):"";}).join("")+'</div>',"These are market watch cards, not confirmed holdings or recommendations.");
 const cats=["All",...new Set(p.items.map(i=>i.category))];
 const items=p.items.filter(i=>psCategory==="All"||i.category===psCategory).filter(i=>!search||(i.symbol+" "+i.name).toLowerCase().includes(search.toLowerCase()));
 const total=p.totals.map(t=>'<div class="ps-total"><span class="small">'+esc(t.currency)+' · '+t.priced+'/'+t.holdings+' holdings priced</span><span class="price">'+fmt(t.markedValue)+'</span><span class="small">'+(t.complete?"Marked holdings value":"Partial marked value")+' · not account NAV</span><span class="'+tone(t.pnl)+'">'+fmt(t.pnl)+'</span><span class="small">Unrealised P/L of priced holdings</span></div>').join("");
 const controls='<div class="toolbar">'+["Cards","Table"].map(k=>btn(k,"pslayout",k,k===psLayout)).join("")+'</div><div class="toolbar">'+["Attention","Holdings","Watchlist","History"].map(k=>btn(k,"psview",k,k===psView)).join("")+'</div><div class="toolbar">'+cats.map(k=>btn(k,"pscategory",k,k===psCategory)).join("")+'</div>';
 const grid=a=>a.length?(psLayout==="Table"?table(["Instrument","Price","1D change","1D Stoch RSI","1W Stoch RSI","Review"],a.map(i=>[btn(i.symbol,"psitem",i.id),fmt(i.price),pct(i.changePct),momentumCell(i.momentum.find(m=>m.frame==="D")),momentumCell(i.momentum.find(m=>m.frame==="W")),esc(psLabel(i.attention))])):'<div class="ps-grid">'+a.map(psCard).join("")+'</div>'):empty("No matching records.");
 let body=psView==="History"?card("User-confirmed decisions",p.history.length?table(["Date","Instrument","Decision","Note"],p.history.map(d=>[esc(d.decidedAt),esc(d.instrumentId),esc(d.action),esc(d.note)])):empty("No user-confirmed decisions recorded.")):psView==="Holdings"?grid(items.filter(i=>i.holding)):psView==="Watchlist"?grid(items.filter(i=>i.watch)):["CONSIDER_BUY","CONSIDER_TRIM","HOLD","WAIT","UNASSESSED"].map(a=>{const matching=items.filter(i=>i.attention===a);return matching.length?card(psLabel(a)+" · "+matching.length,grid(matching)):"";}).join("")||empty("No portfolio entries.");
 return '<div class="small">Portfolio snapshot · '+esc(p.asOf)+' · no orders or automatic allocations</div><div class="ps-totals">'+total+'</div>'+controls+body;
}
function psDetail(id){
 const i=snapshot.portfolio.items.find(x=>x.id===id);if(!i)return;const c=i.consideration,v=i.valuation;
 detail(i.symbol+" · "+i.name,psCard(i)+(v?card("Valuation assumptions",'<div class="inside"><p>'+esc(v.status)+' · '+esc(v.asOf)+'</p><p>Low '+fmt(v.low)+' · base '+fmt(v.base)+' · high '+fmt(v.high)+'</p><p>'+esc(v.method)+' · '+esc(v.assumptions)+'</p><p>Review by '+esc(v.reviewBy)+'</p><a href="'+esc(v.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Valuation source</a></div>'):"")+(c?card("Research consideration",'<div class="inside"><p>'+esc(c.status)+' · '+esc(c.asOf)+'</p><p>'+esc(c.thesis)+'</p><p><b>Countercase:</b> '+esc(c.countercase)+'</p><p><b>Review:</b> '+esc(c.trigger)+' · '+esc(c.reviewBy)+'</p><a href="'+esc(c.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Research source</a></div>'):"")+card("Technical conditions",table(["Frame","Period","Band","EMA"],i.ema.map(b=>[esc(b.frame),b.period,esc(b.band),fmt(b.ema)])))+(snapshot.fundamentals.companies.some(c=>c.id===i.id)?btn("Company fundamentals","company",i.id):"")+relatedIntel(i.id)+(rowFor(i.symbol)&&i.market==="US"?btn("Full market detail","instrument",i.symbol):""));
}
let fundView="Companies",intelView="Material events",fundTheme="All";
const intelKinds={"Material events":"MATERIAL_EVENT","News":"NEWS","Creator Intelligence":"CREATOR","X Wire":"X_WIRE","Research archive":"RESEARCH"};
const metricLabel=id=>id.replaceAll("_"," ");
function metricValue(m,c){return (m.unit==="currency"?esc(c.currency)+" ":"")+fmt(m.value)+(m.unit==="percent"?"%":m.unit==="multiple"?"x":"");}
function companyCard(c){const chosen=["REVENUE","REVENUE_GROWTH","REVENUE_MOM","GROSS_MARGIN","OPERATING_MARGIN","FCF","CASH","LONG_TERM_DEBT","PE","FORWARD_PE","PEG","EV_EBITDA"].flatMap(id=>{const m=c.metrics.find(x=>x.id===id);return m?[m]:[];});return '<article class="ps-card"><div class="ps-top"><div><b>'+esc(c.id)+'</b><div class="small">'+esc(c.name)+' · '+esc(c.theme)+'</div></div>'+btn("Details","company",c.id)+'</div>'+table(["Metric","Value","Basis / period"],chosen.map(m=>[esc(metricLabel(m.id)),metricValue(m,c),esc(m.basis+" · "+m.period)]))+(chosen.length?"":empty("No selected metrics supplied."))+'</article>';}
function earningsArchivePanel(){
 const a=snapshot.earningsArchive;
 if(!a||!Array.isArray(a.rows)||!a.rows.length)return card("Existing filing metrics",empty("No verified archived earnings metrics connected yet."));
 const q=search.toLowerCase(),rows=a.rows.filter(r=>!q||(r.ticker+" "+r.company_name+" "+r.metric_key).toLowerCase().includes(q));
 const companies=[...new Set(rows.map(r=>r.ticker))].sort();
 const content=companies.map(t=>{
  const items=rows.filter(r=>r.ticker===t);
  return '<details class="story-row"><summary><b>'+esc(t)+'</b> · '+esc(items[0].company_name)+' · '+items.length+' source observations</summary>'+table(["Metric","Value / unit","Fiscal period","Accounting / period basis","Filing day","Captured","Source"],items.map(r=>[esc(r.metric_key.replaceAll("_"," ")),fmt(r.value_numeric)+" "+esc(r.unit),esc(r.fiscal_period),esc(r.accounting_basis)+"<div class=\"small\">"+esc(r.period_basis)+"</div>",esc(r.filing_day??"Unknown"),esc(r.captured_at),'<a href="'+esc(r.source_url)+'" target="_blank" rel="noopener noreferrer">Original evidence</a>']))+'</details>';
 }).join("");
 return card("Existing verified filing metrics · "+a.issuers+" issuers",'<div class="inside"><p>Historical issuer/SEC figures from the existing research archive. Individual metrics were verified upstream; an entire filing may still have partial coverage. No current valuation inferred.</p>'+ (content||empty("No matching issuer or metric."))+'</div>',"Filing day, capture time, fiscal period and accounting basis remain distinct.");
}

function fundamentalsPage(){const f=snapshot.fundamentals,theme=["All",...f.themes.map(t=>t.name)],cs=f.companies.filter(c=>(fundTheme==="All"||c.theme===fundTheme)&&(!search||(c.name+" "+c.id).toLowerCase().includes(search.toLowerCase())));return '<div class="toolbar">'+["Companies","Industry / AI"].map(k=>btn(k,"fundview",k,k===fundView)).join("")+'</div><div class="toolbar">'+theme.map(k=>btn(k,"fundtheme",k,k===fundTheme)).join("")+'</div>'+card(f.coverage.withMetrics+" companies with sourced metrics",fundView==="Companies"?(cs.length?'<div class="ps-grid">'+cs.map(companyCard).join("")+'</div>':empty("No verified company records in this selection.")):table(["Theme","Companies","Research"],f.themes.filter(t=>fundTheme==="All"||fundTheme===t.name).map(t=>[esc(t.name),t.companies.length,t.companies.map(id=>btn(id,"company",id)).join(" ")])),"SEC filings and other sourced metrics retain different bases, periods, dates and currencies. SEC filing dates have day precision; no automatic valuation estimates.")+(fundView==="Industry / AI"?earningsQualityPanel(snapshot)+capitalHurdlePanel(snapshot)+researchSignalPanel("GPU")+researchSignalPanel("PREDICTION",true):"")+earningsArchivePanel()+reportIndex(["AI16","EVENTS"],true);}
function companyDetail(id){const c=snapshot.fundamentals.companies.find(x=>x.id===id);if(!c)return;detail(c.name+" · "+c.id,earningsQualityPanel(snapshot,id)+capitalHurdlePanel(snapshot,id)+card("Company metrics",table(["Metric","Value","Basis","Period","Published","Observed","Source"],c.metrics.map(m=>[esc(metricLabel(m.id)),metricValue(m,c),esc(m.basis),esc(m.period),esc(m.source.startsWith("SEC EDGAR ·")?m.source.split("filed ").at(-1):m.source.startsWith("TWSE open data ·")?m.source.split("table ").at(-1)+" (table date)":m.publishedAt),esc(m.observedAt),'<a href="'+esc(m.url)+'" target="_blank" rel="noopener noreferrer">'+esc(m.source)+'</a><div class="small">'+esc(m.definition)+'</div>'])))+relatedIntel(id));}
// Fixed, source-attributed channel identities. Never accept arbitrary image URLs from report content.
// Six YouTube avatars were matched by channel ID; Traders Reality retains the approved local X portrait.
const creatorProfiles=Object.freeze({
 "StockedUp":{channel:"https://www.youtube.com/channel/UC-m6zNItyoDk5lSykDlhE4Q",image:"https://yt3.ggpht.com/kDpQ5zvn-Y0XGbgfunltLUWh33VTXInydIuHTNRB6K0c32AneigskGBHBifgbN6rvqVFAAotJw=s800-c-k-c0x00ffffff-no-rj"},
 "Wall Street Truth Bombs":{channel:"https://www.youtube.com/channel/UCTK_cv-y88CScoudcXnS1Ew",image:"https://yt3.ggpht.com/bngLb2iXrHSocMghNyDMddAmyEMsI9ehTHp_LSdrRnEmLO-nzHmrwu5TrBl-4FwKJW3lpR6O=s800-c-k-c0x00ffffff-no-rj"},
 "FXEvolution":{channel:"https://www.youtube.com/channel/UCvJZEG5x-DVYZKTz--pS39w",image:"https://yt3.ggpht.com/qFl3zqsv7dOfLfLqnWTZMLiX8Fmr2MvYzEuP_sBy1V0hymM2sqEaqTn9pEf66kp45XXN9hactg=s800-c-k-c0x00ffffff-no-rj"},
 "TraderNick":{channel:"https://www.youtube.com/channel/UCPCPE5MoI7DS1WiVB_-mzNw",image:"https://yt3.ggpht.com/di6g81VLI_wSTOGaEdnNBl9JfCd3ifnt_H0D73BfzCvhjSye4IhMT7DkPSxEkp-mYfwT-9Ib=s800-c-k-c0x00ffffff-no-rj"},
 "MeetKevin":{channel:"https://www.youtube.com/channel/UCUvvj5lwue7PspotMDjk5UA",image:"https://yt3.ggpht.com/vSezmVLCxI0lg3wf6K0-7ulOnHZ5GhG-a4llulOs0lvQf9dJKWR9j6JMWJHLQgu4WTYCKopw=s800-c-k-c0x00ffffff-no-rj"},
 "ClearValueTax":{channel:"https://www.youtube.com/channel/UCigUBIf-zt_DA6xyOQtq2WA",image:"https://yt3.ggpht.com/jNXmuVXGvh23GkOvT0NM9BbsnIhclGkfUwalkOjSb9K4pzmgEWpHERG8DxBWVMyok632vxhr=s192-c-k-c0x00ffffff-no-rj"},
 "Traders Reality":{channel:"https://x.com/Tradersreality",image:"./traders-reality.jpg"}
});
function creatorHead(r){
 if(r.kind!=="CREATOR"||!Object.hasOwn(creatorProfiles,r.publisher))return "";
 const p=creatorProfiles[r.publisher],initials=r.publisher.split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase();
 return '<a class="creator-head" href="'+esc(p.channel)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(r.publisher)+' official profile"><span class="creator-avatar-fallback" aria-hidden="true">'+esc(initials)+'</span><img src="'+esc(p.image)+'" alt="'+esc(r.publisher)+' profile picture" width="44" height="44" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>';
}
// Use the original video's own thumbnail, not a guessed portrait or external image URL.
function creatorBanner(r){
 if(r.kind!=="CREATOR"||typeof r.id!=="string"||!/^bb-youtube-[A-Za-z0-9_-]{11}$/.test(r.id))return "";
 const id=r.id.slice(11),url="https://www.youtube.com/watch?v="+id;
 if(r.url!==url)return "";
 return '<a class="creator-banner" href="'+url+'" target="_blank" rel="noopener noreferrer" aria-label="Open original '+esc(r.publisher)+' video"><span class="creator-banner-fallback" aria-hidden="true">'+esc(r.publisher)+'</span><img src="https://i.ytimg.com/vi/'+id+'/hqdefault.jpg" alt="'+esc(r.publisher)+' — original video thumbnail" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="480" height="360"></a>';
}
function intelCard(r){return '<article class="ps-card'+(r.kind==="CREATOR"?' creator-card':'')+'">'+creatorBanner(r)+'<div class="small'+(r.kind==="CREATOR"?' creator-meta':'')+'">'+creatorHead(r)+'<span>'+esc(r.publisher)+' · '+esc(r.publishedAt)+' · '+esc(r.transcriptStatus==="NOT_APPLICABLE"?r.kind:r.transcriptStatus+" transcript")+'</span></div>'+(r.kind==="CREATOR"&&["FRESH","STALE_FALLBACK","ARCHIVED"].includes(r.freshness)?creatorFreshnessNote(r):"")+'<h3>'+esc(r.title)+'</h3><p>'+esc(r.summary)+'</p><p class="'+(r.kind==="CREATOR"?"creator-implication":"small")+'"><b>'+(r.kind==="CREATOR"?"Market implications / reasoning":"Why it matters")+' :</b> '+esc(r.whyItMatters)+'</p>'+btn(r.kind==="CREATOR"?"Read Source":"Read evidence","intel",r.id)+'</article>';}
function relatedIntel(id){const records=snapshot.intelligence.records.filter(r=>r.instruments.includes(id));return card("Related intelligence",records.length?'<div class="ps-grid">'+records.slice(0,6).map(intelCard).join("")+'</div>':empty("No linked research records."));}
function xWirePreview(){const x=snapshot.xWire;if(!x||x.status==="UNAVAILABLE"&&!x.attempts?.length)return card("X Wire · provider preview",empty("No source preview supplied. Last known upstream records may still be available in the source archive."));const f=freshnessPartition(x.posts??[],p=>p.handle.toLowerCase(),p=>typeof p.text==="string"&&p.text.trim().length>0,5,12);const post=p=>'<article class="ps-card"><div class="small">@'+esc(p.handle)+' · '+esc(p.publishedAt)+' · '+esc(p.provider)+' · '+(p.verified===true?'original verified':'unverified discovery')+' · '+esc(p.freshness??"ARCHIVED")+'</div><p>'+esc(p.text)+'</p><a href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer">Original X post</a></article>';return card("X Wire · "+esc(x.status),'<div class="inside"><p class="small">'+esc(x.latestPublishedAt??(x.posts??[]).map(p=>p.publishedAt).filter(Boolean).sort().at(-1)??"—")+' · latest published · last account check '+esc((x.attempts??[]).map(a=>a.asOf).filter(Boolean).sort().at(-1)??"—")+' · '+esc(x.verifiedCount??0)+' original-post verifications · claims require independent research. Latest five usable posts per account; older posts are archived only when replaced. Stale after 12 hours; priority accounts checked on the two-hour target schedule.</p>'+(f.active.length?f.active.map(post).join(""):empty("No attributable posts returned; coverage incomplete."))+(f.archive.length?'<details><summary>'+f.archive.length+' superseded posts</summary>'+f.archive.map(post).join("")+'</details>':"")+'</div>'+table(["Account","Provider","Outcome","Posts","Last checked"],(x.attempts??[]).map(a=>[esc(a.handle),esc(a.provider),esc(a.status),a.count,esc(a.asOf??"—")])),"Discovery only. Claims require independent verification.");}
function industryRssPanel(){const n=snapshot.industryRss;if(!n)return card("Industry discovery · RSS",empty("Available in the authorized owner snapshot after collection."));const rows=(n.rows??[]).filter(r=>Date.now()-Date.parse(r.publishedAt)<=72*3600000&&(!search||(r.title+" "+r.theme+" "+r.publisher).toLowerCase().includes(search.toLowerCase())));const coverage=(n.sources??[]).filter(s=>s.successAt&&Date.now()-Date.parse(s.successAt)<=48*3600000).length;return card("Industry discovery · RSS",'<div class="inside"><p class="small">Private discovery only · '+esc(coverage)+'/'+esc(n.sources.length)+' sources fetched in 48h · '+esc(rows.length)+' matching recent leads. Open the publisher and verify material claims; search links are not original sources or trade signals.</p><details><summary>Feed health</summary>'+n.sources.map(s=>'<div class="small">'+esc(s.theme)+' · '+esc(s.publisher)+' · '+esc(s.status)+' · '+esc(s.successAt??"never fetched")+'</div>').join("")+'</details>'+(rows.length?'<div class="ps-grid">'+rows.map(r=>'<article class="ps-card"><div class="small">'+esc(r.theme)+' · '+esc(r.publisher)+' · '+esc(r.publishedAt)+'</div><p>'+esc(r.title)+'</p><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+(r.kind==="SEARCH"?"Open discovery link":"Open publisher")+'</a></article>').join("")+'</div>':empty("No recent matching leads."))+'</div>');}
function stocktwitsNewsPanel(){const n=snapshot.stocktwitsNews;if(!n||n.status==="UNAVAILABLE")return card("Stocktwits news · private feed",empty("Not connected or not approved. Existing research remains independent."));const rows=(Array.isArray(n.rows)?n.rows:[]).filter(r=>{try{const u=new URL(r.url);return u.protocol==="https:"&&!u.username&&!u.password&&["stocktwits.com","www.stocktwits.com"].includes(u.hostname)&&u.pathname.startsWith("/news-articles/")&&Date.now()-Date.parse(r.retrievedAt)<=72*3600000&&(!search||String(r.title).toLowerCase().includes(search.toLowerCase()));}catch{return false;}});return card("Stocktwits news · "+esc(n.status),'<div class="inside"><p class="small">Discovery only · last successful fetch '+esc(n.successAt??"—")+' · last attempt '+esc(n.attemptedAt??"—")+'. Verify claims with primary sources. Not sentiment or market volume.</p>'+(rows.length?'<div class="ps-grid">'+rows.map(r=>'<article class="ps-card"><div class="small">Published '+esc(r.publishedAt??"unknown")+' · retrieved '+esc(r.retrievedAt)+'</div><p>'+esc(r.title)+'</p><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Original Stocktwits article</a></article>').join("")+'</div>':empty("No retained matching articles."))+'</div>');}
function intelligencePage(){const sourceRows=intelKinds[intelView]==="CREATOR"?creatorFreshness().active:snapshot.intelligence.records;const rs=sourceRows.filter(r=>r.kind===intelKinds[intelView]&&(!search||(r.title+" "+r.publisher+" "+r.summary).toLowerCase().includes(search.toLowerCase())));return sentiSensePanel()+researchSignalPanel("PREDICTION")+researchSignalPanel("POSITIONING")+reportIndex()+researchVault()+'<div class="toolbar">'+Object.keys(intelKinds).map(k=>btn(k,"intelview",k,k===intelView)).join("")+'</div>'+(intelView==="X Wire"?xWirePreview():"")+(intelView==="News"?industryRssPanel()+stocktwitsNewsPanel():"")+card(intelView,rs.length?'<div class="ps-grid">'+rs.map(intelCard).join("")+'</div>':empty("No source-dated records supplied."),"Source claims, independent verification, interpretation and creator views stay distinct. Missing transcripts are not reconstructed.");}
function creatorDossier(r){
 const d=r.dossier;
 if(!d)return card("Story investigation",empty("Full story dossier not yet extracted. Existing transcript findings are below."),"A missing dossier is a research-quality gap, not evidence of no material developments.");
 const labels={event:"Events & chronology",key_player:"Key players & incentives",mechanism:"Causal mechanism",scenario:"What may happen next",asset_exposure:"Market / company exposure",verification:"Independent verification",trade_idea:"Trade ideas / levels",next_test:"Next observable test",countercase:"Countercase",change:"What changed"};
 return card("Story investigation",'<div class="inside"><p class="small">Reviewed '+esc(d.reviewedAt)+'</p><p><b>Quality receipt:</b> '+esc(d.quality)+'</p></div>'+Object.entries(labels).filter(([kind])=>d.rows.some(x=>x.kind===kind)).map(([kind,label])=>card(label,table(["Finding","Basis","Details / evidence"],d.rows.filter(x=>x.kind===kind).map(x=>[esc(x.label),esc(x.basis.replaceAll("_"," ")),esc(x.text)+(x.evidenceUrl?'<div><a href="'+esc(x.evidenceUrl)+'" target="_blank" rel="noopener noreferrer">Public source</a></div>':"")])))).join(""),"Creator views, verified facts and analyst scenarios remain separately labelled.");
}
function creatorQuality(usable,pending){
 const count=usable.filter(r=>r.dossier).length;
 return card("Research quality & feedback",'<div class="inside"><p><b>'+count+' / '+usable.length+'</b> active reviewed videos have a structured story dossier. '+pending+' discovered videos await transcript evidence. Missing findings are visible below, not silently treated as complete.</p></div>'+table(["Source","Review","Story depth","Next action"],usable.map(r=>[esc(r.publisher)+'<div>'+btn(r.title,"intel",r.id)+'</div>',esc(r.transcriptStatus),r.dossier?esc(r.dossier.rows.length+" findings"):esc("Dossier missing"),r.dossier?esc(r.dossier.quality):"Enrich existing transcript review; do not reacquire merely to fill the gap."])),"Coverage of the current filter; not a claim that all findings are correct or independently verified.");
}
function creatorSourceBlocks(r){
 const d=r.creatorDetails;
 if(!d)return card("Transcript findings",empty(r.transcriptStatus==="UNAVAILABLE"?"Transcript review unavailable. No views or trade ideas inferred.":"Detailed source extraction is not available for this record."));
 const labels={causal_link:"Causal reasoning",research_question:"Research question",catalyst:"Catalyst",countercase:"Countercase",positioning:"Positioning",article_hook:"Editorial angle",trade_idea:"Trade idea",market_view:"Market view",technical_level:"Technical level",threshold:"Trigger / threshold",market_reaction:"Market reaction"};
 return card("Market views & conditional trade logic",table(["Field","Source-derived findings"],[["Creator's argument",esc(d.logic??"Not extracted")],["Topics / assets discussed",esc(d.topics.join(" · ")||"Not extracted")],...d.notes.filter(n=>["trade_idea","market_view","technical_level","threshold","positioning"].includes(n.kind)).map(n=>[esc(labels[n.kind]??n.kind),esc(n.text)])]),"Attributed reasoning, not a new trade recommendation. Entry, target, stop and timeframe are shown only when actually documented.")
 +card("Information, statistics & views",d.claims.length?table(["Creator claim / observation","Independent verification needed"],d.claims.map(c=>[esc(c.text),esc(c.check??(c.verificationNeeded?"Verification required":"No verification target recorded"))])):empty("No individual claim checks extracted."),"Creator statements are not independently verified market facts.")
 +card("Research notes, catalysts & counterviews",d.notes.length?table(["Type","Details"],d.notes.map(n=>[esc(labels[n.kind]??n.kind.replaceAll("_"," ")),esc(n.text)])):empty("No detailed research notes extracted."),"Upstream analytical notes are distinct from the creator’s own words.");
}
function intelDetail(id){const r=snapshot.intelligence.records.find(x=>x.id===id);if(!r)return;detail(r.title,card("Source and context",'<div class="inside"><p>'+creatorHead(r)+esc(r.publisher)+' · '+esc(r.publishedAt)+'</p><p>'+esc(r.summary)+'</p><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Original source</a><p class="small">'+(r.recoveredReview?"Archived report cutoff ":"Retrieved ")+esc(r.retrievedAt)+' · '+esc(r.transcriptStatus)+'</p>'+(r.sourceReportMarker?'<p class="small">'+(r.scheduledReview?"Reviewed in ":"Recovered from ")+esc(r.sourceReportMarker)+' · '+btn("Read original research report","report",r.sourceReportMarker)+'</p>':"")+'<p><b>Why it matters:</b> '+esc(r.whyItMatters)+'</p></div>')+(r.kind==="CREATOR"?creatorDossier(r)+creatorSourceBlocks(r):"")+card("Evidence classification",r.claims.length?table(["Type","Observation","Evidence"],r.claims.map(c=>[esc(c.kind),esc(c.text),c.evidenceUrl?'<a href="'+esc(c.evidenceUrl)+'" target="_blank" rel="noopener noreferrer">Evidence</a> · '+esc(c.evidenceAt??""):"—"])):empty("No attributable observations available."))+card("Countercase and next check",'<div class="inside"><p>'+esc(r.countercase)+'</p><p><b>Next:</b> '+esc(r.nextCheck)+'</p>'+r.instruments.filter(id=>snapshot.fundamentals.companies.some(c=>c.id===id)).map(id=>btn(id,"company",id)).join(" ")+'</div>')+(r.kind==="CREATOR"?reportIndex(["CREATOR"],true):""),r.kind==="CREATOR"?"creator":"default");}
function deferred(){const tabs=later[page];if(page==="power-stack")return psPage();if(page==="market-conditions")return macroPage();if(page==="calendar")return calendarPage();if(page==="intelligence")return intelligencePage();if(page==="fundamentals")return fundamentalsPage();return '<div class="toolbar">'+tabs.map(t=>'<span class="tag">'+esc(t)+'</span>').join("")+'</div>'+card("Connection pending",empty("This page has no authorised source connected. No fictional records, values or decisions are displayed."))+(page==="power-stack"?card("Price visualisation · market pilot",'<div class="inside"><p>Shared vertical price cards; these are tracked ETF examples, not personal holdings.</p><div class="cards">'+["SPY","QQQ","SMH"].map(s=>'<button class="quote" data-instrument="'+s+'">'+rail(rowFor(s))+'</button>').join("")+'</div></div>'):"")}
function automationPanel(){
 if(!snapshot.hostedScope)return "";
 const a=snapshot.automation,m=snapshot.marketReceipt,o=snapshot.officialReceipt,v=snapshot.researchVault,now=Date.now();
 const age=(stamp,h)=>{const t=Date.parse(stamp);return !Number.isFinite(t)?"UNVERIFIED":now-t>h*3600000?"CHECK REQUIRED":"RECENT RECEIPT";};
 const w=snapshot.collectionWatchdog;
 const watchdog=w?card("Scheduled acquisition watchdog",table(["Measure","Last verified time","Status"],[
 ["Unattended commit",esc(w.lastScheduledCommitAt??"—"),esc(w.status)],
 ["Latest slot due after 90-minute grace",esc(w.expectedSlot??"—"),esc(w.status==="SCHEDULE_COMMIT_VERIFIED"?"Slot receipt present":"Not verified")],
 ["Last attributed slot",esc(w.lastScheduledSlot??"—"),esc(w.lastRunId?"Run "+w.lastRunId:"No exact run identity")],
 ["Last worker start",esc(w.lastRunStartedAt??"—"),"Actual start, not commit time"],
 ["Unattended market acquisition",esc(w.lastAcquiredMarketAt??"—"),esc(w.marketOutcome+" · grouped "+w.bulkOutcome)],
 ["Usable official refresh",esc(w.lastUsableOfficialAt??"—"),"Separate source freshness checks required"]
 ]),"Manual backfills never satisfy a scheduled slot. A successful commit is not proof of complete or fresh sources."):card("Scheduled acquisition watchdog",empty("No owner-authorized scheduled-only receipt loaded. Sign in to check; a recent manual import does not prove unattended collection."));
 return watchdog+card("Source acquisition receipts (manual or scheduled)",table(["Lane","Last receipt","Status"],[
 ["Official macro",esc(o?.asOf??"—"),esc(age(o?.asOf,14))],
 ["Twelve Data technical / quote acquisition",esc(m?.asOf??"—"),esc((m?.status??"UNVERIFIED")+" · "+age(m?.asOf,16))],
 ["Massive completed-session prices",esc(snapshot.bulkReceipt?.asOf??"—"),esc((snapshot.bulkReceipt?.status??"UNVERIFIED")+" · "+(snapshot.bulkMarket?.coveredSessions??0)+"/6 sessions · "+(snapshot.bulkMarket?.sectorCells??0)+"/33 XL cells")],
 ["Creator review bridge",esc(snapshot.creatorFeedAt??"—"),esc(snapshot.creatorFeedStatus??"UNVERIFIED")],
 ["X Wire discoveries",esc(snapshot.xWire?.asOf??"—"),esc(snapshot.xWire?.status??"UNVERIFIED")],
 ["Historical thesis memory",esc(snapshot.thesisMemory?.refreshed_at??"—"),esc(age(snapshot.thesisMemory?.refreshed_at,14))],
 ["Research reports",esc(v?.reports?.[0]?.report_day??"—"),esc(v?.status??"UNVERIFIED")],
 ["Evidence preparation",esc(snapshot.researchPreparation?.asOf??"—"),esc(snapshot.researchPreparation?.status??"UNVERIFIED")]
 ]),a?"Market schedule: "+(a.marketScheduled?"enabled":"paused")+" · "+(a.scheduledChecksPerDay===3?"Three checks daily ("+(Array.isArray(a.scheduleTimesMYT)&&a.scheduleTimesMYT.length===3&&a.scheduleTimesMYT.every(t=>typeof t==="string"&&/^\d{2}:\d{2}$/.test(t))?a.scheduleTimesMYT.join(", "):"07:00, 12:30, 18:30")+" MYT), including weekends · ":a.scheduledChecksPerDay===2?"Two checks daily (14:17 and 21:17 MYT), including weekends · ":"")+a.marketRequestCap24h+" Twelve Data requests per rolling 24h hard maximum; up to "+(a.bulkRequestCap24h??4)+" grouped Massive requests. Receipt recency does not guarantee source freshness.":"Awaiting first automated runtime receipt. Source observations retain individual dates.");
}
function refreshHealth(){const r=snapshot.refreshReceipt;return card("Last acquisition run",r?.finishedAt?'<div class="inside"><p><b>'+esc(r.status)+'</b> · '+esc(r.finishedAt)+'</p><p>'+esc(r.research)+'</p></div>'+table(["Lane / instrument","Outcome"],(r.results??[]).map(x=>[esc(x.key),esc(x.status)])):empty(snapshot.publicResearch?"Detailed private acquisition receipts are not included in this public reader. See the collection status above.":"No unified refresh receipt. Collection has not been activated."));}
function collectionStatusPanel(){
 if(!snapshot.publicResearch)return "";
 const c=snapshot.collectionSummary;
 if(!c)return card("Private collection · status unavailable",empty("No verified collection metadata in the loaded context. Public data availability is independent."));
 const hours=(Date.now()-Date.parse(c.asOf))/3600000,old=hours>16;
 const label=(v,total)=>v===null?"—":v+" / "+total;
 const rows=[["Completed-session prices",label(c.prices,c.priceTotal)],["Validated histories",label(c.histories,c.historyTotal)],["EMA coverage",label(c.dailyEma,c.historyTotal)],["Daily / weekly momentum",(c.dailyMomentum??"—")+" / "+(c.weeklyMomentum??"—")],["Matched relationships",label(c.matchedRelationships,c.relationshipTotal)]];
 return card("Private stored snapshot · "+(old?"CHECK REQUIRED":"RECENT COMMIT"),'<div class="inside"><p><b>Revision '+esc(c.revision)+'</b> · '+esc(c.asOf)+' · session '+esc(c.session)+'</p><p class="small">Market acquisition: '+esc(c.marketState)+' · '+esc(c.marketAsOf??"—")+' · official: '+esc(c.officialAsOf??"—")+'</p><p class="small">Research preparation: '+esc(c.preparationState)+' · '+esc(c.preparedAt??"—")+'</p></div>'+table(["Private collection coverage","Count"],rows.map(r=>r.map(esc))),"Operational metadata only. Counts describe the stored private snapshot, not public display rights, a fresh quote or an approved market view.");
}

/* Freshness triage v1: read-only; evidence age, access and qualification are separate. */
function decisionGapRows(s,now=Date.now()){
 const out=[],day=86400000,list=x=>Array.isArray(x)?x:[],clock=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=now?Date.parse(x):null;
 const add=(area,priority,cause,state,evidence,action,page)=>out.push({area,priority,cause,state,evidence,action,page});
 const c=s.collectionSummary,expected=s.expectedSession;
 // Owner-only technical diagnostics are independent of the public close count.
 // Require exact session/native provenance; a close bridge is not a repair.
 const authorized=!s.publicResearch||!!s.privateMarket,u=authorized?s.universeDaily:null;
 if(u&&expected&&u.session===expected&&Array.isArray(u.rows)){
  const core=["SPY","QQQ","SMH","GLD","RSP","IWM","HYG","LQD","UUP","TLT"];
  const missing=core.filter(symbol=>!u.rows.some(r=>r.symbol===symbol&&r.session===expected&&r.historySession===expected&&r.basis==="NATIVE_HISTORY"));
  if(missing.length)add("Core EMA histories","P1","CALCULATION","NATIVE RECOVERY DUE",missing.length+"/"+core.length+" core histories not native for "+expected+" · "+missing.join(", "),"Existing collector: reconcile priority histories within quotas; keep provisional signals separate","ema-scanner");
 }
 const w=authorized?s.collectionWatchdog:null;
 if(w?.status==="MISSED_OR_DELAYED")add("Collector scheduling","P1","ACQUISITION","CHECK REQUIRED","Expected slot "+(w.expectedSlot??"unknown")+"; last attributed slot "+(w.lastScheduledSlot??"unknown"),"Inspect existing scheduled and recovery receipts; a manual commit does not satisfy unattended acceptance","data-health");

 if(!expected)add("Market session","P0","ACQUISITION","UNKNOWN","Expected completed session not established","Check market calendar and collector","data-health");
 else if(!c&&s.publicResearch&&!s.privateMarket)add("Market collection","P1","ACCESS","UNKNOWN","Private collection metadata unavailable","Check Data Health; no assumption of stale exchange data","data-health");
 else if(c&&c.session!==expected)add("Market collection","P0","FRESHNESS","REVIEW DUE","Stored "+c.session+"; expected "+expected,"Refresh existing completed-session collector","data-health");
 else if(c&&Number.isSafeInteger(c.prices)&&Number.isSafeInteger(c.priceTotal)&&c.prices<c.priceTotal)add("Market collection","P1","ACQUISITION","PARTIAL",c.prices+"/"+c.priceTotal+" completed closes","Investigate uncovered instruments only","data-health");
 if(s.publicResearch&&!s.privateMarket)add("Exchange technicals","P1","ACCESS",["READ_FAILED","SESSION_MISMATCH","AUTH_FAILED"].includes(s.marketAccess)?s.marketAccess.replaceAll("_"," "):"OWNER ACCESS REQUIRED","Public coverage is not evidence of missing private history","Connect authorized data or retry existing reader","ema-scanner");
 const horizonRows=list(s.biases).flatMap(b=>list(b.horizons).map(h=>({b,h})));
 const gaps=horizonRows.filter(({h})=>h.status!=="CURRENT"||!h.assessment||(h.assessment.reviewBy&&(!(Number.isFinite(Date.parse(h.assessment.reviewBy)))||Date.parse(h.assessment.reviewBy)<=now)));
 if(gaps.length||!horizonRows.length)add("Market Compass","P1","QUALIFICATION","REVIEW DUE",gaps.length+"/"+horizonRows.length+" horizons lack current approved judgment"+(gaps.length?" · "+gaps.map(({b,h})=>b.label+" "+h.label).join(", "):""),"Review only unapproved or expired horizons; retain qualitative countercases","overview");
 const deliveryAudit=s.researchDeliveryAudit;
 if(deliveryAudit?.version===1){
  if(deliveryAudit.state!=="READABLE")add("Scheduled research delivery","P1","PUBLICATION","READ UNVERIFIED","Exact-slot receipt query unavailable or invalid","Verify existing report index/display; do not assume research failed","data-health");
  else for(const lane of [...new Set(list(deliveryAudit.rows).map(r=>r.lane))]){
   const gaps=list(deliveryAudit.rows).filter(r=>r.lane===lane&&["NO_MATCHING_REPORT","RECEIPT_CONFLICT","DELIVERED_UNAVAILABLE"].includes(r.state));
   if(gaps.length)add(gaps[0].label+" delivery","P0","PUBLICATION","CHECK REQUIRED",gaps.map(r=>r.marker+" · "+r.state.replaceAll("_"," ")).join("; "),"Existing lane / Investigation: verify actual execution, archive and exact delivery; recover once if eligible, never duplicate research","data-health");
  }
 }
 const lanes=[["MACRO","MacroPulse",1],["AI16","AI16",2],["CREATOR","Creator intelligence",2],["INVESTIGATION","Pareto investigation",1],["EVENTS","Material events",2]];
 if(s.publicResearch||s.researchVault){
  const today=Date.parse(new Date(now+8*3600000).toISOString().slice(0,10));
  for(const [lane,label,maxDays] of lanes){
   const latest=list(s.researchVault?.reports).filter(r=>r.lane===lane&&r.status!=="UNAVAILABLE"&&typeof r.report_day==="string"&&Number.isFinite(Date.parse(r.report_day))&&Date.parse(r.report_day)<=today).sort((a,b)=>b.report_day.localeCompare(a.report_day)||(Date.parse(b.loggedAt)||0)-(Date.parse(a.loggedAt)||0))[0];
   const state=s.delivery?.["report:"+lane]?.state;
   if(state==="RETAINED"||state==="UNAVAILABLE")add(label,"P1","PUBLICATION","READ DEGRADED","Reader "+state+"; report date "+(latest?.report_day??"unknown"),"Retry existing report read; do not rerun research blindly","data-health");
   else if(!latest)add(label,"P1","ACQUISITION","UNKNOWN","No readable report date","Check existing research lane and publication receipt","intelligence");
   else if(now-(clock(latest.loggedAt)??(Date.parse(latest.report_day)+day-8*3600000))>=maxDays*day)add(label,"P1","FRESHNESS","REVIEW DUE","Report day "+latest.report_day+"; archive age only, not observation or missed slot","Review material evidence; verify actual eligible schedule separately","intelligence");
   else if(latest.status!=="COMPLETE")add(label,"P2","QUALIFICATION","PARTIAL","Latest "+latest.status+" report · "+latest.report_day,"Read limitations; elevate only decision-changing gaps","intelligence");
  }
 }
 const metrics=list(s.macro?.metrics),critical=["US_HY_OAS","US_CCC_OAS","US10Y_REAL","US10Y"],missingCritical=critical.filter(id=>{const m=metrics.find(x=>x.id===id);return !m||!Number.isFinite(m.value)||["UNAVAILABLE","STALE_OR_LAGGED"].includes(m.status);});
 const creditMissing=missingCritical.filter(id=>["US_HY_OAS","US_CCC_OAS"].includes(id)),ratesMissing=missingCritical.filter(id=>!creditMissing.includes(id));
 if(metrics.length&&creditMissing.length)add("Recovery confirmation","P1","QUALIFICATION","DIRECT CREDIT UNCONFIRMED",creditMissing.join(", ")+" unavailable or lagged","Check permitted direct OAS evidence; do not retry a rights-gated source or treat ETF proxies as OAS","market-conditions");
 if(metrics.length&&ratesMissing.length)add("Official rates freshness","P1","ACQUISITION","PARTIAL",ratesMissing.join(", ")+" unavailable or lagged","Check existing Treasury/FRED refresh receipts and observation dates","market-conditions");
 if(metrics.length){const gaps=metrics.filter(m=>!Number.isFinite(m.value)||["UNAVAILABLE","STALE_OR_LAGGED"].includes(m.status));if(gaps.length)add("Macro metric breadth","P2","ACQUISITION","PARTIAL",gaps.length+"/"+metrics.length+" missing or lagged; not all decision-critical","Prioritize only metrics tied to active theses; do not blindly refill all","market-conditions");}
 const creators=list(s.intelligence?.records).filter(r=>r.kind==="CREATOR"&&clock(r.publishedAt)!==null),pending=creators.filter(r=>!["FULL","PARTIAL"].includes(r.transcriptStatus));
 if(pending.length)add("Creator transcript backlog","P2","ACQUISITION","PENDING",pending.length+" discovered videos without usable transcript","Creator lane: prioritize eligible new material videos under existing caps","creator-intelligence");
 const hp=s.hotpicksV2?.watches;
 if(hp){const rows=list(hp.rows),due=rows.filter(r=>r.displayState==="REVIEW_DUE"||Date.parse(r.reviewBy)<=now);
  if(hp.state==="CONFLICT")add("Hotpicks","P0","QUALIFICATION","CONFLICT","Conflicting research editions","Resolve source conflict before using rankings","hotpicks");
  else if(hp.state==="REVIEW_DUE"||Date.parse(hp.validUntil)<=now||due.length)add("Hotpicks","P1","FRESHNESS","REVIEW DUE",due.length+" watches due; edition "+(hp.asOf??"unknown"),"Recheck dated watches and invalidations","hotpicks");
  else if(rows.length&&!rows.some(r=>r.displayState==="CONDITIONAL_SETUP"))add("Hotpicks","P2","QUALIFICATION","NO QUALIFIED SETUP",rows.length+" watches; no qualified conditional setup (valid outcome)","Check specific promising candidates only; never force a setup","hotpicks");
 }else if(s.publicResearch)add("Hotpicks","P1","PUBLICATION","UNKNOWN","No validated watch edition loaded","Check existing investigation output and reader","hotpicks");
 const q=s.quantReadiness;
 if(q&&Array.isArray(q.rows)){
  const blockers=q.rows.filter(r=>list(r.blockers).length);
  if(q.session!==expected||clock(q.checkedAt)===null)add("Quant Lab","P0","FRESHNESS","REVIEW DUE","Readiness session "+(q.session??"unknown")+"; expected "+(expected??"unknown"),"Reconcile existing frozen-protocol receipt","quant-lab");
  else if(blockers.length)add("Quant Lab","P0","CALCULATION","BLOCKED",blockers.map(r=>r.symbol+": "+list(r.blockers).join("/")).join("; "),"Repair only failed histories and structural checks; qualification remains separate","quant-lab");
  if(q.signalPresence==="UNKNOWN")add("Quant signal qualification","P0","QUALIFICATION","UNVERIFIED","Structural readiness is not proof of a signal","Require independent adjustment parity and frozen measurement/qualification evidence","quant-lab");
 }else if(s.publicResearch)add("Quant Lab","P1","ACCESS","UNKNOWN","Authorized readiness receipt not loaded","Inspect owner receipt; do not infer missing histories","quant-lab");
 return out.sort((a,b)=>a.priority.localeCompare(b.priority));
}
/* End freshness triage v1 */
// Mutually exclusive triage buckets, not a synthetic system-health score.
// Normal signed-out access, bounded optional evidence and valid no-setup outcomes
// cannot inflate the actionable incident count. Quant remains a scoped gate.
function decisionHealthGroups(rows){
 const groups={core:[],review:[],qualification:[],access:[],background:[]};
 for(const r of rows){
  const key=r.cause==="ACCESS"?"access":r.area.startsWith("Quant")?"qualification":r.priority==="P2"?"background":r.priority==="P0"?"core":r.cause==="QUALIFICATION"?"qualification":"review";
  groups[key].push(r);
 }
 return groups;
}
function decisionGapPanel(s,expanded=false){
 if(!expanded)return freshnessShortcut(s);
 const rows=decisionGapRows(s),g=decisionHealthGroups(rows);
 const heads=["Area / state","Observed gap","Next action"];
 const body=items=>{
  if(!items.length)return empty("No such issues detected in loaded evidence.");
  const rows=items.map(x=>[esc(x.area+" · "+x.state),esc(x.evidence),esc(x.action)+" "+btn("Open","page",x.page)]);
  return '<table class="decision-gap-table" role="table"><thead><tr role="row">'+heads.map(h=>'<th role="columnheader" scope="col">'+esc(h)+'</th>').join("")+'</tr></thead><tbody role="rowgroup">'+rows.map(row=>'<tr role="row">'+row.map((value,i)=>'<td role="cell"><span class="gap-label" aria-hidden="true">'+esc(heads[i])+'</span>'+value+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
 };
 const sub=(title,items,open=false)=>'<details class="story-row decision-gap-group"'+(open?' open':'')+'><summary><b>'+esc(title)+'</b> · '+items.length+'</summary>'+body(items)+'</details>';
 return card("Freshness & decision gaps",'<div class="inside"><div class="regime-counts"><span>'+g.core.length+' critical blockers</span><span>'+g.review.length+' acquisition / freshness reviews</span><span>'+g.qualification.length+' scoped qualification gates</span><span>'+g.access.length+' access states</span></div><p class="small">No composite health score. Counts are detected issues, not incident tickets. Missing data, unqualified research, access and a valid no-trade outcome are distinct.</p>'+sub("Critical decision blockers",g.core,!!g.core.length)+sub("Acquisition, calculation & delivery",g.review,!!g.review.length)+sub("Research & Quant qualification",g.qualification)+sub("Access & permissions",g.access)+sub("Background reviews / valid no-setup outcomes",g.background)+'</div>',"Read-only triage · existing collector and research lanes retain their own schedules, quotas and closure tests.");
}

function gapResolutionPanel(s){
 const g=s.gapHistory;
 if(!g||!g.receipts)return card("Gap resolution history",empty("No structured gap-review receipts in the loaded research reports. This is not evidence that gaps were resolved."),"Read-only report history; no new collection.");
 const lines=g.rows.map(x=>[esc(x.priority+" · "+x.product+" · "+x.area),esc(x.state+(x.due?" · REVIEW DUE":"")),esc(x.owner+" · "+x.cause),esc(x.evidence)+"<p class=\"small\">"+esc(x.sourceDate??"No source date")+" · "+esc(x.verification)+"</p>",esc(x.closureTest)+(x.reviewBy?"<p class=\"small\">Review by "+esc(x.reviewBy)+"</p>":""),btn("Report","report",x.marker)+(x.linked?" "+btn("Prior","report",x.priorMarker):"")]);
 return card("Gap resolution history",'<div class="inside"><p><b>'+esc(g.open)+' open/review · '+esc(g.reportedResolved)+' linked reported closures · '+esc(g.unlinked)+' unlinked closure claims · '+esc(g.reviewDue)+' due</b></p><p class="small">'+esc(g.receipts)+' loaded receipts · '+esc(g.invalid)+' rejected · '+esc(g.conflicts)+' conflicts. Absence in a later report does not close a gap.</p></div>'+table(["Gap","State","Owner / cause","Dated evidence","Closure test","Research"],lines),"Bounded retained report window only. Linked analyst-reported closure is not independent browser verification or a lifetime success rate.");
}

function keylessFeedHealth(){if(snapshot.publicResearch)return "";const a=snapshot.keylessSocial,b=snapshot.keylessMacro;if(!a&&!b)return "";const entries=[...Object.entries(a??{}),...Object.entries(b??{})];return card("Keyless research feed health",table(["Source","Status","Attempt UTC","Success UTC"],entries.map(([id,r])=>[esc(id),esc(r?.status??"UNAVAILABLE"),esc(r?.attemptedAt??"Not attempted"),esc(r?.successAt??"No verified retrieval")])),"Source observation time is distinct from acquisition. A successful code deployment is not proof of source coverage.");}
function scheduledResearchDeliveryPanel(s){
 const a=s.researchDeliveryAudit;
 if(!a||a.version!==1)return card("Scheduled research delivery",empty("Exact-slot receipt check unavailable."));
 const groups=[...new Set(a.rows.map(r=>r.lane))];
 const rows=groups.map(lane=>{
  const slots=a.rows.filter(r=>r.lane===lane);
  const n=slots.filter(r=>["DELIVERED","DELIVERED_LATE","RECOVERED_REPORT","DELIVERED_UNAVAILABLE"].includes(r.state)).length;
  return [esc(slots[0].label),esc(n+"/"+slots.length),slots.map(r=>'<div class="small">'+esc(r.day+" "+r.time+" MYT · "+r.state.replaceAll("_"," "))+(r.reportStatus?" · "+esc(r.reportStatus):"")+(r.loggedAt?" · logged "+esc(r.loggedAt):"")+(r.reportMarker?" "+btn("Report","report",r.reportMarker):"")+"</div>").join("")];
 });
 return card("Scheduled research delivery · rolling 24 hours",'<div class="inside"><p><b>'+esc(a.delivered)+' / '+esc(a.expected)+' exact-slot reports</b> · '+esc(a.missing)+' missing · '+esc(a.unverified)+' unverified</p><p class="small">Checked '+esc(a.checkedAt)+' · '+esc(a.state)+'. A report marker is delivery evidence, not proof of independent research, source freshness or unattended execution.</p></div>'+table(["Lane","Receipts","Due slots / outcome"],rows),"90-minute grace; exact primary or R1 recovery markers with stored report body. Manual supplements do not fill a scheduled slot. Missing receipt means verify execution/intentional no-update, not automatic rerun.");
}
function deliveryPage(){const cf=creatorFreshness();return scheduledResearchDeliveryPanel(snapshot)+researchDelivery()+overviewEvidenceGroup("Research qualification",reviewConflictPanel()+gapResolutionPanel(snapshot)+creatorQuality(cf.active,cf.pending.length));}
function health(){
 const s=snapshot,rows=s.rows??[],coverage=s.macro?.coverage??{},research=s.researchCoverage??{};
 const counts=card("Coverage · not a health score",'<div class="inside"><p><b>'+esc(research.current??"—")+' / 18 approved current outlooks</b> · '+esc(coverage.available??"—")+' / '+esc(coverage.total??"—")+' macro metrics latest for source cadence.</p><p>'+esc(coverage.lagged??"—")+' lagged · '+esc(coverage.missing??"—")+' missing macro metrics. Missing optional inputs do not establish a critical decision failure.</p></div>');
 const market=card(s.publicResearch&&!s.privateMarket?"Public cash-equity / ETF display coverage":"Price versus technical coverage",'<div class="inside"><p>Completed-session prices: <b>'+esc(s.priceCoverage?.available??rows.filter(r=>r.price!==null&&r.session===s.expectedSession).length)+' / '+esc(s.priceCoverage?.total??rows.length)+'</b> · validated histories: <b>'+esc(s.coverage?.available??"—")+' / '+esc(s.coverage?.total??"—")+'</b></p><p>A closing price alone does not establish EMA or momentum readiness. Public display rights are separate from private ingestion.</p></div>');
 return decisionGapPanel(snapshot,true)+counts+card("Research delivery",'<div class="inside">'+btn("Open scheduled delivery & qualification","page","research-delivery")+'</div>')+collectionStatusPanel()+technicalRefreshHealth()+market+
 overviewEvidenceGroup("Scheduled execution and source receipts",automationPanel()+refreshHealth()+macroReceiptPanel())+
 overviewEvidenceGroup("Instrument and provider diagnostics",brokerEvidencePanel("market")+card("Compass quote coverage",table(["Market","Provider","Price","Status","Observed"],(s.compassQuotes??[]).map(q=>[esc(q.id),esc(q.provider),fmt(q.price),esc(q.status),esc(q.observedAt??"—")])))+card("Acquisition and calculation",table(["Instrument","Quote status","Quote time","History state","History session","Reason"],rows.map(r=>[ticker(r),esc(quoteStatus(r)),esc(quoteTime(r)),stateTag(r),esc(r.session??"—"),esc(r.reason)]))))+
 overviewEvidenceGroup("Supporting source diagnostics",keylessFeedHealth()+sentiSenseHealth()+officialExtensionsPanel()+publicOpportunityPanel());
}
const descriptions={hotpicks:"Stocks, FX, indices, commodities and crypto to trade or watch. Curated first; discovery and story angles below.",screener:"Discover ideas from cached market conditions; no request-time data collection.",overview:"A concise read of the market, with evidence one click away.",markets:"Full completed-session US market universe. Technical and indicative data remain separate.","ema-scanner":"Inspect exact completed-bar EMA levels and readiness.",divergences:"Relative performance first; matched observations only.","data-health":"Acquisition, calculation, retrieval and persistence are different things."};
function marketAccessLine(s,p){
 if(!["markets","ema-scanner","screener","market-conditions"].includes(p))return "";
 const valid=s.priceCoverage?.available??s.rows.filter(r=>Number.isFinite(r.price)&&r.session===s.expectedSession).length,total=s.priceCoverage?.total??s.rows.length;
 if(s.privateMarket&&p==="markets"){const tape=marketTapeModel(s);return '<p class="small">Full grouped market tape · '+esc(tape.current)+' / '+esc(tape.total)+' closes · '+esc(tape.session)+' · revision '+esc(s.privateMarket.revision)+' · core scanner '+esc(valid)+' / '+esc(total)+'<\/p>';}
 if(s.privateMarket)return '<p class="small">Exchange closes · '+esc(valid)+' / '+esc(total)+' · '+esc(s.privateMarket.session)+' · revision '+esc(s.privateMarket.revision)+(s.privateMarket.stale?" · snapshot older than 24h":"")+'</p>';
 if(!s.publicResearch||valid>=total&&total>0)return "";
 const m=s.collectionSummary,available=m&&m.session===s.expectedSession&&Number.isSafeInteger(m.prices)&&Number.isSafeInteger(m.priceTotal)?' · protected collector '+esc(m.prices)+' / '+esc(m.priceTotal)+' · '+esc(m.session):"";
 const state=s.marketAccess??"SIGNED_OUT",message=state==="READ_FAILED"?"Exchange snapshot read failed. Refresh to retry.":state==="SESSION_MISMATCH"?"Exchange snapshot session does not match the expected session.":state==="CONNECTING"?"Connecting authorized exchange data…":state==="AUTH_FAILED"?"Exchange sign-in unsuccessful. Retry authorized access.":"Exchange closes · owner access required";
 const action=["SIGNED_OUT","AUTH_FAILED"].includes(state)?' '+btn("Connect exchange data","exchangeaccess","yes"):["READ_FAILED","SESSION_MISMATCH"].includes(state)?' '+btn("Retry","exchangeretry","yes"):"";
 return '<div class="small market-access-line">'+esc(message)+available+action+'</div>';
}
/* Financial stress meter v1: no provider calls, no invented composite. */
function financialStressModel(s,now=Date.now()){
 const ids=["STLFSI4","NFCI","ANFCI"],ownerAccess=["CONNECTED","SESSION_MISMATCH"].includes(s?.marketAccess),feed=s?.publicResearch?(ownerAccess?s.ownerFinancialStress:null):s?.keylessMacro?.financialStress,at=Date.parse(feed?.successAt??""),day=86400000;
 const ready=feed?.status==="UPDATED"&&Number.isFinite(at)&&at<=now&&now-at<=10*day&&feed?.value?.basis==="WEEKLY_CURRENT_VINTAGE";
 const source=ready&&Array.isArray(feed.value.series)?feed.value.series:[];
 const valid=(p)=>{const t=Date.parse(p?.date??"");return typeof p?.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===p.date&&new Date(t).getUTCDay()===5&&t<=at&&Number.isFinite(p.value)&&Math.abs(p.value)<=100;};
 const rows=ids.map(id=>{
  const matches=source.filter(x=>x?.id===id),r=matches.length===1?matches[0]:null,p=r?.latest;
  if(!valid(p)||now-Date.parse(p.date)>14*day)return {id,value:null,date:null,delta:null,history:[]};
  const obs=Array.isArray(r.observations)?r.observations.filter(x=>valid(x)&&x.date<=p.date):[];
  const prior=obs.filter(x=>Date.parse(p.date)-Date.parse(x.date)===7*day);
  const history=[...new Map(obs.map(x=>[x.date,x])).values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-26);
  return {id,value:p.value,date:p.date,delta:prior.length===1?p.value-prior[0].value:null,history};
 });
 const main=rows[0],available=main.value!==null,trend=main.delta===null?"Trend unavailable":Math.abs(main.delta)<0.0005?"Steady":main.delta>0?"Rising":"Easing";
 const utcDay=new Date(now);utcDay.setUTCHours(0,0,0,0);const sinceThursday=(utcDay.getUTCDay()+3)%7;const expectedWeek=new Date(+utcDay-(sinceThursday+6)*day).toISOString().slice(0,10);
 for(const row of rows)row.behindRelease=!!row.date&&row.date<expectedWeek;
 return {rows,main,available,trend,expectedWeek,behindRelease:rows.some(x=>x.behindRelease),coverage:rows.filter(x=>x.value!==null).length,label:!available?"Unavailable":main.value<0?"Below average":main.value>0?"Above average":"At average",reason:s?.publicResearch&&!ownerAccess?"Sign in for private data":!ready?"Awaiting verified weekly data":"Current stress reading unavailable"};
}
function stressNumber(v){return Number.isFinite(v)?(v>0?"+":"")+v.toFixed(2):"—";}
function stressRail(v){
 const position=Number.isFinite(v)?Math.max(0,Math.min(100,(v+2)/4*100)):null;
 return '<span class="stress-rail'+(position===null?' stress-rail-empty':'')+'" aria-hidden="true"><i class="stress-zero"></i>'+(position===null?'':'<i class="stress-marker" style="left:'+position+'%"></i>')+'</span>';
}
function financialStressShortcut(s){
 if(!financialStressModel(s).available)return "";
 const m=financialStressModel(s);
 return '<button type="button" data-page="market-conditions" data-macroview="Financial stress" class="stress-shortcut" aria-label="Open Financial stress in Market Conditions"><span class="small">US financial stress</span><b>'+esc(m.available?m.label+" · "+stressNumber(m.main.value):m.label)+'</b>'+stressRail(m.main.value)+'<span class="small">'+esc(m.available?m.trend+" · "+m.main.date+(m.main.behindRelease?" · prior release":""):m.reason)+'</span></button>';
}
function financialStressChart(r){
 const h=r.history;if(h.length<2)return '<span class="small">History unavailable</span>';
 const lo=Math.min(0,...h.map(x=>x.value)),hi=Math.max(0,...h.map(x=>x.value)),span=Math.max(0.01,hi-lo),start=Date.parse(h[0].date),end=Date.parse(h[h.length-1].date);
 const y=v=>48-(v-lo)/span*42;
 const points=h.map(x=>(4+(Date.parse(x.date)-start)/Math.max(1,end-start)*152).toFixed(2)+","+y(x.value).toFixed(2)).join(" ");
 return '<svg class="stress-spark" viewBox="0 0 160 54" role="img" aria-label="Last '+h.length+' weekly observations for '+esc(r.id)+' with zero reference"><line x1="4" x2="156" y1="'+y(0)+'" y2="'+y(0)+'" stroke="currentColor" opacity=".35" stroke-dasharray="3 3"/><polyline points="'+points+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
}
function financialStressPanel(s){
 if(!financialStressModel(s).available)return "";
 const m=financialStressModel(s),labels={STLFSI4:"Market stress",NFCI:"Financial conditions",ANFCI:"Conditions adjusted for economy"},reading=r=>r.value===null?"Unavailable":r.id==="STLFSI4"?(r.value<0?"Below average stress":r.value>0?"Above average stress":"At average stress"):(r.value<0?"Looser than benchmark":r.value>0?"Tighter than benchmark":"At benchmark");
 const top='<div class="stress-detail-top"><div><div class="small">St. Louis Fed Financial Stress Index</div><strong>'+esc(m.available?stressNumber(m.main.value):"Unavailable")+'</strong><p>'+esc(m.available?m.label+" stress · "+m.trend:m.reason)+'</p></div><div>'+stressRail(m.main.value)+'<div class="stress-scale"><span>−2</span><span>0 · average</span><span>+2</span></div><p class="small">Visual scale only; values outside ±2 stay at the edge. Actual index value is shown above.</p></div></div>';
 const tiles='<div class="stress-detail-grid">'+m.rows.map(r=>'<article class="stress-detail-tile"><div class="small">'+esc(labels[r.id])+' · '+esc(r.id)+'</div><b>'+stressNumber(r.value)+'</b><div>'+esc(reading(r))+'</div>'+financialStressChart(r)+'<p class="small">Week ending '+esc(r.date??"—")+(r.behindRelease?' · prior release window':"")+' · weekly change '+stressNumber(r.delta)+'</p><a href="https://fred.stlouisfed.org/series/'+r.id+'" target="_blank" rel="noopener noreferrer">Source series</a></article>').join("")+'</div>';
 const interpretation=m.available?(m.main.value>0?"Above-average stress is a caution flag; check credit spreads, yields and breadth before treating it as a risk-off regime.":m.main.value<0?"Below-average stress is supportive context, but does not establish broad risk-on. Check credit spreads and market leadership.":"Stress is at its historical reference; confirm direction with credit, breadth and leadership."):"No qualified stress conclusion. Missing data is not low stress.";
 return card("US financial stress · weekly",'<div class="inside">'+top+tiles+'<p><b>Recovery confirmation:</b> '+esc(interpretation)+'</p><p class="small">'+m.coverage+'/3 dated series · '+(m.behindRelease?'Some observations precede the usual weekly release window (check holiday schedules). ':"")+'Current vintage, not a real-time reading. The NFCI and ANFCI are related conditions measures, not independent votes. No composite score or automatic rank adjustment.</p>'+btn("Credit, yields & macro conditions","macroview","Conditions")+' '+btn("Data health","page","data-health")+'</div>',"Source-defined zero reference. US financial stress, not the global OFR index.")+structuralContextPanel(s,"stress",["SPY","QQQ","IWM","GLD","SLV"]);
}
/* End financial stress meter v1 */
function freshnessShortcut(s){
 const g=decisionHealthGroups(decisionGapRows(s));
 return '<button type="button" data-page="data-health" aria-label="Open Data Health for freshness and decision gaps" class="freshness-shortcut"><span class="small">Freshness &amp; decision gaps</span><br><b>'+g.core.length+' critical · '+g.review.length+' review</b><br><span class="small">'+g.qualification.length+' qualification · '+g.access.length+' access</span></button>';
}
// Disclosure state belongs to the rendered page, not to the snapshot or tab selection.
function disclosureEntries(root){
 const seen=new Map(), keys=new Map();
 return Array.from(root.querySelectorAll("details")).map(node=>{
  const summary=node.querySelector(":scope > summary");
  const label=(summary?.textContent??"").trim().replace(/\s+/g," ").replace(/ · \d+$/,"");
  const parent=node.parentElement?.closest("details");
  const card=node.closest("section.card");
  const article=node.closest("article");
  const context=[card?.querySelector(":scope > .card-head h2")?.textContent??"",article?.querySelector(".ps-top b,.condition-visual-head b,h3")?.textContent??""];
  const base=JSON.stringify([keys.get(parent)??"",...context,label]);
  const ordinal=seen.get(base)??0;seen.set(base,ordinal+1);
  const key=JSON.stringify([base,ordinal]);keys.set(node,key);
  return [key,node];
 });
}
function readDisclosures(root){return new Map(disclosureEntries(root).map(([key,node])=>[key,node.open]));}
function restoreDisclosures(root,state){for(const [key,node] of disclosureEntries(root)){if(state.has(key))node.open=state.get(key);}}
function render(){
 const content=$("content"),nav=$("nav");
 // Markup-only readers do not expose interactive DOM state.
 if(!content.dataset||typeof content.querySelectorAll!=="function"||typeof nav.querySelector!=="function")return renderPage();
 const samePage=content.dataset.renderedPage===page;
 const state=samePage?readDisclosures(content):new Map();
 const adminOpen=nav.querySelector("details")?.open===true;
 const focused=document.activeElement;
 const focusedData=samePage&&focused?.tagName==="BUTTON"&&content.contains(focused)?JSON.stringify(focused.dataset):null;
 renderPage();
 content.dataset.renderedPage=page;
 restoreDisclosures(content,state);
 if(adminOpen){const admin=nav.querySelector("details");if(admin)admin.open=true;}
 if(focusedData){const button=Array.from(content.querySelectorAll("button")).find(b=>JSON.stringify(b.dataset)===focusedData&&b.getClientRects().length);button?.focus({preventScroll:true});}
}
function renderPage(){const p=pages.find(p=>p.id===page);$("crumb").textContent=p.group+" / "+navLabel(p.label);$("nav").innerHTML=navigationMarkup(page);const head='<div class="head"><div class="eyebrow">Pareto / '+p.group+'</div><div class="page-heading-row"><h1>'+esc(page==="overview"?"Market overview":navLabel(p.label))+'</h1>'+(snapshot&&page==="overview"?'<div class="overview-shortcuts">'+decisionGapPanel(snapshot)+'</div>':"")+'</div><p>'+esc(({"technicards-watch":"International rates and dollar confirmation.","economic-watch":"Economic trends and release surprises, with separate dated asset assessments.","market-compass":"Six core markets, three horizons, independent thesis and evidence.","research-delivery":"Existing scheduled report receipts and reader qualification; no new retrievals.","xl-etfs":"Compare all 11 US sector ETFs by time frame and benchmark."})[page]??descriptions[page]??"Independent research and decision records.")+'</p></div>'+familyNavigation(page);if(!snapshot&&page==="hotpicks"){$("content").innerHTML=head+hotpicksPage();return;}if(!snapshot){$("content").innerHTML=head+empty(failure?"Data reader unavailable. Refresh to retry.":"Loading snapshot…");return;}$("content").innerHTML=head+(retainedRefreshAt?'<div class="note">'+(page==="data-health"?'<b>RETAINED SNAPSHOT · refresh unsuccessful</b> · '+esc(retainedRefreshAt):'<b>Previous observations</b> · A newer market assessment is unavailable.')+'</div>':"")+marketAccessLine(snapshot,page)+(["markets","screener","ema-scanner","changes","divergences"].includes(page)?dailyClosePanel(snapshot):"")+(page==="data-health"?'<div class="note">'+esc(snapshot.hostedNotice??"Local source-dated reader")+'</div>':'<p class="small">Latest expected completed session: '+esc(snapshot.expectedSession??"Not established")+'. Quotes and research may have different observation dates.</p>')+({"technicards-watch":rateWatch,"economic-watch":watchDesk,"xl-etfs":()=>sectorComparison(false),overview:v05Overview,"market-compass":v05Compass,"research-delivery":deliveryPage,hotpicks:hotpicksPage,markets,screener:screenerPage,"ema-scanner":v05Ema,divergences,"changes":changesPage,"thesis-monitor":thesisPage,"creator-intelligence":creatorPage,"quant-lab":quantPage,"research-tools":toolsPage,"data-health":health}[page]??deferred)();}
function navigate(p){p=canonicalPage(p);if(!pages.some(x=>x.id===p))return;page=p;location.hash=p;search="";creatorDay=null;$("search").value="";$("sidebar").classList.remove("open");if($("drawer").open)$("drawer").close();render();}
function detail(title,body,layout="default"){$("drawer").classList.toggle("creator-source-drawer",layout==="creator");$("detail").innerHTML='<div class="detail-head"><h2>'+esc(title)+'</h2>'+btn("Close","close","yes")+'</div>'+body;if(!$("drawer").open)$("drawer").showModal();}
function retainedClosePerformance(symbol){
 const tape=marketTapeModel(snapshot),r=tape.rows.find(x=>x.symbol===symbol&&x.close!==null);
 if(!r)return "";
 const rows=(snapshot.bulkMarket?.rows??[]).filter(x=>x.symbol===symbol&&x.session===tape.session&&x.status==="COMPLETED_CLOSE"&&x.source===tape.source&&x.close===r.close);
 if(rows.length!==1||!rows[0].longReturns)return "";
 return card("Extended price performance",table(["Window","Price return"],[21,63].map(n=>[n+" sessions",pct(rows[0].longReturns[n])])),"Same-source unadjusted grouped closes · "+esc(tape.session)+" · "+esc(snapshot.bulkMarket.retainedSessions??0)+" retained sessions across the universe. Missing sessions suppress returns; split/distribution effects may distort comparisons.");
}
function instrument(s){const r=rowFor(s);if(!r){const x=marketTapeModel(snapshot).rows.find(r=>r.symbol===s);if(x)detail(x.symbol+" · completed-session close",card("Market performance",table(["Session","Close (USD)","1D","3D","5D"],[[esc(x.session),fmt(x.close),...[1,3,5].map(n=>pct(x.returns[n]))]]),"Grouped price series. Native EMA history is not implied.")+retainedClosePerformance(s)+card("Price structure",priceStructureCard({symbol:x.symbol,session:x.session,price:x.close},true)));return;}detail(r.symbol+" · "+r.label,card("Latest price and daily trend",'<div class="inside">'+quote(r)+equityClosePath(r)+'</div>'+compactDailyTrend(r)+priceStructureCard(r,true))+card("Performance",table(["Window","Return"],[1,3,5].map(n=>[n+"D",pct(r.returns?.[n])])) )+retainedClosePerformance(s)+card("EMA conditions",table(["Frame","Period","State","EMA"],(r.scan?.observations??[]).filter(b=>b.frame==="D"&&[20,50].includes(b.period)).map(b=>[esc(b.frame),b.period,esc(b.warmup),fmt(b.ema)])))+card("Stoch RSI · daily",momentumTable({...r,momentum:r.momentum.filter(m=>m.frame==="D")}),"D-line zone and K/D changes; not trade signals.")+card("Source",'<div class="inside">'+esc(r.reason)+'<p>'+esc(displayQuote(r)?displayQuote(r).source+" · "+displayQuote(r).observedAt : r.sourceUrl??"No observation")+'</p>'+esc(r.session??"—")+'</div>')+btn(pins.includes(s)?"Remove workspace pin":"Pin quote","pin",s));}
function workspace(){detail("My workspace",'<p>Up to eight local quote blocks. No account data stored.</p><div class="cards">'+pins.filter(s=>rowFor(s)).map(s=>'<section class="card"><div class="inside">'+rail(rowFor(s))+btn("Remove","pin",s)+'</div></section>').join("")+'</div>'+empty(pins.length?"Pin more instruments from their detail drawers.":"No pinned quotes."));}
let refreshSequence=0;
async function refresh(){
 const seq=++refreshSequence;
 try{
  let next;if(typeof window.paretoReadSnapshot==="function")next=await window.paretoReadSnapshot();else{const r=await fetch("/api/snapshot",{cache:"no-store"});if(!r.ok)throw Error();next=await r.json();}
  if(seq!==refreshSequence)return;
  if(!next||!Array.isArray(next.rows)||!Array.isArray(next.biases)||!next.macro||!next.calendar)throw Error("Invalid snapshot");
  snapshot=next;failure=false;retainedRefreshAt=null;
  // Retain only already-public curated report projections, never owner prices.
  if(next.publicResearch===true)hotpicksLastPublic={hotpicksV2:next.hotpicksV2,ideasToday:next.ideasToday,expectedSession:next.expectedSession};
 }catch{
  if(seq!==refreshSequence)return;
  // Never blank the public desk on a transient assembly/read failure.
  // Do not retain local/account snapshots or cache any data on disk.
  if(snapshot?.publicResearch===true&&!snapshot.privateMarket){retainedRefreshAt=new Date().toISOString();failure=false;}
  else{snapshot=null;failure=true;retainedRefreshAt=null;}
 }
 render();
}
window.addEventListener("pareto-auth-change",()=>{++refreshSequence;++bursaQuoteEpoch;bursaQuoteState.clear();snapshot=null;retainedRefreshAt=null;failure=false;if($("drawer").open)$("drawer").close();render();refresh();});
document.addEventListener("error",e=>{const img=e.target;if(img?.tagName==="IMG"&&img.closest(".creator-head,.creator-banner"))img.hidden=true;},true);
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;if(d.moverjump){
 if(page!=="overview")navigate("overview");
 $("sidebar").classList.remove("open");
 const target=$("market-movers");
 if(target){
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"start"});
  window.scrollBy(0,-document.querySelector("header").offsetHeight-8);
 }
 }else if(Object.hasOwn(moverGroups,d.movergroup)||[1,3,5].includes(Number(d.moverwindow))){
 if(d.movergroup)moverGroup=d.movergroup;else moverWindow=Number(d.moverwindow);
 render();
 }else if(d.exchangeaccess){$("auth-open")?.click();}else if(d.exchangeretry){refresh();}else if(d.page){if(d.page==="market-conditions"&&macroTabs.includes(d.macroview))macroView=d.macroview;if(d.technicards==="yes"){emaLayout="Cards";group="All";momentumFilter="All";}navigate(d.page);if(d.technicards==="yes")$("technicards-grid")?.scrollIntoView({block:"start"});}else if(d.hpfilter&&Object.hasOwn(hpFilters,d.hpfilter)){hotpicksFilter=d.hpfilter;render();}else if(d.hpdirection&&Object.hasOwn(hpDirections,d.hpdirection)){hpDirection=d.hpdirection;render();}else if(d.hpgroup&&hpGroupModes.includes(d.hpgroup)){hpGroupBy=d.hpgroup;render();}else if(d.hprank&&hpRankTabs.some(t=>t[0]===d.hprank)){hpRankTab=d.hprank;render();document.getElementById("hp-rank-control")?.scrollIntoView({block:"start"});}else if(d.hpreset){hotpicksFilter="All";hpDirection="All";hpGroupBy="Rank";hpRankTab="a";search="";$("search").value="";render();}else if(d.hpjump&&/^[a-z0-9-]+$/.test(d.hpjump)){document.getElementById("hp-section-"+d.hpjump)?.scrollIntoView({block:"start"});}else if(d.hpticker){Array.from(document.querySelectorAll("[data-hp-pick]")).find(x=>x.dataset.hpPick===d.hpticker)?.scrollIntoView({block:"start"});}else if(d.brokerextra){loadBrokerExtra(d.brokerextra);}else if(d.bursaquote){requestBursaQuote(d.bursaquote);}else if(d.instrument)instrument(d.instrument);else if(d.macroview&&macroTabs.includes(d.macroview)){macroView=d.macroview;if(page!=="market-conditions")navigate("market-conditions");else render();}else if(d.creatorview){creatorView=d.creatorview;creatorDay=null;render();}else if(d.creatorname){creatorName=d.creatorname;creatorDay=null;render();}else if(d.creatorday){creatorDay=d.creatorday==="latest"?null:d.creatorday;render();}else if(d.queuestudy){queueStudy(d.queuestudy);}else if(d.removestudy){studies=studies.filter(x=>x.id!==d.removestudy);render();}else if(d.momfilter){momentumFilter=d.momfilter;render();}else if(d.emalayout&&["Cards","Table"].includes(d.emalayout)){emaLayout=d.emalayout;render();}else if(d.emaframe==="D"){emaFrame="D";render();}else if(d.pslayout){psLayout=d.pslayout;render();}else if(d.calc){calculate(d.calc);}else if(d.bias)biasDetail(d.bias);else if(d.psview){psView=d.psview;render();}else if(d.pscategory){psCategory=d.pscategory;render();}else if(d.psitem){if(snapshot.portfolio.items.some(i=>i.id===d.psitem))psDetail(d.psitem);else if(d.psitem.startsWith("US:"))instrument(d.psitem.slice(3));}else if(d.fundview){fundView=d.fundview;render();}else if(d.fundtheme){fundTheme=d.fundtheme;render();}else if(d.intelview){intelView=d.intelview;render();}else if(d.company)companyDetail(d.company);else if(d.report)reportDetail(d.report);else if(d.intel)intelDetail(d.intel);else if(d.macro)macroDetail(d.macro);else if(d.event)calendarDetail(d.event);else if(d.calendarview){calendarView=d.calendarview;render();}else if(d.calendarfeed){calendarFeed=d.calendarfeed;render();}else if(d.calendarimpact){calendarImpact=d.calendarimpact;render();}else if(d.calendarregion){calendarRegion=d.calendarregion;render();}else if(d.calendarzone){calendarZone=d.calendarzone;render();}else if(d.change)changeDetail(d.change);else if(d.changefilter&&Object.hasOwn(changeTypes,d.changefilter)){changeFilter=d.changefilter;changeExpanded=false;render();}else if(d.changeframe){changeFrame=d.changeframe;changeExpanded=false;render();}else if(d.changeexpand){changeExpanded=!changeExpanded;render();}else if(d.band){const [s,f,n]=d.band.split("|"),a=band(rowFor(s),f,+n);detail(s+" · "+f+" "+n+" EMA",a?card("Exact levels",table(["Field","Value"],[["Upper",fmt(a.upper)],["EMA",fmt(a.ema)],["Lower",fmt(a.lower)],["Readiness",esc(a.warmup)],["Bars",esc(a.sampleCount)],["Anchor",esc(a.anchorDay)]])):empty("Unavailable"));}else if(d.xlwindow&&xlWindows.includes(+d.xlwindow)){xlWindow=+d.xlwindow;render();}else if(d.xlbenchmark&&xlBenchmarks.includes(d.xlbenchmark)){xlBenchmark=d.xlbenchmark;render();}else if(d.screenfilter){screenFilter=d.screenfilter;render();}else if(d.screensort&&screenColumns.some(([k])=>k===d.screensort)){const k=d.screensort;screenDirection=screenSort===k?(screenDirection==="asc"?"desc":"asc"):(["symbol","group","stoch","band","session"].includes(k)?"asc":"desc");screenSort=k;render();}else if(d.screenpreset){screenSort="stoch";screenDirection=d.screenpreset==="high"?"desc":"asc";screenFilter="All";render();}else if(d.group){group=d.group;render();}else if(d.period&&[20,50].includes(+d.period)){period=+d.period;render();}else if(d.window){windowN=+d.window;render();}else if(d.marketwindow&&[1,3,5].includes(+d.marketwindow)){marketWindow=+d.marketwindow;render();}else if(d.marketorder&&["Leaders","Laggards","Symbol"].includes(d.marketorder)){marketOrder=d.marketorder;render();}else if(d.marketview&&["Performance","Technical cards","Indicative markets"].includes(d.marketview)){marketView=d.marketview;render();}else if(d.view){view=d.view;render();}else if(d.close)$("drawer").close();else if(d.workspace)workspace();else if(d.pin){if(pins.includes(d.pin))pins=pins.filter(s=>s!==d.pin);else if(pins.length<8)pins.push(d.pin);try{localStorage.setItem("pareto-local-pins",JSON.stringify(pins))}catch{}workspace();}else if(b.id==="menu"){if(innerWidth<=780)$("sidebar").classList.toggle("open");else document.body.classList.toggle("collapsed");}else if(b.id==="density"){document.body.classList.toggle("comfort");b.textContent=document.body.classList.contains("comfort")?"Comfortable":"Compact";}else if(b.id==="refresh")refresh();});
$("search").addEventListener("input",e=>{search=e.target.value;creatorDay=null;if(!["markets","ema-scanner","power-stack","creator-intelligence","intelligence","fundamentals","screener","calendar","hotpicks"].includes(page)){page="markets";location.hash=page;}render();});
window.addEventListener("hashchange",()=>{const id=location.hash.slice(1);if(id!==page&&pages.some(p=>p.id===canonicalPage(id)))navigate(id);});

/* V0.5 production presentation. Every value below comes from the validated
 * snapshot or explicit calculator input. No mockup fixtures are shipped. */
let creatorView="Daily synthesis",creatorName="All",creatorDay=null,psLayout="Cards",momentumFilter="All",emaLayout="Cards",emaFrame="D",studies=[];
const pageLink=(label,page)=>btn(label,"page",page);
function momentumCell(m){
 if(!m||m.status!=="INDICATIVE"||!Number.isFinite(m.d)||m.d<0||m.d>100)return '<span class="small">— · unavailable</span>';
 const color=m.d>=80?"#e7b0ac":m.d<=20?"#add5bc":"#a6aea4";
 return '<div class="mom-label"><b>D '+fmt(m.d)+'</b><span class="small">'+(Number.isFinite(m.deltaD)?(m.deltaD>0?"+":"")+fmt(m.deltaD)+" pts":"—")+'</span></div><svg class="mom-bar" viewBox="0 0 100 7" preserveAspectRatio="none" role="img" aria-label="'+esc(m.zone)+' '+fmt(m.d)+'"><rect width="100" height="7" rx="2" fill="#e3e5dd"/><rect width="'+m.d+'" height="7" rx="2" fill="'+color+'"/></svg><div class="small">'+esc(m.asOf??"—")+' · '+esc(m.cross==="NONE"?"No cross":m.cross==="UNKNOWN"||!m.cross?"Cross unavailable":m.cross)+'</div>';
}
function indicativeQuotePanel(){
 const p=snapshot.biquoteQuotes;if(!p?.quotes?.length)return "";
 return card("Indicative market quotes",table(["Instrument","Broker mid","As of (UTC)","State","Source"],p.quotes.map(q=>[esc(q.label),esc(q.mid.toLocaleString("en-US",{maximumFractionDigits:q.symbol==="EURUSD"?6:q.symbol==="USDJPY"?3:2})),esc(q.at),esc(p.status==="RETAINED"?"RETAINED · "+q.status:q.status),esc(q.source)])),'Market data by Biquote · '+p.status+' · '+p.quotes.length+' / '+p.expected+' symbols. Broker/CFD prices, not official cash-index closes or adjusted equity histories. Closed-market changes suppressed.')+'<div class="small"><a href="https://api.biquote.io/" target="_blank" rel="noopener noreferrer">Market data by Biquote</a></div>';
}
function compassDecisionMatrix(){
 const bs=snapshot.biases??[],hs=bs[0]?.horizons??[];
 if(!hs.length)return "";
 const rows=bs.map(b=>[btn(b.label,"bias",b.id),...hs.map(({id})=>{
 const h=b.horizons.find(x=>x.id===id);if(!h)return "—";
 const a=h.status==="CURRENT"?h.assessment:null,r=compassReview(b,h),d=a?.direction??"",w=a?.bullishWeight;
 const cls=d.includes("BULLISH")?"up":d.includes("BEARISH")?"down":"";
 return '<b class="'+cls+'">'+esc(a?d.replaceAll("_"," "):h.status==="EXPIRED"?"Review due":"Not assessed")+'</b>'+(Number.isInteger(w)?'<div class="small">'+w+'% bullish / '+(100-w)+'% bearish</div>':"")+(r?'<div class="small">'+esc(r.due?"Newer review due":"Research: "+r.stance.replaceAll("_"," "))+'</div>':"")+(a?'<div class="small">'+esc(a.asOf.slice(0,10))+'</div>':"");
 })]);
 return card("Market compass · decision matrix",table(["Market",...hs.map(h=>h.label+" · "+h.range)],rows),"Approved directional weights and qualitative research stay separate. Select a market for thesis, confirmation and invalidation. Horizons are independent, not technical EMA timeframes.");
}
function v05Compass(){
 return regimeDimensionsPanel(snapshot)+'<details class="card"><summary><b>Legacy six-market decision matrix</b></summary>'+compassDecisionMatrix()+'</details><details class="card"><summary><b>Market prices, technicals &amp; horizon detail</b></summary><div class="section-title"><div><div class="eyebrow">Market compass</div><h2>Six markets. Three horizons.</h2></div><span class="small">'+snapshot.researchCoverage.current+' / 18 approved current assessments · '+snapshot.biases.flatMap(b=>b.horizons.map(h=>compassReview(b,h))).filter(r=>r&&!r.due).length+' current qualitative reviews'+'</span></div><div class="bias-grid v05-compass">'+snapshot.biases.map(b=>{
 const r=b.proxy?rowFor(b.proxy):null;
 return '<article class="bias-card '+biasTone(b)+'"><div class="bias-top"><h3>'+esc(b.label)+'</h3><span class="bias-label">'+esc(biasLabel(b))+'</span></div>'+compassPrice(b,r)+brokerCompassContext(b)+compassTechnicalVisual(b,r)+structuralInline(snapshot,b.proxy)+'<div class="v05-horizons">'+b.horizons.map(h=>{const a=h.status==="CURRENT"?h.assessment:null,w=a?.bullishWeight,r=compassReview(b,h);return '<button class="horizon-mini" data-bias="'+esc(b.id)+'" title="'+esc(h.label+" · "+h.range+(a?" · "+a.thesis:"")+(r?" · Research: "+r.thesis:!a?" · No current assessment":""))+'"><span><b>'+esc(h.label)+'</b><small>'+esc(h.id==="SHORT"?"1–5 sessions":h.range)+'</small></span>'+(Number.isInteger(w)?'<svg viewBox="0 0 100 7" preserveAspectRatio="none" aria-label="'+w+'% bullish bias"><rect width="'+w+'" height="7" fill="#39835d"/><rect x="'+w+'" width="'+(100-w)+'" height="7" fill="#b85850"/></svg><span class="horizon-values"><b class="bull-value">'+w+'%</b><b class="bear-value">'+(100-w)+'%</b></span>':'<span class="small">— · '+(r?esc(r.due?"Review due":r.stance.replaceAll("_"," ")):h.status==="EXPIRED"?"Review due":a?"Weights not supplied":"Not assessed")+'</span>')+(a&&r?'<span class="small">'+esc(r.due?"Newer research review due":"Newer research · "+r.stance.replaceAll("_"," "))+'</span>':"")+'</button>';}).join("")+'</div><div class="bias-bottom">'+btn("Thesis / evidence","bias",b.id)+(r?btn("Instrument","instrument",b.proxy):"")+'</div></article>';
 }).join("")+'</div><p class="small">Directional weights are not probabilities. Newer qualitative reviews complement approved judgments without replacing their weights. Each horizon has its own thesis, countercase, evidence and review date.</p>'+indicativeQuotePanel()+'</details>';
}
const macroMetric=id=>snapshot.macro.metrics.find(m=>m.id===id);
function regimeChecklist(){
 const spy=rowFor("SPY"),ema200=band(spy,"D",200),ema50=band(spy,"D",50);
 const obs=(m)=>m&&m.value!==null&&!["UNAVAILABLE","STALE_OR_LAGGED"].includes(m.status);
 const price=spy?.status==="INDICATIVE"?spy.price:null;
 const rel=(a,b)=>{const x=rowFor(a),y=rowFor(b);const bm=snapshot.bulkMarket;if(bm?.session===snapshot.expectedSession&&Array.isArray(bm?.rows)){const u=bm.rows.find(r=>r.symbol===a),v=bm.rows.find(r=>r.symbol===b);if(Number.isFinite(u?.returns?.[5])&&Number.isFinite(v?.returns?.[5]))return u.returns[5]-v.returns[5];}return x?.status==="INDICATIVE"&&y?.status==="INDICATIVE"&&x.session===snapshot.expectedSession&&x.session===y.session&&x.sourceUrl&&x.sourceUrl===y.sourceUrl&&Number.isFinite(x.returns?.[5])&&Number.isFinite(y.returns?.[5])?x.returns[5]-y.returns[5]:null;};
 const hy=macroMetric("US_HY_OAS"),ccc=macroMetric("US_CCC_OAS"),real=macroMetric("US10Y_REAL"),nom=macroMetric("US10Y"),breadth=rel("RSP","SPY"),chips=rel("SMH","QQQ"),small=rel("IWM","QQQ");
 const result=(label,condition,value,date,detail)=>({label,state:condition===null?"UNKNOWN":condition?"SUPPORTS":"CHALLENGES",value,date,detail});
 const trend=price!==null&&Number.isFinite(price)&&ema200?.warmup==="READY"&&Number.isFinite(ema200.ema)?price>ema200.ema:null;
 const r=[
 result("Equity trend · SPY 200D EMA",trend,trend===null?"Unavailable":fmt(price)+" / "+fmt(ema200.ema),spy?.session,"ETF proxy vs EMA, not SPX 200-day SMA or consecutive-close backtest."),
 result("Breadth · RSP vs SPY",breadth===null?null:breadth>0,breadth===null?"Unavailable":fmt(breadth)+" pp · 5D",spy?.session,"Equal-weight relative return is a participation proxy, not advance/decline breadth."),
 result("High-yield credit",obs(hy)&&Number.isFinite(hy.change5)?hy.change5<=0:null,obs(hy)?fmt(hy.value)+"% · 5D "+(Number.isFinite(hy.change5)?fmt(hy.change5)+" bps":"—"):"Unavailable",hy?.date,"Non-widening spread is supportive for recovery; no universal absolute threshold."),
 result("CCC & lower credit",obs(ccc)&&Number.isFinite(ccc.change5)?ccc.change5<=0:null,obs(ccc)?fmt(ccc.value)+"% · 5D "+(Number.isFinite(ccc.change5)?fmt(ccc.change5)+" bps":"—"):"Unavailable",ccc?.date,"Lower-quality credit can diverge from high-yield aggregate."),
 result("Semiconductor leadership",chips===null?null:chips>0,chips===null?"Unavailable":fmt(chips)+" pp · 5D",rowFor("SMH")?.session,"SMH relative to QQQ, matched completed dates."),
 result("Small-cap participation",small===null?null:small>0,small===null?"Unavailable":fmt(small)+" pp · 5D",rowFor("IWM")?.session,"IWM relative to QQQ; relative strength is context, not causality."),
 {label:"Rates context",state:"CONTEXT",value:(Number.isFinite(nom?.value)?fmt(nom.value)+"% nominal ("+nom.date+(obs(nom)?"":", lagged")+")":"— nominal")+" / "+(Number.isFinite(real?.value)?fmt(real.value)+"% real ("+real.date+(obs(real)?"":", lagged")+")":"— real"),date:nom?.date,detail:"5% was a contextual warning level, not an automatic regime rule. Dated lagged rates are context only. Assess growth and inflation drivers separately."}
 ];return r;
}
function regimePanel(full=false){
 const r=regimeChecklist(),support=r.filter(x=>x.state==="SUPPORTS"),challenge=r.filter(x=>x.state==="CHALLENGES"),unknown=r.filter(x=>x.state==="UNKNOWN"),context=r.filter(x=>x.state==="CONTEXT");
 const renderRow=x=>'<div class="regime-item"><div><b>'+esc(x.label)+'</b><div class="small">'+esc(x.value)+' · '+esc(x.date??"—")+'</div>'+(full?'<p class="small">'+esc(x.detail)+'</p>':"")+'</div><span class="tag '+(x.state==="SUPPORTS"?"up":x.state==="CHALLENGES"?"down":"")+'">'+esc(x.state)+'</span></div>';
 return card("Recovery confirmation",'<div class="inside"><div class="eyebrow">Conditional recovery · evidence</div><h2 class="v05-title">What is confirming, and what is not?</h2><div class="regime-counts"><span class="support">'+support.length+' supportive</span><span class="challenge">'+challenge.length+' challenging</span><span>'+unknown.length+' missing</span></div>'+(support.length||challenge.length?'<div class="regime-list">'+[...challenge,...support].map(renderRow).join("")+'</div>':empty("No qualified directional evidence yet."))+context.map(renderRow).join("")+(full?realRateRegimePanel(snapshot):"")+(unknown.length?'<details><summary>Missing evidence · '+unknown.length+'</summary>'+unknown.map(renderRow).join("")+'</details>':"")+(full?"":pageLink("Full thesis monitor","thesis-monitor"))+'</div>',"Measured conditions, not a composite probability or automatic regime classification.");
}
function divergencePreview(){const leads=snapshot.radar.leads;return card("Divergence watch",'<div class="inside">'+(leads.length?leads.slice(0,4).map(l=>'<p><b>'+esc(l.title)+'</b><br>'+esc(l.summary)+'</p>').join(""):empty("Awaiting matched observations."))+pageLink("Compare relationships","divergences")+'</div>');}
// Replacement-aware active feeds. Only usable newer records displace older
// usable records within the same source; discovery-only rows never do.
function freshnessPartition(records,source,usable,limit,hours,now=Date.now()){
 const groups=new Map(),active=[],archive=[],pending=[];
 for(const r of records){const t=Date.parse(r.publishedAt);if(!Number.isFinite(t)||t>now)continue;if(!usable(r)){pending.push(r);continue;}const k=source(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 for(const items of groups.values()){items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||String(a.id).localeCompare(String(b.id)));for(let i=0;i<items.length;i++){const r=items[i],replacementCount=items.filter(x=>Date.parse(x.publishedAt)>Date.parse(r.publishedAt)).length;if(i<limit||replacementCount<limit)active.push({...r,freshness:now-Date.parse(r.publishedAt)>hours*3600000?"STALE_FALLBACK":"FRESH"});else archive.push(r);}}
 const order=(a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt);return {active:active.sort(order),archive:archive.sort(order),pending:pending.sort(order)};
}
const creatorFreshness=()=>freshnessPartition(creatorRecords(),r=>r.publisher,r=>["FULL","PARTIAL"].includes(r.transcriptStatus),3,72);
const creatorFreshnessNote=r=>'<div class="small">'+(r.freshness==="ARCHIVED"?"Archived transcript review":r.freshness==="STALE_FALLBACK"?"Stale fallback · awaiting newer usable review":"Recent transcript review")+'</div>';

function creatorRecords(){return snapshot.intelligence.records.filter(r=>r.kind==="CREATOR");}
function creatorPreview(){const r=creatorFreshness().active,full=r.filter(x=>x.transcriptStatus==="FULL").length,partial=r.filter(x=>x.transcriptStatus==="PARTIAL").length;return card("Creator intelligence",'<div class="inside"><div class="regime-counts"><span>'+full+' full</span><span>'+partial+' partial</span><span>'+r.filter(x=>x.transcriptStatus==="UNAVAILABLE").length+' unavailable</span></div>'+(r.length?r.slice(0,3).map(x=>'<p><b>'+esc(x.publisher)+'</b><br>'+esc(x.title)+' '+btn("Read","intel",x.id)+creatorFreshnessNote(x)+'</p>').join(""):empty("No retrieved creator records. Discovery is not transcript coverage."))+pageLink("Creator desk","creator-intelligence")+'</div>');}
function powerPreview(){const p=snapshot.portfolio;return card("Power Stack radar",'<div class="inside">'+(p.status==="READY"?["CONSIDER_BUY","CONSIDER_TRIM","WAIT","UNASSESSED"].map(s=>'<div class="regime-item"><b>'+esc(psLabel(s))+'</b><span>'+p.items.filter(i=>i.attention===s).length+'</span></div>').join(""):empty("No holdings input connected."))+pageLink("Open Power Stack","power-stack")+'</div>');}
function brainPanel(){
 const b=snapshot.brain,p=snapshot.researchPreparation;if(!b)return card("Research brain",p?.status==="PREPARED_LOCAL_ONLY"?'<div class="inside"><p><b>Evidence packet prepared</b> · '+esc(p.asOf)+'</p><p>'+esc(p.sources)+' sources · '+esc(p.measurements)+' measurements · '+esc(p.priorTheses)+' prior theses</p><p>Local-only evidence; model synthesis has not been authorized or generated.</p></div>':empty("No research draft connected. Generation is separate from approved evidence and live market data."));
 const refs=ids=>ids.map(id=>{const s=b.sourceManifest.find(x=>x.id===id);return s?'<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.publisher)+'</a>':"";}).join(" · ");
 return card("Research draft · review required",'<div class="inside"><div class="small">'+esc(b.asOf)+' · '+esc(b.freshness)+' · not approved market bias</div><h2>'+esc(b.headline)+'</h2>'+Object.entries(b.sections).map(([k,s])=>'<details class="story-row"><summary>'+esc(k)+' · '+esc(s.status)+'</summary><p>'+esc(s.text)+'</p><div class="small">'+refs(s.sourceIds)+'</div></details>').join("")+'<details class="story-row"><summary>Research gaps</summary>'+b.gaps.map(g=>'<p>'+esc(g)+'</p>').join("")+'</details></div>',"Schema and reference checks passed; factual verification still required.");
}
const deskLanes=[["MACRO","Market pulse"],["INVESTIGATION","What it means / next tests"],["EVENTS","Material developments"],["AI16","AI & company risk"],["CREATOR","Creator insights"]];
function laneReport(lane,now=Date.now()){
 const reports=(snapshot.researchVault?.reports??[]).filter(r=>r.lane===lane&&!(lane==="INVESTIGATION"&&typeof r.title==="string"&&r.title.startsWith("Pareto Investigation — SentiSense supplemental evidence — "))).slice().sort((a,b)=>b.report_day.localeCompare(a.report_day)||(Date.parse(b.loggedAt)||0)-(Date.parse(a.loggedAt)||0)||a.marker.localeCompare(b.marker));
 const latest=reports[0]??null,usable=reports.find(r=>r.status!=="UNAVAILABLE"&&(r.body||r.report_url))??latest;
 const day=usable?.report_day;
 const today=new Date(now+8*3600000).toISOString().slice(0,10);
 const age=day?Math.round((Date.parse(today)-Date.parse(day))/86400000):null;
 const state=snapshot.delivery?.["report:"+lane]?.state??null;
 const status=!usable?(state==="UNAVAILABLE"?"READ FAILED":"NO REPORT"):usable.status==="UNAVAILABLE"?"NO EVIDENCE":usable!==latest?"RETAINED REPORT":state==="RETAINED"?"RETAINED READ":!usable.body&&!usable.report_url?"SUMMARY ONLY":age>3?"OLDER REPORT":"REPORT AVAILABLE";
 return {reports,latest,usable,age,state,status};
}
// Client-facing research: keep dates and meaningful limitations, not delivery logs.
function researchContext(r,retained=false){
 const caveats=[];
 if(retained)caveats.push("Last available research; no newer assessment is available.");
 if(r.status==="PARTIAL"||r.status==="LIMITED")caveats.push("Evidence is incomplete; conclusions remain provisional.");
 if(!r.body&&!r.report_url)caveats.push("Summary only.");
 return caveats.join(" ");
}
function deskBrief(lanes=deskLanes,heading=lanes===deskLanes?"Market briefing":"Creator research briefing"){
 const blocks=lanes.map(([lane,label])=>{
  const {reports,latest,usable,state}=laneReport(lane);
  if(!usable||usable.status==="UNAVAILABLE")return '<article class="story-row"><div class="eyebrow">'+esc(label)+'</div><p>No current research assessment is available.</p>'+(usable?reportLink(usable):"")+'</article>';
  const caveat=researchContext(usable,(latest!==usable&&reports.slice(0,reports.indexOf(usable)).every(r=>r.status==="UNAVAILABLE"))||state==="RETAINED");
  const earlier=reports.slice(reports.indexOf(usable)+1).filter(r=>r.status!=="UNAVAILABLE");
  const newer=reports.slice(0,reports.indexOf(usable)).filter(r=>r.status!=="UNAVAILABLE");
  const renderOther=r=>'<p><b>'+esc(r.title)+'</b> · '+esc(r.report_day)+'</p><p>'+esc(r.summary)+'</p>'+(researchContext(r)?'<p class="small">'+esc(researchContext(r))+'</p>':"")+(r.limitations?'<details><summary>Evidence limitations</summary><p>'+esc(r.limitations)+'</p></details>':"")+reportLink(r);
  return '<article class="story-row"><div class="eyebrow">'+esc(label)+'</div><h3>'+esc(usable.title)+'</h3><p class="small">Research dated '+esc(usable.report_day)+(usable.loggedAt?' · archived '+esc(usable.loggedAt):' · archive clock unavailable')+'</p><p>'+esc(usable.summary)+'</p>'+(caveat?'<p class="small">'+esc(caveat)+'</p>':"")+reportLink(usable)+(usable.limitations?'<details><summary>Evidence limitations</summary><p>'+esc(usable.limitations)+'</p></details>':"")+(newer.length?'<details><summary>Newer research summaries</summary>'+newer.map(renderOther).join("")+'</details>':"")+(earlier.length?'<details><summary>Earlier research</summary>'+earlier.map(renderOther).join("")+'</details>':"")+'</article>';
 }).join("");
 return card(heading,'<div class="inside"><div class="desk-brief">'+blocks+'</div><p class="small">'+pageLink("Data health","data-health")+' · Research dates refer to the assessment, not necessarily the underlying observation.</p></div>');
}
function reviewConflictPanel(){
 const v=snapshot.researchVault??{},conflicts=v.reviewConflicts??[],invalid=v.invalidReviewReports??[];
 return card("Conclusion admission checks",'<div class="inside"><p>'+esc(conflicts.length)+' conflicting latest judgments withheld · '+esc(invalid.length)+' report(s) with invalid structured candidates.</p><p class="small">A delivered report is not an admitted directional assessment. Missing or conflicting candidates remain unavailable rather than receiving a neutral weight.</p></div>'+(conflicts.length?table(["Instrument","Horizon","Assessment clock","Conflicting source reports"],conflicts.map(c=>[esc(c.instrument),esc(c.horizon),esc(c.asOf),esc(c.markers.join(", "))])):"")+(invalid.length?'<div class="inside"><p>'+esc(invalid.join(", "))+'</p></div>':""));
}
function researchDelivery(){
 const receipts=snapshot.delivery??{};
 const lanes=deskLanes.map(([lane,label])=>{const s=laneReport(lane),r=receipts["report:"+lane],latest=s.latest;return [esc(label),esc(r?.state??"Not measured"),esc(latest?.report_day??"—"),esc(latest?.status??"—"),s.reports.filter(x=>x.body).length+" / "+s.reports.length,esc(s.usable?.report_day??"—"),esc(s.status),esc(r?.lastSuccess??"—")];});
 const sources=[["base","Static schema"],["context","Macro, thesis, edition"],["compass-reviews","Latest horizon research"],["equity-reviews","Latest equity research"],["creators","Creator feed"],["creator-cards","Individual reviewed cards"],["dossiers","Story dossiers"]].map(([key,label])=>[esc(label),esc(receipts[key]?.state??"Not measured"),esc(receipts[key]?.checkedAt??"—"),esc(receipts[key]?.lastSuccess??"—")]);
 return card("Research delivery · five lanes",'<div class="inside"><p>'+ (snapshot.researchVault?.rejected??0)+' rejected records · '+(snapshot.researchVault?.failedLanes?.length??0)+' failed lane reads · '+(snapshot.attentionDesk?.invalid??0)+' invalid attention handoffs · '+(snapshot.attentionDesk?.conflicts??0)+' attention conflicts withheld.</p></div>'+table(["Lane","Browser read","Latest report day","Coverage label","Bodies loaded","Briefing report day","Briefing status","Last readable response"],lanes),"A readable response is not proof of fresh acquisition, accurate analysis or a completed scheduled run.")+card("Reader source checks",table(["Source","Read state","Checked","Last readable"],sources),"Retained reads are limited to this tab. Successful empty responses replace cached records; no new provider calls.");
}

// Isolated provider embeds: no access to owner session, app state or portfolio.
let hotpicksFilter="All",hotpicksLastPublic=null,hpDirection="All",hpGroupBy="Rank",hpRankTab="a";
const hpRankTabs=[["a","Rank A","Priority"],["b","Rank B","Research watches"],["c","Rank C","Discovery"],["dated","Review due","Dated ideas"]];
const hpFilters={All:null,"US stocks":"US_STOCK",ETFs:"ETF",Indices:"INDEX",Commodities:"COMMODITY",Forex:"FX",Crypto:"CRYPTO","Other stocks":"OTHER_STOCK"};
const hpDirections={All:null,Long:"BULLISH",Short:"BEARISH",Event:"EVENT",Relative:"RELATIVE","Wait / other":"WAIT"};
const hpGroupModes=["Rank","Asset class","Setup"];
function hpMatches(i,filter){return !filter||filter==="US_STOCK"&&i.assetClass==="STOCK"&&i.instrument.startsWith("US:")&&i.instrumentType!=="ETF"||filter==="OTHER_STOCK"&&i.assetClass==="STOCK"&&!i.instrument.startsWith("US:")&&i.instrumentType!=="ETF"||filter==="ETF"&&i.instrumentType==="ETF"||i.assetClass===filter;}
function hpDirectionMatches(i,filter){
 if(!filter)return true;
 if(filter==="EVENT")return i.setup==="EVENT_WATCH"&&(i.direction==="TWO_WAY"||i.direction==="WAIT");
 if(filter==="WAIT")return !["BULLISH","BEARISH","RELATIVE"].includes(i.direction)&&!(i.setup==="EVENT_WATCH"&&["TWO_WAY","WAIT"].includes(i.direction));
 return i.direction===filter;
}
function hpSearchMatches(i,q){return !q||[i.instrument,i.title,i.venue,i.cluster,i.whyNow].some(v=>String(v??"").toLowerCase().includes(q));}
function hpSymbol(i){return i.instrument.split(":").at(-1);}
function hpDue(i,now){return i.displayState==="REVIEW_DUE"||!!retainedRefreshAt||Date.parse(i.reviewBy)<=now;}
function hotpicksLink(url,label){return '<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';}
function hotpicksSources(evidence){return (evidence??[]).map(q=>'<p class="small">'+esc(q.family.replaceAll("_"," "))+' · '+esc(q.basis.replaceAll("_"," "))+' · '+esc(q.observedAt)+'<br>'+esc(q.claim)+' · '+hotpicksLink(q.url,"Source")+' '+(snapshot?btn("Research","report",q.marker):"")+'</p>').join("");}
function hotpicksLive(){
 const iframe=(type,title,height)=>'<iframe class="hotpick-widget" src="./hotpicks-widget.html?widget='+type+'" title="'+esc(title)+'" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" loading="lazy" height="'+height+'"></iframe>';
 return card("Trending radar",'<div class="inside"><p class="small">Dynamic discovery, independent of Pareto Brain. Provider attention is not a verified trade signal; exchange delays and widget availability vary.</p><div class="toolbar">'+hotpicksLink("https://stocktwits.com/sentiment/trending","Stocktwits trending")+hotpicksLink("https://www.tradingview.com/markets/stocks-usa/market-movers-gainers/","US movers")+hotpicksLink("https://www.tradingview.com/markets/currencies/","FX market")+hotpicksLink("https://www.tradingview.com/markets/cryptocurrencies/prices-all/","Crypto market")+hotpicksLink("https://trends.google.com/trending","Google Trends")+'</div><details><summary>Open provider trending widgets</summary><div class="grid2">'+card("Stocktwits · trending",iframe("trending","Stocktwits trending activity",320),"If blocked, use the direct source link above.")+card("TradingView · market movers",iframe("movers","TradingView US stock movers",320),"Provider delayed or last-session data may be displayed.")+'</div></details></div>',"No scraped widget values, no new polling or paid APIs.");
}
function hpLegacyClass(i){
 if(/^US:|^MY:/.test(i.instrument))return "STOCK";
 if(/^(XAUUSD|XAGUSD)$/.test(i.instrument))return "COMMODITY";
 if(/^FX:/.test(i.instrument))return "FX";
 if(/^INDEX:/.test(i.instrument))return "INDEX";
 if(/^CRYPTO:/.test(i.instrument))return "CRYPTO";
 return null;
}
function hpLegacy(s,now){
 const v=s?.ideasToday,e=v?.edition;if(!e)return null;
 const current=["COMPLETE","PARTIAL","NO_QUALIFIED_IDEAS"].includes(v.state)&&e.session===s.expectedSession&&Date.parse(e.validUntil)>now&&!retainedRefreshAt;
 return {state:current?"PARTIAL":"REVIEW_DUE",asOf:e.asOf,validUntil:e.validUntil,marker:v.marker,rows:e.ideas.map(i=>({...i,assetClass:hpLegacyClass(i),readiness:"RESEARCH_WATCH",displayState:current&&Date.parse(i.reviewBy)>now?"RESEARCH_WATCH":"REVIEW_DUE",setup:i.direction==="BULLISH"?"LONG_WATCH":i.direction==="BEARISH"?"SHORT_WATCH":i.direction==="RELATIVE"?"RELATIVE_WATCH":"EVENT_WATCH",horizon:"Review before trading",venue:"Legacy research · verify instrument",currency:"",chartUrl:null})),legacy:true};
}
function hpWatchRows(section,filter,now){
 const all=(section?.rows??[]).filter(i=>!["INVALIDATED","EXPIRED"].includes(i.readiness)).map(i=>({...i,displayState:retainedRefreshAt||section.state==="REVIEW_DUE"||Date.parse(i.reviewBy)<=now||Date.parse(section.validUntil)<=now?"REVIEW_DUE":i.displayState}));
 const rows=all.filter(i=>!filter|| (typeof hpMatches==="function"?hpMatches(i,filter):i.assetClass===filter));
 // Global priority selection: conditional setups first, then research watches.
 const top=[],clusters=new Set(),ready=all.filter(i=>i.displayState==="CONDITIONAL_SETUP"),currentWatches=all.filter(i=>i.displayState==="RESEARCH_WATCH");
 // When the entire edition is dated, retain its historical A/B split without implying a current setup.
 const historicalReady=all.filter(i=>i.displayState==="REVIEW_DUE"&&i.readiness==="CONDITIONAL_SETUP");
 const pool=ready.length?ready:currentWatches.length?currentWatches:historicalReady.length?historicalReady:all.filter(i=>i.displayState==="REVIEW_DUE"&&i.readiness==="RESEARCH_WATCH");
 for(const i of pool)if(top.length<3&&!clusters.has(i.cluster)){top.push(i);clusters.add(i.cluster);}
 const visibleTop=top.filter(i=>rows.some(r=>r.id===i.id));
 return {top:visibleTop,rest:rows.filter(i=>!visibleTop.some(t=>t.id===i.id)),total:rows.length,qualified:ready.length};
}
function hpSelectedChart(i){
 if(!snapshot||i.assetClass!=="STOCK"||!/^US:[A-Z0-9.-]+$/.test(i.instrument)||snapshot.publicResearch&&!snapshot.privateMarket)return "";
 const symbol=i.instrument.slice(3),rows=(snapshot.rows??[]).filter(r=>r.symbol===symbol&&r.session===snapshot.expectedSession&&r.status==="INDICATIVE");
 if(rows.length!==1)return "";
 const t=marketTapeModel(snapshot),matches=t.rows.filter(r=>r.symbol===symbol&&r.close!==null),raw=(snapshot.bulkMarket?.rows??[]).filter(r=>r.symbol===symbol&&r.session===t.session&&r.status==="COMPLETED_CLOSE");if(matches.length!==1||raw.length!==1||!Array.isArray(raw[0].closeHistory)||raw[0].closeHistory.length!==4)return "";
 return '<details><summary>Completed-session chart · '+esc(t.session)+'</summary>'+closePath(raw[0].closeHistory,matches[0].close,t.session,matches[0].returns?.[3])+'</details>';
}
// Hotpicks technical context reads only exact-symbol, entitled completed bars.
function hpTechnicalModel(s,i,retained=false){
 if(!s||s.publicResearch&&!s.privateMarket)return {state:"OWNER_ACCESS"};
 if(!i||i.assetClass!=="STOCK"||!/^US:[A-Z0-9.-]+$/.test(i.instrument))return {state:"NO_EXACT_SERIES"};
 const symbol=i.instrument.slice(3),rows=(s.rows??[]).filter(r=>r.symbol===symbol),session=s.expectedSession;
 const qualified=r=>r&&session&&r.status==="INDICATIVE"&&r.session===session&&r.scan?.asOf===session&&r.scan?.recentSessionQuality?.status==="VERIFIED"&&r.scan.recentSessionQuality.expectedSession===session&&!r.scan.recentSessionQuality.missingSessions?.length&&!r.scan.recentSessionQuality.unexpectedSessions?.length&&Number.isFinite(r.price)&&r.price>0;
 if(rows.length>1)return {state:"UNAVAILABLE",symbol};
 let r=rows[0],shared=false,provisional=false,universe=false;
 const usableBand=b=>b?.warmup==="READY"&&[b.lower,b.ema,b.upper].every(v=>Number.isFinite(v)&&v>0)&&b.lower<=b.ema&&b.ema<=b.upper;
 const u=s.universeDaily,ur=u?.session===session?(u.rows??[]).filter(x=>x.symbol===symbol&&x.session===session):[],x=ur.length===1?ur[0]:null;
 const universeBands=x&&["NATIVE_HISTORY","PROVISIONAL_CLOSE_BRIDGE"].includes(x.basis)&&Number.isFinite(x.technicalClose)&&x.technicalClose>0?[...(x.bands??[]).filter(b=>(!b.frame||b.frame==="D")&&b.anchorDay===session).map(b=>({...b,frame:"D"})),...(x.basis==="NATIVE_HISTORY"?(x.higherBands??[]).filter(b=>["W","M"].includes(b.frame)&&typeof b.anchorDay==="string"&&b.anchorDay<session):[])].filter(b=>[20,50,100,200].includes(b.period)&&usableBand(b)):[];
 const useUniverse=()=>{
  if(!universeBands.length)return false;
  universe=true;shared=true;provisional=x.basis==="PROVISIONAL_CLOSE_BRIDGE";
  r={symbol,price:x.technicalClose,scan:{observations:universeBands.map(b=>({...b,multiplier:b.period<=50?1:b.period===100?0.5:0.25,asOf:session}))},momentum:Number.isFinite(x.stochRsiD)?[{frame:"D",d:x.stochRsiD,status:"INDICATIVE",asOf:session}]:[]};
  return true;
 };
 if(!qualified(r)||!(r.scan.observations??[]).some(usableBand)){
  const a=(s.sharedMarket?.rows??[]).filter(x=>x.symbol===symbol),h=a.length===1?a[0]:null,t=h?.technical;
  const matched=session&&h&&h.session===session&&h.disagree===false&&t?.asOf===session&&Number.isFinite(h.technicalClose)&&h.technicalClose>0;
  const native=matched&&t.contractVersion==="pareto-native-technicals/1";
  const bridge=matched&&t.contractVersion==="pareto-close-bridge/1"&&typeof t.baselineSession==="string"&&t.baselineSession<session&&Number.isSafeInteger(t.appendedSessions)&&t.appendedSessions>=1&&t.appendedSessions<=7&&t.overlapSessions===3&&Object.keys(t.emaBands??{}).length>0;
  if(x?.basis==="NATIVE_HISTORY"&&universeBands.length||!native&&universeBands.length){useUniverse();}
  else if(!native&&!bridge){
   const bulk=s.bulkMarket,closes=(bulk?.rows??[]).filter(b=>b.symbol===symbol&&b.session===session&&b.status==="COMPLETED_CLOSE"&&Number.isFinite(b.close)&&b.close>0);
   if(session&&bulk?.session===session&&closes.length===1)return {state:"CLOSE_ONLY",symbol,session,close:closes[0].close,dated:retained||!!s.privateMarket?.stale};
   return {state:"UNAVAILABLE",symbol};
  }
  if(!universe){
  shared=true;provisional=!!bridge;
  const frames=bridge?{D:t.emaBands}:t.frames??{};
  r={symbol,price:h.technicalClose,scan:{observations:Object.entries(frames).flatMap(([frame,entries])=>Object.entries(entries??{}).map(([n,b])=>({frame,period:Number(n),multiplier:Number(n)<=50?1:Number(n)===100?0.5:0.25,asOf:session,ema:b.basis,lower:b.lower,upper:b.upper,warmup:b.warmup})))},momentum:Number.isFinite(t.stochRsiD)?[{frame:"D",d:t.stochRsiD,status:"INDICATIVE",asOf:session}]:[]};
  }
 }
 const bands=[],momentum=[];
 const periods={20:1,50:1,100:0.5,200:0.25};
 for(const frame of ["D"]){
  for(const n of [20,50]){
   const matches=(r.scan.observations??[]).filter(b=>b.frame===frame&&b.period===n);
   if(matches.length!==1)continue;const b=matches[0];
   if(b.asOf!==session||b.warmup!=="READY"||b.multiplier!==periods[n]||![b.lower,b.ema,b.upper].every(v=>Number.isFinite(v)&&v>0)||b.lower>b.ema||b.ema>b.upper)continue;
   bands.push(b);
  }
  const m=(r.momentum??[]).filter(x=>x.frame===frame&&x.status==="INDICATIVE"&&x.asOf===session&&Number.isFinite(x.d)&&x.d>=0&&x.d<=100);
  if(m.length===1)momentum.push(m[0]);
 }
 const signals=[];
 for(const b of bands)for(const h of b.closeHolds??[]){
  if(h.crossedOn!==session||!["up","down"].includes(h.direction)||!["upper","lower","ema"].includes(h.boundary)||!Number.isSafeInteger(h.consecutiveCloses)||h.consecutiveCloses<1)continue;
  signals.push({frame:b.frame,period:b.period,label:h.boundary+" "+(h.direction==="up"?"cross up":"cross down"),state:String(h.status??"OBSERVED"),count:h.consecutiveCloses});
 }
 const changes=provisional?[]:(s.technicalChanges?.items??[]).filter(e=>e.symbol===symbol&&e.asOf===session&&e.frame==="1D").slice(0,4);
 const levels=bands.flatMap(b=>["lower","ema","upper"].map(k=>({frame:b.frame,period:b.period,key:k,value:b[k]})));
 const nearest=(side)=>levels.filter(l=>side==="above"?l.value>r.price:l.value<r.price).sort((a,b)=>Math.abs(a.value-r.price)-Math.abs(b.value-r.price)||a.period-b.period)[0]??null;
 return {state:provisional?"PROVISIONAL":retained||s.privateMarket?.stale?"DATED":"COMPLETED",dated:retained||!!s.privateMarket?.stale,symbol,session,close:r.price,bands,momentum,signals:provisional?[]:signals.slice(0,8),changes,above:nearest("above"),below:nearest("below"),shared,universe};
}
function hpTechnicalCard(i){
 const t=hpTechnicalModel(snapshot,i,!!retainedRefreshAt);
 const title='<div class="hp-tech-title"><b>Technical card · levels &amp; signals</b><span class="small">Completed bars only</span></div>';
 if(t.state==="CLOSE_ONLY")return '<section class="hp-tech">'+title+'<div class="hp-tech-head"><span class="price">'+fmt(t.close)+'</span><span class="small">'+esc(t.dated?"Dated completed close":"Completed close · not live")+' · '+esc(t.session)+'</span></div><p class="small">EMA/SD and Stoch RSI history unavailable for this exact instrument. No signals inferred.</p></section>';
 if(!["COMPLETED","DATED","PROVISIONAL"].includes(t.state)){
 const msg=t.state==="OWNER_ACCESS"?"Connect authorized market data to see exact technical levels.":t.state==="NO_EXACT_SERIES"?"No exact validated market series; no proxy levels substituted.":"No matched, ready technical history for this instrument.";
 return '<section class="hp-tech">'+title+'<p class="small">'+esc(msg)+'</p>'+(snapshot&&t.state==="OWNER_ACCESS"&&["SIGNED_OUT","AUTH_FAILED"].includes(snapshot.marketAccess??"SIGNED_OUT")?btn("Connect exchange data","exchangeaccess","yes"):"")+'</section>';
 }
 const price=fmt(t.close),level=l=>l?esc(l.frame+" "+l.period+" "+l.key)+" · "+fmt(l.value):"Unavailable";
 const bandPick=t.bands.find(b=>b.frame==="D"&&b.period===50)??t.bands.find(b=>b.frame==="D");
 const momentum=t.momentum.find(m=>m.frame==="D");
 const visuals='<div class="vertical-pair"><div class="vertical-price">'+(bandPick?'<p class="small">D '+bandPick.period+' EMA / '+bandPick.multiplier+' SD</p>'+verticalLevels(visualBandLevels(bandPick,t.close)):empty("Ready daily band unavailable"))+'</div>'+verticalMomentum(momentum,"D")+'</div>';
 const frames=table(["Frame","EMA","Lower","Basis","Upper","Close position"],t.bands.map(b=>[esc(b.frame),esc(b.period+" / "+b.multiplier+" SD"),fmt(b.lower),fmt(b.ema),fmt(b.upper),esc(t.close>b.upper?"Above band":t.close<b.lower?"Below band":"Inside band")]));
 const events=t.signals.map(x=>'<div class="small">'+esc(x.frame+" "+x.period+" · "+x.label+" · "+x.state.replaceAll("_"," ")+" · "+x.count+" close(s)")+'</div>').join("");
 const changes=t.changes.map(x=>'<div class="small">'+esc(x.frame+" · "+x.title)+" · "+esc(x.detail)+'</div>').join("");
 const crosses=t.momentum.filter(m=>["BULLISH","BEARISH"].includes(m.cross)).map(m=>'<div class="small">'+esc(m.frame+" Stoch RSI "+m.cross.toLowerCase()+" crossover · D "+fmt(m.d))+'</div>').join("");
 return '<section class="hp-tech">'+title+'<div class="hp-tech-head"><span class="price">'+price+'</span><span class="small">'+esc(t.state==="PROVISIONAL"?(t.dated?"Dated provisional projection":"Provisional daily projection · not verified"):t.state==="DATED"?"Dated snapshot · recheck":"Completed reference · not live")+' · '+esc(t.session)+(t.state==="PROVISIONAL"?" · close bridge":t.universe?" · full-universe native history":t.shared?" · shared native history":" · core scanner")+'</span></div>'+visuals+'<div class="hp-conditions"><div><b>Nearest band level above</b><p>'+level(t.above)+'</p></div><div><b>Nearest band level below</b><p>'+level(t.below)+'</p></div></div><div class="hp-tech-signals"><b>Observed scanner signals</b>'+ (t.state==="PROVISIONAL"?'<p class="small">Research-only projection; no native scanner or retest signals. Price adjustment parity is unverified. Weekly/monthly technicals unavailable.</p>':events+changes+crosses||'<p class="small">No qualifying event in available observations.</p>')+'</div><details><summary>'+(t.state==="PROVISIONAL"?"Daily projected EMA levels &amp; momentum":"20D/50D EMA levels &amp; momentum")+'</summary>'+frames+'<div class="vertical-frames">'+["D"].map(f=>verticalMomentum(t.momentum.find(m=>m.frame===f),f)).join("")+'</div>'+(t.shared?"":btn("Full instrument","instrument",t.symbol))+'</details><p class="small">Band boundaries are reference levels, not validated support/resistance or entry targets. Indicator seed/chart parity and live trigger are not certified.</p></section>';
}
function hpFundamentalCard(i){
 const evidence=(i.evidence??[]).filter(e=>["ISSUER","OFFICIAL_MACRO","OTHER_PRIMARY","EVENT"].includes(e.family));
 const ticker=i.instrument?.startsWith("US:")?i.instrument.slice(3):null;
 const companies=ticker?(snapshot?.fundamentals?.companies??[]).filter(c=>c.id===i.instrument||c.id===ticker):[];
 const c=companies.length===1?companies[0]:null;
 const chosen=c&&i.instrumentType!=="ETF"?["REVENUE_GROWTH","OPERATING_MARGIN","FCF","LONG_TERM_DEBT","PE","FORWARD_PE","PEG"].flatMap(id=>{const rows=c.metrics.filter(m=>m.id===id&&Number.isFinite(m.value)&&typeof m.period==="string"&&typeof m.basis==="string");return rows.length===1?rows:[];}).slice(0,5):[];
 const source=evidence.slice(0,3).map(e=>'<p class="small">'+esc(e.basis.replaceAll("_"," "))+' · '+esc(e.observedAt.slice(0,10))+' · '+esc(e.claim)+' · '+hotpicksLink(e.url,"Source")+'</p>').join("");
 return '<section class="hp-fundes"><div class="hp-tech-title"><b>Fundamentals &amp; catalyst</b></div>'+ (source||'<p class="small">No separately checked issuer/macro fact; research inference only.</p>')+(chosen.length?table(["Metric","Value","Basis / period"],chosen.map(m=>[esc(metricLabel(m.id)),metricValue(m,c),esc(m.basis+" · "+m.period)]))+btn("Company evidence","company",c.id):'<p class="small">No matched numerical fundamentals in the connected company record. No inferred valuation.</p>')+'</section>';
}
function hpDecisionShortlist(selected,now){
 const rows=[...selected.top,...selected.rest].filter(i=>!hpDue(i,now)&&i.displayState==="CONDITIONAL_SETUP").slice(0,6);
 const watches=selected.top.filter(i=>!hpDue(i,now)&&i.displayState==="RESEARCH_WATCH");
 const show=rows.length?rows:watches;
 return card("Trade decision shortlist",'<div class="inside"><p><b>'+rows.length+' conditional setups shown</b> · '+(rows.length?"Await confirmation before entry.":"No current conditional setup in these filters; research watches only.")+'</p></div>'+ (show.length?table(["Instrument","Setup","Why now","Confirmation","Invalidation / risk"],show.map(i=>[btn(hpSymbol(i),"hpticker",i.instrument),esc(i.setup.replaceAll("_"," ")),esc(i.whyNow),esc(i.confirmation),esc(i.invalidation??"Not supplied")])):empty("No current qualified setup or priority research watch matches these filters.")),"No executable order or new signal is generated. Dated and discovery-only cards are excluded from the shortlist.");
}
function hpWatchCard(i,priority=false){
 const due=i.displayState==="REVIEW_DUE"||!!retainedRefreshAt||Date.parse(i.reviewBy)<=Date.now(),discovery=i.readiness==="DISCOVERED"||i.compact===true,conditional=!due&&i.displayState==="CONDITIONAL_SETUP";
 const setup=i.setup.replaceAll("_"," ").toLowerCase(),color=due?"muted":i.direction==="BULLISH"?"up":i.direction==="BEARISH"?"down":"muted";
 const symbol=i.instrument.includes("|")?i.instrument.replaceAll("US:","").replaceAll("|"," / "):i.instrument.split(":").at(-1);
 const state=due?"Review due":conditional?"Conditional setup · not triggered":discovery?"Discovery only":"Research watch";
 const setupClass=due?"hp-dated":conditional?"hp-conditional":discovery?"hp-discovery":"hp-research";
 return '<article class="hp-idea hp-pick '+setupClass+'" data-hp-pick="'+esc(i.instrument)+'"><div class="hp-idea-top"><div class="hp-id"><div class="eyebrow">'+esc(i.instrumentType??i.assetClass??"MARKET")+' · '+esc(i.venue??"")+'</div><h3>'+esc(symbol)+'</h3></div><div class="hp-direction"><b class="'+color+'">'+esc(setup)+'</b><div class="hp-status">'+esc(state)+'</div>'+(priority&&!due?'<span class="hp-priority">Priority</span>':"")+'</div></div><h4 class="hp-pick-title">'+esc(i.title)+'</h4><p class="hp-why" aria-label="Trade reasoning">'+esc(i.whyNow)+'</p><div class="hp-conditions"><div><b>Watch for</b><p>'+esc(i.confirmation)+'</p></div><div><b>Invalidation / risk</b><p>'+esc(i.invalidation??"Not qualified · verify before trading")+'</p></div></div>'+'<details class="hp-card-detail"><summary>Technical &amp; fundamental evidence</summary>'+hpTechnicalCard(i)+hpFundamentalCard(i)+'</details>'+(i.countercase?'<p class="hp-fact small"><b>Countercase:</b> '+esc(i.countercase)+'</p>':"")+(i.limitation?'<p class="hp-fact small"><b>Limitation:</b> '+esc(i.limitation)+'</p>':"")+'<p class="small hp-review">Review by '+esc(i.reviewBy)+' · '+esc(i.confidence??"Unqualified discovery")+'</p>'+hpSelectedChart(i)+'<details class="hp-card-detail"><summary>Original evidence &amp; source links</summary>'+hotpicksSources(i.evidence)+(i.chartUrl?hotpicksLink(i.chartUrl,"Open chart"):"")+'</details></article>';
}
function hpCompactRows(rows,section,priorityIds=new Set()){
 return rows.length?'<div class="hp-pick-grid">'+rows.map(i=>hpWatchCard(i,priorityIds.has(i.id))).join("")+'</div>':"";
}
function hpRankSections(selected,leads,now,mode="Rank"){
 const all=[...selected.top,...selected.rest,...leads],priority=new Set(selected.top.map(i=>i.id));
 const active=all,discovery=i=>i.readiness==="DISCOVERED"||i.compact===true;
 const sections=mode==="Asset class"?Object.entries(hpFilters).filter(([k])=>k!=="All").map(([title,value],n)=>({key:"asset-"+n,title,note:"By instrument type; priority and readiness remain on each card.",rows:active.filter(i=>hpMatches(i,value))})):mode==="Setup"?[["long","Long watches","BULLISH"],["short","Short watches","BEARISH"],["event","Event watches","EVENT"],["relative","Relative-value watches","RELATIVE"],["wait","Wait / other","WAIT"]].map(([key,title,value])=>({key,title,note:"By directional research hypothesis, not an entry instruction.",rows:active.filter(i=>hpDirectionMatches(i,value))})):
 [
 {key:"a",title:selected.qualified?"Rank A · Priority conditional setups":"Rank A · Priority research watches",note:selected.qualified?"Conditional setups, not triggered trades.":"Priority research; review-due cards are historical, not current setups.",rows:active.filter(i=>priority.has(i.id))},
 {key:"b",title:"Rank B · Other research watches",note:"Additional research watches and conditional setups.",rows:active.filter(i=>!priority.has(i.id)&&!discovery(i))},
 {key:"c",title:"Rank C · Emerging opportunities",note:"Discovery leads to investigate; not qualified entries.",rows:active.filter(i=>!priority.has(i.id)&&discovery(i))}
 ];
 // An unmatched future type is never silently discarded.
 const listed=new Set(sections.flatMap(g=>g.rows.map(i=>i.instrument)));
 const ungrouped=active.filter(i=>!listed.has(i.instrument));
 if(ungrouped.length)sections.push({key:"other",title:"Other opportunities",note:"Additional admitted instruments.",rows:ungrouped});
 if(mode==="Rank")sections.push({key:"dated",title:"Review due · Previous edition",note:"Dated context only. Recheck before trading. This is an alternate view of dated cards in ranks A/B/C.",rows:all.filter(i=>hpDue(i,now))});
 return sections.filter(g=>g.rows.length);
}
function hpNavButtons(items,attr,current,count){
 return items.map(([label,value])=>{const n=count(value);return '<button class="button hp-chip'+(current===label?" active":"")+'" data-'+attr+'="'+esc(label)+'" aria-pressed="'+(current===label)+'"'+(n===0&&current!==label?' disabled':"")+'>'+esc(label)+' <span>'+n+'</span></button>';}).join("");
}
function hpRankRender(groups,priority,inlineTabs=""){
 return groups.map((g,n)=>'<section class="hp-rank-section" id="hp-section-'+esc(g.key)+'" aria-label="'+esc(g.title)+'">'+(inlineTabs&&n===0?inlineTabs:"")+(inlineTabs&&hpGroupBy==="Rank"?'<p class="small hp-rank-note">'+esc(g.note)+'</p>':'<div class="hp-rank-heading"><div><h3>'+esc(g.title)+' <span>'+g.rows.length+'</span></h3><p class="small">'+esc(g.note)+'</p></div><button class="button hp-back" data-hpjump="top">Top ↑</button></div>')+hpCompactRows(g.rows,null,priority)+'</section>').join("");
}
function hotpicksPage(){
 const now=Date.now(),retained=!snapshot&&hotpicksLastPublic,source=snapshot??hotpicksLastPublic,v=source?.hotpicksV2;
 const markRetained=x=>retained&&x?{...x,state:"REVIEW_DUE"}:x;
 const section=markRetained(v&&v.state!=="NOT_PUBLISHED"?v.watches:hpLegacy(source,now));
 const allWatches=hpWatchRows(section,null,now),story=markRetained(v?.stories),leadsSection=markRetained(v?.leads);
 const known=new Set((section?.rows??[]).map(i=>i.instrument));
 const allLeads=(leadsSection?.rows??[]).filter(i=>!known.has(i.instrument)).map(i=>({...i,displayState:leadsSection.state==="REVIEW_DUE"||Date.parse(leadsSection.validUntil)<=now?"REVIEW_DUE":i.displayState}));
 const universe=[...allWatches.top,...allWatches.rest,...allLeads],q=(typeof search==="string"?search:"").trim().toLowerCase();
 const matches=i=>hpMatches(i,hpFilters[hotpicksFilter])&&hpDirectionMatches(i,hpDirections[hpDirection])&&hpSearchMatches(i,q);
 const selected={top:allWatches.top.filter(matches),rest:allWatches.rest.filter(matches),qualified:allWatches.qualified};
 const leads=allLeads.filter(matches),visible=[...selected.top,...selected.rest,...leads],priority=new Set(allWatches.top.map(i=>i.id));
 const ranks=hpRankSections(selected,leads,now,"Rank"),rank=ranks.find(g=>g.key===hpRankTab);
 const rankRows=rank?.rows??[],rankKeys=new Set(rankRows.map(i=>i.instrument));
 const rankSelected={top:selected.top.filter(i=>rankKeys.has(i.instrument)),rest:selected.rest.filter(i=>rankKeys.has(i.instrument)),qualified:selected.qualified};
 const rankLeads=leads.filter(i=>rankKeys.has(i.instrument));
 const groups=hpGroupBy==="Rank"?(rank?[rank]:[]):hpRankSections(rankSelected,rankLeads,now,hpGroupBy);
 const rankTabs='<div class="hp-rank-tabs" role="group" aria-label="Select opportunity rank">'+hpRankTabs.filter(([key])=>key!=="dated").map(([key,title,subtitle])=>{const n=ranks.find(g=>g.key===key)?.rows.length??0;return '<button class="hp-rank-tab'+(hpRankTab===key?" active":"")+'" data-hprank="'+key+'" aria-pressed="'+(hpRankTab===key)+'"><span class="hp-rank-tab-title">'+esc(title)+' <b>'+n+'</b></span><small>'+esc(subtitle)+'</small></button>';}).join("")+'</div>';
 const datedCount=ranks.find(g=>g.key==="dated")?.rows.length??0;
 const datedButton=datedCount||hpRankTab==="dated"?'<button class="button hp-dated-button'+(hpRankTab==="dated"?" active":"")+'" data-hprank="dated" aria-pressed="'+(hpRankTab==="dated")+'">Review due · '+datedCount+'</button>':"";
 const inlineTabs='<div id="hp-rank-control" class="hp-inline-rank">'+rankTabs+'</div>';
 const rankedCards=hpRankRender(groups,priority,inlineTabs);
 const countAsset=f=>universe.filter(i=>hpMatches(i,f)&&hpDirectionMatches(i,hpDirections[hpDirection])&&hpSearchMatches(i,q)).length;
 const countDirection=f=>universe.filter(i=>hpMatches(i,hpFilters[hotpicksFilter])&&hpDirectionMatches(i,f)&&hpSearchMatches(i,q)).length;
 const groupButtons=hpGroupModes.map(k=>'<button class="button hp-chip'+(k===hpGroupBy?" active":"")+'" data-hpgroup="'+esc(k)+'" aria-pressed="'+(k===hpGroupBy)+'">'+esc(k)+'</button>').join("");
 const current=rankRows.filter(i=>!hpDue(i,now)),dated=rankRows.length-current.length,confirmed=current.filter(i=>i.displayState==="CONDITIONAL_SETUP").length;
 const stats='<div class="hp-nav-stats">'+[["Showing rank",rankRows.length+" / "+visible.length],["Conditional setups",confirmed],["Research watches",current.filter(i=>i.readiness!=="DISCOVERED"&&!i.compact&&i.displayState!=="CONDITIONAL_SETUP").length],["Discovery",current.filter(i=>i.readiness==="DISCOVERED"||i.compact).length],["Review due",dated]].map(([k,n])=>'<div><small>'+esc(k)+'</small><b>'+esc(n)+'</b></div>').join("")+'</div>';
 const links=groups.map(g=>'<button class="button hp-jump" data-hpjump="'+esc(g.key)+'">'+esc(g.title)+' <span>'+g.rows.length+'</span></button>').join("");
 const tickerIndex=rankRows.map(i=>'<button class="button hp-symbol-jump" data-hpticker="'+esc(i.instrument)+'" title="'+esc(i.title)+'">'+esc(hpSymbol(i))+'</button>').join("");
 const coverage='<p class="small hp-edition-clock">'+esc(section?.state?.replaceAll("_"," ")??"No watch edition")+' · Research '+esc(section?.asOf??leadsSection?.asOf??"—")+' · '+visible.length+' match filters · '+rankRows.length+' in selected rank · '+confirmed+' conditional setups'+((section?.rejected??0)+(leadsSection?.rejected??0)>0?' · '+((section?.rejected??0)+(leadsSection?.rejected??0))+' invalid cards omitted':"")+'</p>';
 const filter='<div id="hp-section-top" class="hp-nav-panel">'+stats+coverage+'<div class="hp-filter-line"><span>Asset</span><div>'+hpNavButtons(Object.entries(hpFilters),"hpfilter",hotpicksFilter,countAsset)+'</div></div><div class="hp-filter-line"><span>Direction</span><div>'+hpNavButtons(Object.entries(hpDirections),"hpdirection",hpDirection,countDirection)+'</div></div><div class="hp-filter-line"><span>Group within rank</span><div>'+groupButtons+datedButton+'<button class="button hp-chip" data-hpreset="yes">Reset filters</button></div></div>'+(links?'<div class="hp-filter-line"><span>Jump to</span><div>'+links+'<button class="button hp-jump" data-hpjump="trends">Trending</button><button class="button hp-jump" data-hpjump="stories">Story Radar</button></div></div>':'')+(tickerIndex?'<div class="hp-filter-line hp-ticker-index"><span>Tickers</span><div>'+tickerIndex+'</div></div>':'')+'</div>';
 const main=card("Pareto Brain · US trade & watch today",'<div class="inside hp-desk-body">'+filter+(rankedCards||inlineTabs+empty(section?.state==="CONFLICT"?"Conflicting selections withheld.":universe.length?"No opportunities in this rank with the current filters. Choose another rank or reset filters.":"Awaiting the first validated research edition. Trending discovery is still available."))+(section?.marker&&snapshot?'<p class="small">'+btn("Read research edition","report",section.marker)+'</p>':"")+'</div>',"Watchlist, not orders. Price/trigger confirmation and risk management remain separate.");
 const stories=card("Story Radar",'<div class="inside">'+(story?.rows?.length?story.rows.map(i=>'<article class="story-row"><div class="eyebrow">'+esc(i.format)+(story.state==="REVIEW_DUE"||retainedRefreshAt||Date.parse(story.validUntil)<=now?' · Review due':'')+'</div><h3>'+esc(i.headline)+'</h3><p>'+esc(i.whyNow)+'</p><p><b>Angle:</b> '+esc(i.angle)+'</p><p><b>Verify:</b> '+esc(i.check)+'</p><details><summary>Evidence</summary>'+hotpicksSources(i.evidence)+'</details></article>').join(""):empty(story?.state==="CONFLICT"?"Conflicting story angles withheld.":"No source-qualified editorial angles in this edition."))+'</div>',"Research suggestions for COTD, Opening Bell and livestreams; never auto-published.");
 return hpDecisionShortlist(rankSelected,now)+main+(snapshot?.marketAccess==="CONNECTED"?overviewEvidenceGroup("Structural recovery research",structuralContextPanel(snapshot,"hotpicks",universe.map(i=>i.instrument?.startsWith("US:")?i.instrument.slice(3):i.instrument))):"")+'<div id="hp-section-trends">'+hotpicksLive()+'</div><div id="hp-section-stories">'+stories+'</div>';
}
// Decision-first landing page. Render the existing evidence only; no new reads.
// Overview only: the existing owner tape supplies one aligned set of closes.
// Never rank live quotes, missing windows or a previous session as current.
const moverGroups={
 Markets:{SPY:"S&P 500",QQQ:"Nasdaq 100",DIA:"Dow Jones",IWM:"Russell 2000",GLD:"Gold",SLV:"Silver",USO:"Crude oil",UUP:"US dollar"},
 Themes:{SOXX:"Semiconductors",IGV:"Software",BUG:"Cybersecurity",XBI:"Biotech",NUKZ:"Nuclear energy",GDX:"Gold miners",ARKK:"Innovation",MAGS:"Magnificent 7"},
 Size:{SPY:"Large caps",MDY:"Mid caps",IWM:"Small caps",IJR:"S&P SmallCap 600",IWO:"Small growth",IWN:"Small value",IWC:"Micro caps",KRE:"Regional banks"},
 Styles:{IWD:"Large value",IWF:"Large growth",IWN:"Small value",IWO:"Small growth",QUAL:"Quality",USMV:"Min. volatility",MTUM:"Momentum",RSP:"Equal weight",MAGS:"Magnificent 7",SPY:"S&P 500"}
};
let moverGroup="Markets",moverWindow=1;
function marketMoversModel(s,group,n){
 const tape=marketTapeModel(s),b=s.bulkMarket,dates=Array.isArray(b?.sessions)?b.sessions.slice(0,n+1):[];
 const aligned=Array.isArray(dates)&&dates.length===n+1&&dates[0]===tape.session&&
  dates.every((d,i)=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&(!i||d<dates[i-1]));
 const rows=Object.entries(moverGroups[group]).map(([symbol,label])=>{
  const row=tape.rows.find(r=>r.symbol===symbol);
  const raw=row?.close?b.rows.find(r=>r.symbol===symbol):null;
  const history=raw?.bridgeCloses;
  const closes=aligned&&Array.isArray(history)?dates.map(date=>{
   const hits=history.filter(p=>p?.date===date);
   return hits.length===1?hits[0].close:null;
  }):[];
  const valid=closes.length===n+1&&closes[0]===row?.close&&closes.every(p=>Number.isFinite(p)&&p>0);
  const value=valid?100*(closes[0]/closes[n]-1):null;
  return {s:symbol,label,values:{[n]:Number.isFinite(value)?value:null}};
 });
 const ranked=rows.filter(r=>r.values[n]!==null).sort((a,b)=>b.values[n]-a.values[n]||a.s.localeCompare(b.s));
 return {session:tape.session,from:aligned?dates[n]:null,rows:ranked,values:ranked.map(r=>r.values[n]),missing:rows.filter(r=>r.values[n]===null)};
}
function rotationPanel(s,group){
 const tape=marketTapeModel(s),b=s.bulkMarket;
 if(!tape.rows.length||b.sessions?.[0]!==tape.session)return "";
 const by=new Map(tape.rows.map(r=>[r.symbol,r]));
 const styles=group==="Styles";
 const comparisons=styles?[
  ["IWD/IWF","Large value vs growth"],["IWN/IWO","Small value vs growth"],["QUAL/SPY","Quality vs S&P 500"],
  ["USMV/SPY","Min. volatility vs S&P 500"],["MTUM/SPY","Momentum vs S&P 500"],
  ["RSP/SPY","Equal vs cap weight"],["MAGS/RSP","Mega caps vs equal weight"]
 ]:[
  ["IWM/SPY","Small vs large"],["MDY/SPY","Mid vs large"],["IJR/IWM","Earnings screen vs broad"],
  ["IWO/IWN","Growth vs value"],["IWC/IWM","Micro vs small"],["KRE/SPY","Regional banks vs large"]
 ];
 const change=v=>'<span class="'+tone(v)+'">'+pct(v)+'</span>';
 const rows=comparisons.map(([pair,label])=>{
  const [a,d]=pair.split("/").map(k=>by.get(k));
  const current=a?.close&&d?.close?a.close/d.close:null;
  const data=styles?b.styleRotation:b.sizeRotation;
  const matches=data?.session===tape.session&&Array.isArray(data.rows)?data.rows.filter(r=>r?.pair===pair):[];
  const r=matches.length===1?matches[0]:null;
  const valid=current>0&&r?.ratio===current&&Number.isInteger(r.matched)&&r.matched>0&&r.matched<=(styles?65:250);
  // Before the first refreshed snapshot, use only the existing aligned short windows.
  const moves=[1,3,5].map(n=>{
   const x=a?.returns[n],y=d?.returns[n];
   if(!current||!Number.isFinite(x)||!Number.isFinite(y)||y<=-100)return "—";
   if(!data)return change(100*((100+x)/(100+y)-1));
   const v=r?.returns?.[n];
   return valid&&r.matched>n&&Number.isFinite(v)&&Math.abs(v-100*((100+x)/(100+y)-1))<1e-8?change(v):"—";
  });
  const ema=n=>{
   const v=r?.ema?.[n];
   if(!valid||r.matched<n||!Number.isFinite(v)||v<=0)return "—";
   return v.toFixed(5)+'<div class="small">'+change(100*(current/v-1))+'</div>';
  };
  const samples=valid?r.matched+" closes":current&&!data?"Awaiting refresh":"No matched close";
  return ['<b>'+pair+'</b><div class="small">'+label+'</div>',...moves,ema(20),ema(50),samples];
 });
 return '<div class="size-rotation"><h3>Relative strength · '+esc(tape.session)+'</h3>'+
  table(["ETF ratio","1D","3D","1W","20D EMA","50D EMA","History"],rows)+
  '<p class="small">Positive returns mean the first ETF outperformed. ETF proxies, not index returns or flows. EMA cells show the average and the ratio’s distance from it. 1W = 5 sessions. Unadjusted closes; distributions and splits can affect comparisons.</p></div>';
}
function marketMoversCard(s){
 const wrap=body=>'<div id="market-movers" tabindex="-1">'+card("Market Movers",body)+'</div>';
 if(s.publicResearch&&!s.privateMarket){
  const retry=["SESSION_MISMATCH","READ_FAILED"].includes(s.marketAccess);
  return wrap('<div class="inside">'+(retry?'Current session unavailable. '+btn("Retry snapshot","exchangeretry","yes"):'Sign in for completed-session ETF returns. '+btn("Connect exchange data","exchangeaccess","yes"))+'</div>');
 }
 const m=marketMoversModel(s,moverGroup,moverWindow);
 const controls=(name,attr,options,active)=>'<div class="toolbar" role="group" aria-label="'+name+'">'+options.map(([v,label])=>btn(label,attr,v,v===active).replace("<button ",'<button aria-pressed="'+(v===active)+'" ')).join("")+'</div>';
 const tabs=controls("Market Movers view","movergroup",[["Markets","Markets"],["Themes","Thematic ETFs"],["Size","Small caps"],["Styles","Styles"]],moverGroup);
 const windows=controls("Price change period","moverwindow",[[1,"1D"],[3,"3D"],[5,"1W"]],moverWindow);
 const period=moverWindow===5?"1W · 5 sessions":moverWindow+"D";
 const stamp=m.rows.length?m.from+" → "+m.session+" · "+period+" · ETF price change":'No matched closes for '+(m.session??"the latest session");
 const stale=s.privateMarket?.stale?" · Snapshot older than 24h":"";
 const oil=s.macro?.metrics?.find(x=>x.id==="WTI_SPOT");
 const missing=m.missing.map(r=>{
  const last=Array.isArray(s.bulkMarket?.rows)?s.bulkMarket.rows.find(p=>p?.symbol===r.s)?.session:null;
  if(last&&last<m.session)return r.s+" (stale: "+last+")";
  if(r.s==="USO")return "Oil: no matched USO closes"+(oil?.date&&oil.date<m.session?" (WTI lagged: "+oil.date+")":"");
  return r.s;
 });
 return wrap('<div class="inside xl-panel"><div class="xl-controls">'+tabs+windows+'</div><div class="small">'+esc(stamp+stale)+'</div>'+
  (m.rows.length?xlChart(m,moverWindow,"Absolute","Ranked ETF price changes"):"")+
  (missing.length?'<p class="small">Not ranked · '+esc(missing.join(" · "))+'</p>':"")+
  (["Size","Styles"].includes(moverGroup)?rotationPanel(s,moverGroup):"")+'</div>');
}
function overviewMarketStrip(s){
 const tape=marketTapeModel(s),symbols=["SPY","QQQ","DIA","IWM","RSP","SMH","GLD","HYG"];
 if(!tape.rows.length)return card("Core markets",empty(s.publicResearch&&!s.privateMarket?"Completed-session exchange tape requires authorized access. The Compass below retains its independently sourced indicative observations.":"No matched completed-session price tape is available."),"No inferred closing prices.",pageLink("Markets","markets"));
 const core=symbols.map(symbol=>tape.rows.find(x=>x.symbol===symbol)),windows=[1,3,5];
 // Scale each horizon from this table alone; ignore gaps and keep flat sessions.
 const caps=windows.map(n=>{
  const moves=core.map(r=>r?.returns?.[n]).filter(Number.isFinite).map(Math.abs).sort((a,b)=>a-b);
  if(!moves.length||!moves.at(-1))return 0;
  const middle=Math.floor(moves.length/2);
  const median=moves.length%2?moves[middle]:(moves[middle-1]+moves[middle])/2;
  return Math.max(.25,1.5*median);
 });
 const cell=(v,cap)=>{
  if(!Number.isFinite(v)||!v)return '<span class="muted">'+pct(v)+'</span>';
  const width=Math.min(100,100*Math.abs(v)/cap).toFixed(2);
  const color=v>0?"#39835d":"#b85850";
  const label=pct(v);
  return '<svg class="core-return '+tone(v)+'" width="100%" height="34" role="img" aria-label="'+label+'">'+
   '<rect width="'+width+'%" height="34" rx="4" fill="'+color+'" fill-opacity=".19"/>'+
   '<text x="96%" y="22" text-anchor="end" fill="currentColor" font-weight="600">'+label+'</text></svg>';
 };
 const rows=symbols.map((symbol,i)=>[btn(symbol,"instrument",symbol),fmt(core[i]?.close),...windows.map((n,j)=>cell(core[i]?.returns?.[n],caps[j]))]);
 const scales=windows.map((n,i)=>caps[i]?n+"D "+caps[i].toFixed(2)+"%":null).filter(Boolean);
 const note=scales.length?"Full bar at "+scales.join(" · ")+". ":"";
 return card("Core market closes · "+tape.session,table(["ETF proxy","Close (USD)","1D","3D","5D"],rows),note+"Completed-session ETF returns, not live index quotes. — = unavailable.",pageLink("All markets","markets"));
}
function overviewEvidenceGroup(title,content){
 return card(title,'<div class="inside"><details><summary>Expand '+esc(title.toLowerCase())+'</summary>'+content+'</details></div>');
}
function v05Overview(){
 const hasTechnical=snapshot.technicalChanges.items.length>0,hasRadar=snapshot.radar.leads.length>0;
 const core=overviewMarketStrip(snapshot)+deskBrief([["INVESTIGATION","Decision assessment"],["MACRO","What changed"]],"Market briefing · decision context");
 const navigation=card("Decision desk",'<div class="inside"><div class="toolbar">'+pageLink("Hotpicks","hotpicks")+pageLink("Power Stack","power-stack")+pageLink("Thesis monitor","thesis-monitor")+pageLink("Changes & catalysts","changes")+pageLink("Quant Lab","quant-lab")+'</div><p class="small">Review the current thesis, next measurable test and invalidation before acting. Research watches are not orders.</p></div>');
 const technical=hasTechnical&&hasRadar?'<div class="grid2">'+technicalDesk()+divergencePreview()+'</div>':hasTechnical?technicalDesk():hasRadar?divergencePreview():empty("No qualifying matched technical or divergence changes.");
 return core+navigation+paretoMarketMoodPanel(snapshot,true)+compassDecisionMatrix()+marketMoversCard(snapshot)+'<div class="toolbar">'+pageLink("Full market compass","market-compass")+pageLink("Regime Watch","economic-watch")+pageLink("TechniCards Watch","technicards-watch")+'</div>'+((selectedCalendar("Auto")?.events??snapshot.calendar?.events??[]).some(e=>calendarState(e)==="UPCOMING"&&e.importance==="HIGH")?calendarPreview():card("Next catalysts",empty("No upcoming high-impact release data supplied."),"Source schedules may be incomplete.",pageLink("Full calendar","calendar")))+
 overviewEvidenceGroup("Market participation and sector rotation",marketBreadthPanel(snapshot)+sectorComparison(true))+
 overviewEvidenceGroup("Rates, liquidity and macro evidence",systemLiquidityPanel(snapshot,true)+macroStrip()+preEventResearchPanel())+
 overviewEvidenceGroup("Technical changes and relative strength",technical)+
 overviewEvidenceGroup("Supporting research",deskBrief([["EVENTS","Material developments"],["AI16","AI & company risk"],["CREATOR","Creator insights"]],"Research lanes")+researchReviewPanel("MARKET",true));
}
function changesPage(){return attentionPanel("CHANGES","Research attention · what changed")+thesisHistoryChanges()+technicalDesk()+overviewEvidenceGroup("Broker technical changes & official releases",brokerChangePanel()+officialPanel())+card("Research review dates",table(["Market","Horizon","Status","Assessment date","Review by"],snapshot.biases.flatMap(b=>b.horizons.map(h=>[btn(b.label,"bias",b.id),esc(h.label),esc(h.status),esc(h.assessment?.asOf??"—"),esc(h.assessment?.reviewBy??"—")]))),"A dated assessment is not proof its thesis changed. Version comparison requires retained editions.");}
function historicalThesisPanel(){
 const m=snapshot.thesisMemory,versions=Array.isArray(m?.versions)?m.versions.slice(0,300):[],latest=versions.filter(v=>v.latest===true);
 if(!latest.length)return card("Historical thesis memory",empty("No upstream thesis versions supplied."));
 return card("Historical thesis memory · Bluebelly",'<div class="inside"><p><b>'+latest.length+' stories · '+versions.length+' retained versions</b></p><p>Archived research context. No historical judgment is automatically a current recommendation. Feed checked '+esc(m.refreshed_at??"—")+'.</p>'+latest.map(v=>'<details class="story-row"><summary>'+esc(v.title)+' · v'+esc(v.version)+' · '+esc(v.status)+' · '+esc(v.asOf)+'</summary><p>'+esc(v.thesis)+'</p><p><b>Confirm:</b> '+esc(v.confirmation||"Not specified")+'</p><p><b>Invalidate:</b> '+esc(v.invalidation||"Not specified")+'</p>'+versions.filter(x=>x.storyId===v.storyId&&x.id!==v.id).map(x=>'<details class="story-row"><summary>v'+esc(x.version)+' · '+esc(x.asOf)+'</summary><p>'+esc(x.thesis)+'</p><p>'+esc(x.changeReason)+'</p></details>').join("")+'</details>').join("")+'</div>')+card("Upstream regime projections",Array.isArray(m.regimes)&&m.regimes.length?table(["As of","Mode","State","Kind","Confidence"],m.regimes.map(r=>[esc(r.asOf),esc(r.mode),esc(r.state),esc(r.kind),esc(r.confidence)])):empty("No historical regime projections supplied."),"Shadow projections are upstream historical interpretations, not Pareto-approved current regimes.");
}
function storyJourneyPanel(){
 const j=snapshot.storyJourneys;
 if(!j)return "";
 const stories=j.stories??[];
 const entry=f=>'<article class="story-row"><div class="ps-top"><b>'+esc(f.title)+'</b><span class="tag">'+esc(f.state.replaceAll("_"," "))+'</span></div><p class="small">'+esc(f.sourceDate)+' · '+esc(f.evidence)+' · review '+esc(f.asOf)+' · v'+esc(f.baseline.version)+'</p><p><b>Prior / expectation:</b> '+esc(f.prior)+'</p><p><b>Observation:</b> '+esc(f.observation)+'</p><p><b>Implication:</b> '+esc(f.implication)+'</p><p><b>Next test:</b> '+esc(f.nextTest)+'</p><details><summary>Exact prior version, countercase and sources</summary><p>'+esc(f.baseline.thesis)+'</p><p class="small">'+esc(f.baseline.asOf)+' · version '+esc(f.baseline.id)+'</p><p>'+esc(f.countercase)+'</p><p>'+esc(f.limitations)+'</p>'+reportLink({marker:f.marker})+'<p class="small">Evidence reports: '+esc(f.sourceMarkers.join(", "))+'</p>'+f.sourceLinks.map(u=>'<p><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Original source</a></p>').join("")+'</details></article>';
 return card("Story Journey · linked research",'<div class="inside"><p class="small">'+esc(j.linked)+' dated reviews · '+esc(j.unresolved)+' unresolved version links · '+esc(j.conflicts)+' conflicts withheld. Current evidence does not overwrite historical judgments.</p>'+(stories.length?stories.map(s=>'<details class="story-row" open><summary><b>'+esc(s.title)+'</b> · '+esc(s.retainedEntries)+' retained reviews</summary>'+s.entries.map(entry).join("")+'</details>').join(""):empty("No exact historical-version link in loaded research. Unlinked evidence remains in its normal report."))+'</div>',"Historical baseline plus dated research reviews, not accepted Story or Regime revisions. Bounded retained report window.");
}
function industryThesisPanel(){
 const d=snapshot.industryTheses;if(!d)return card("Industry Thesis Monitor",empty("No qualified industry research receipt loaded."));
 const now=Date.now(),rss=snapshot.industryRss,themeMap={nuclear:["Nuclear & uranium"],grid:["Power & grid"],water:["Water & cooling","AI infrastructure & cooling"],"ai-infrastructure":["AI infrastructure & cooling"],semiconductors:["Semiconductors & memory"],robotics:["Robotics & automation"],minerals:["Critical minerals"],energy:["Oil, LNG & offshore","Macro & energy"],malaysia:["Malaysia & offshore"],agriculture:["Agriculture & fertilisers"],cybersecurity:["Cybersecurity"]};
 const rows=d.rows.map(t=>{
  const r=t.review,leads=(rss?.rows??[]).filter(x=>(themeMap[t.id]??[]).includes(x.theme)&&Date.parse(x.publishedAt)<=now&&now-Date.parse(x.publishedAt)<=72*3600000);
  const history=t.history?.filter(x=>x.marker!==r?.marker)??[];
  return '<article class="story-row"><div class="ps-top"><b>'+esc(t.label)+'</b><span class="tag">'+esc(t.status.replaceAll("_"," "))+'</span></div><p class="small">Research universe examples (not picks): '+esc(t.watch)+'</p><p><b>Structural test:</b> '+esc(t.test)+'</p>'+(r?'<p>'+esc(r.thesis)+'</p><p><b>Tailwind:</b> '+esc(r.tailwind)+'<br><b>Headwind / rival:</b> '+esc(r.headwind)+'</p><p><b>Valuation:</b> '+esc(r.valuation)+'</p><p><b>Next test:</b> '+esc(r.nextTest)+'</p><p class="small">Source '+esc(r.sourceDate)+' · reviewed '+esc(r.asOf)+' · due '+esc(r.reviewBy)+' · '+esc(r.verification)+'</p><details><summary>Prior view, beneficiaries and evidence</summary><p>'+esc(r.prior)+'</p>'+r.beneficiaries.map(c=>'<p><b>'+esc(c.instrument)+'</b> · '+esc(c.status)+' · '+esc(c.exposure)+'</p>').join("")+'<p>'+esc(r.limitations)+'</p>'+r.sourceLinks.map(u=>'<p><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Original evidence</a></p>').join("")+btn("Research report","report",r.marker)+(r.linked?' '+btn("Prior report","report",r.priorMarker):"")+'</details>':empty("No eligible analyst review. Feed activity cannot establish a thesis."))+(rss?'<details><summary>'+esc(leads.length)+' private RSS discovery leads · not verified</summary>'+leads.slice(0,3).map(x=>'<p><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.title)+'</a> <span class="small">'+esc(x.publisher)+' · '+esc(x.publishedAt)+'</span></p>').join("")+'</details>':"")+(history.length?'<details><summary>Retained review history</summary>'+history.map(h=>'<p>'+esc(h.state)+' · '+esc(h.asOf)+' '+btn("Report","report",h.marker)+'</p>').join("")+'</details>':"")+'</article>';
 }).join("");
 return card("Industry Thesis Monitor",'<div class="inside"><p><b>'+esc(d.assessed)+' / '+esc(d.rows.length)+' industries with a retained review</b> · '+esc(d.receipts)+' report receipts · '+esc(d.invalid)+' rejected · '+esc(d.conflicts)+' conflicts.</p><p class="small">Missing or stale evidence is not a negative thesis. Source-linked analyst reviews, not automated trading calls.</p>'+rows+'</div>',"Investigation owns judgments. Private RSS leads are discovery only; no additional scheduler or public feed.");
}
function thesisPage(){
 const now=Date.now(),buckets=snapshot.biases.map(b=>({b,items:b.horizons.map(h=>{
  const r=compassReview(b,h,now),a=h.assessment,current=h.status==="CURRENT"&&a;
  return {h,r,a,current,view:r?.thesis??a?.thesis??"No source-qualified judgment",state:r?(r.due?"REVIEW DUE":r.stance.replaceAll("_"," ")):current?a.direction.replaceAll("_"," "):h.status,trigger:r?.trigger??a?.reviewTrigger??"Establish dated evidence",counter:r?.countercase??a?.countercase??"Not assessed",date:r?.asOf??a?.asOf??"—",by:r?.reviewBy??a?.reviewBy??"—"};
 })}));
 const active=buckets.flatMap(x=>x.items).filter(x=>x.r?!x.r.due:x.current).length;
 const tests=buckets.flatMap(({b,items})=>items.filter(x=>x.h.id==="SHORT").map(x=>[btn(b.label,"bias",b.id),esc(x.state),esc(x.view),esc(x.trigger),esc(x.counter),esc(x.date)]));
 const shortDesk=card("Thesis decision checks · short horizon",table(["Market","State","Current / last view","Next confirmation test","Countercase / risk","Assessed"],tests),"Countercases are research conditions, not automatic stop levels. Review-due views are historical context; open a market for independent medium and long horizons.");
 const show=buckets.map(({b,items})=>'<article class="story-row"><div class="ps-top"><b>'+esc(b.label)+'</b>'+btn("Full thesis / evidence","bias",b.id)+'</div>'+items.map(x=>'<details'+(x.h.id==="SHORT"?' open':"")+'><summary><b>'+esc(x.h.label)+'</b> · '+esc(x.state)+(x.current&&x.r?' · approved '+esc(x.a.bullishWeight)+'% bullish (separate)':'')+'</summary><p>'+esc(x.view)+'</p><p><b>Next test:</b> '+esc(x.trigger)+'</p><p><b>Countercase:</b> '+esc(x.counter)+'</p><p class="small">Assessed '+esc(x.date)+' · review by '+esc(x.by)+'</p>'+(x.r?reportLink(x.r):"")+'</details>').join("")+'</article>').join("");
 const approved=buckets.flatMap(x=>x.items).filter(x=>x.current).length;
 const main=card("Current research judgments · "+active+"/18 covered · "+approved+"/18 approved",'<div class="inside">'+show+'</div>',"Latest source-dated qualitative review and approved weights remain distinct; review due does not mean a directional reversal.");
 const scenarios=card("Competing recovery scenarios",'<div class="inside"><p><b>Sustainable recovery:</b> broad participation, chip leadership, stable credit and reclaimed structure.</p><p><b>Fragile rebound:</b> price improves without leadership or credit confirmation.</p><p><b>Renewed rejection:</b> resistance holds, participation weakens or financing tightens.</p><p class="small">Conditional tests, not an assigned regime.</p></div>');
 return shortDesk+attentionPanel("CHANGES","Material thesis changes")+regimePanel(false)+card("Approved Compass edition",'<div class="inside"><p><b>'+approved+' / 18 current approved assessments</b> · '+active+' / 18 current judgments including qualitative reviews</p><p class="small">'+esc(snapshot.researchEdition?.editionId??"No approved edition identity supplied")+' · as of '+esc(snapshot.researchEdition?.asOf??"—")+'</p></div>',"Approved editions are distinct from qualitative review and underlying collection snapshots.")+overviewEvidenceGroup("Full horizon judgments",main)+overviewEvidenceGroup("Industry theses & story journeys",industryThesisPanel()+storyJourneyPanel())+scenarios+thesisHistoryChanges()+card("Historical evidence",'<div class="inside"><details><summary>Open historical thesis memory and upstream projections</summary>'+historicalThesisPanel()+'</details></div>')+card("Validation",'<div class="inside"><p>Test reclaim persistence, credit and breadth confirmation against historical data.</p>'+btn("Queue recovery hypothesis","queuestudy","conditional-recovery")+'</div>');
}
function nativePriceStructure(r){
 const u=snapshot?.universeDaily;
 const matches=u?.session===r.session?(u.rows??[]).filter(x=>x.symbol===r.symbol&&x.basis==="NATIVE_HISTORY"&&x.session===r.session):[];
 const p=r.priceStructure??(matches.length===1?matches[0].priceStructure:null);
 return p&&r.session===snapshot.expectedSession&&p.session===r.session&&Number.isFinite(r.price)&&Number.isFinite(p.close)&&Math.abs(p.close-r.price)<1e-7?p:null;
}
function compactDailyTrend(r){
 return '<div class="inside">'+[20,50].map(n=>{const t=displayTechnicalCandidates(r,"D",n)[0],b=t?.band;if(!b)return '<div class="small">'+n+'D EMA · unavailable</div>';
 const v=t.price,span=b.upper-b.lower,position=v>b.upper?"Above band":v<b.lower?"Below band":"Inside band",x=span>0?Math.max(6,Math.min(134,30+80*(v-b.lower)/span)):70;
 return '<div class="regime-item"><b>'+n+'D EMA</b><svg viewBox="0 0 140 20" width="110" height="20" role="img" aria-label="'+esc(position)+'"><rect x="30" y="5" width="80" height="10" rx="3" fill="'+(n===20?"#d69c51":"#53977b")+'" opacity=".25"/><path d="M70 3 V17 M0 10 H140" stroke="currentColor" opacity=".4"/><circle cx="'+x+'" cy="10" r="4" fill="currentColor"/></svg><span class="small">'+esc(position)+(t.ready?"":" · limited")+'</span></div><div class="small">'+fmt(b.lower)+' / '+fmt(b.ema)+' / '+fmt(b.upper)+' · '+esc(t.basis)+'</div>';
 }).join("")+'</div>';
}
function groupedPriceStructure(r){
 if(snapshot.publicResearch&&!snapshot.privateMarket)return null;
 const b=snapshot.bulkMarket,session=snapshot.expectedSession;
 if(!session||b?.session!==session||r.session!==session||!Number.isFinite(r.price)||b.sourceUrl!=="https://massive.com/docs/rest/stocks/aggregates/daily-market-summary")return null;
 const rows=(b.rows??[]).filter(x=>x.symbol===r.symbol&&x.session===session&&x.status==="COMPLETED_CLOSE"&&x.source===b.source&&x.close===r.price);
 const p=rows.length===1?rows[0].groupedStructure:null;
 return p?.source==="massive-grouped-unadjusted"&&p.session===session&&p.close===r.price?{...p,ohlcSessions:rows[0].ohlcSessions}:null;
}
function priceStructureCard(r,expanded=false){
 const p=nativePriceStructure(r)??groupedPriceStructure(r);if(!p)return '<div class="small">OHLC reference levels unavailable for this session.</div>';
 const grouped=p.source==="massive-grouped-unadjusted";
 const sourceNote=grouped?'<p class="small">Grouped unadjusted OHLC · '+esc(p.ohlcSessions)+' retained candle sessions. Split effects possible; not native EMA/Quant evidence.</p>':'<p class="small">Native daily history · '+esc(p.session)+'</p>';
 const performance=[["5D",p.returns?.[5]],["21D",p.returns?.[21]],["63D",p.returns?.[63]],["From year open",p.yearOpenPct]].map(([l,v])=>'<div><span class="small">'+esc(l)+'</span><br><b class="'+tone(v)+'">'+pct(v)+'</b></div>').join("");
 const levels=[p.above,{label:"Last close",value:p.close},p.below].filter(Boolean).map(l=>({label:l.label,value:l.value,kind:l.label==="Last close"?"mark":"anchor"}));
 return '<div class="inside">'+sourceNote+'<div class="change-summary">'+performance+'</div><div class="small">Week open '+pct(p.weekPct)+' · Month open '+pct(p.monthPct)+'</div>'+verticalLevels(levels)+'<div class="small">'+(p.patterns?.length?esc(p.patterns.slice(0,2).join(" · ")):"No displayed pattern; coverage may be incomplete")+'</div>'+(expanded?'<details><summary>All validated price references</summary>'+table(["Reference","Price","Session","Distance"],(p.levels??[]).map(l=>[esc(l.label),fmt(l.value),esc(l.date),pct((p.close/l.value-1)*100)]))+'<p class="small">ATR (14-session mean true range) '+fmt(p.atr14)+' · '+esc(p.session)+' · '+esc(p.source)+'</p></details>':"")+'</div>';
}
function emaVisualCards(rows){
 const ready=rows.filter(r=>readyVisualRow(r)),make=r=>'<article class="ps-card vertical-asset"><div class="ps-top"><div><b>'+esc(r.symbol)+'</b><div class="small">'+esc(r.label)+'</div></div><span class="'+tone(r.returns?.[1])+'">'+pct(r.returns?.[1])+'</span></div>'+'<div class="condition-number">'+fmt(r.price)+'</div><div class="small">Last close · '+esc(r.session)+'</div>'+equityClosePath(r)+compactDailyTrend(r)+priceStructureCard(r)+'<details><summary>Full instrument details</summary>'+btn("Full instrument","instrument",r.symbol)+'</details></article>';
 return '<div id="technicards-grid">'+card("Completed-bar technical cards",'<div class="inside"><p class="small">'+ready.length+' / '+rows.length+' rows with current completed closes. Switch to Table for full daily band and missing-data coverage.</p></div>'+(ready.length?'<div class="ps-grid">'+ready.slice(0,12).map(make).join("")+'</div>':empty("No current completed closes for this filter."))+(ready.length>12?'<div class="inside"><details><summary>More technical cards · '+(ready.length-12)+'</summary><div class="ps-grid">'+ready.slice(12).map(make).join("")+'</div></details></div>':""),"EMA bands and momentum are descriptive, not trade recommendations.")+'</div>';
}
function v05Ema(){const rows=visible().filter(r=>momentumFilter==="All"||r.momentum.some(m=>m.frame==="D"&&m.status==="INDICATIVE"&&(momentumFilter==="Crossovers"?["BULLISH","BEARISH"].includes(m.cross):m.zone===momentumFilter)));
 return universeDailyPanel()+'<div class="toolbar">'+["All","OVERBOUGHT","OVERSOLD","Crossovers"].map(x=>btn(x.replaceAll("_"," "),"momfilter",x,momentumFilter===x)).join("")+'</div><div class="toolbar">'+[20,50].map(n=>btn(n+" EMA","period",n,n===period)).join("")+'</div>'+filterBar()+'<div class="toolbar">'+["Cards","Table"].map(x=>btn(x,"emalayout",x,emaLayout===x)).join("")+'</div>'+((group==="All"||group==="Macro proxies")?brokerEvidencePanel("ema"):"")+(emaLayout==="Table"?card("Equity & ETF · completed bar conditions",table(["Instrument","Close","1D","1D Stoch RSI"],rows.map(r=>[ticker(r),fmt(r.price)+'<div class="small">'+esc(r.session??"No entitled close")+'</div>',...["D"].map(f=>{const b=band(r,f);return b&&r.status==="INDICATIVE"?btn(b.warmup==="READY"?b.band.replaceAll("_"," "):"Limited history","band",r.symbol+"|"+f+"|"+period)+'<div class="small">'+fmt(b.lower)+' / '+fmt(b.ema)+' / '+fmt(b.upper)+'</div>':"—";}),...["D"].map(f=>momentumCell(r.momentum.find(m=>m.frame===f)))])),"Momentum uses completed bars only; unconnected histories remain unavailable. Filter uses daily D line."):emaVisualCards(rows))+technicalDesk()+brokerChangePanel()+'<details class="card"><summary>Optional broker and additional market context</summary>'+brokerExtraPanel()+ecbReferencePanel()+sharedMarketPanel()+'</details>';
}
// Publication days are Malaysia calendar dates, not retrieval or review dates.
function creatorPublicationDay(stamp){
 const t=Date.parse(stamp);
 if(!Number.isFinite(t))return null;
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(t)).map(x=>[x.type,x.value]));
 return parts.year+"-"+parts.month+"-"+parts.day;
}
function creatorDayPage(records,selected,now=Date.now()){
 const by=new Map();
 for(const r of records){
  const t=Date.parse(r.publishedAt),day=creatorPublicationDay(r.publishedAt);
  if(!day||t>now)continue;
  if(!by.has(day))by.set(day,[]);
  by.get(day).push(r);
 }
 const days=[...by.keys()].sort((a,b)=>b.localeCompare(a)),index=selected&&days.includes(selected)?days.indexOf(selected):0,day=days[index]??null;
 const rows=day?by.get(day).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||String(a.id).localeCompare(String(b.id))):[];
 return {days,index,day,rows,total:[...by.values()].reduce((n,a)=>n+a.length,0)};
}
function creatorDayPager(p){
 if(!p.day)return "";
 const label=new Intl.DateTimeFormat("en-GB",{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kuala_Lumpur"}).format(new Date(p.day+"T12:00:00+08:00"));
 return '<div class="creator-day-pager"><div><b>'+esc(label)+'</b><div class="small">Publication day · MYT · '+p.rows.length+' of '+p.total+' records · day '+(p.index+1)+' / '+p.days.length+'</div></div><div class="creator-day-controls">'+(p.index>0?btn("Latest","creatorday","latest")+btn("Newer","creatorday",p.days[p.index-1]):'<button class="button" disabled>Newer</button>')+(p.index<p.days.length-1?btn("Older","creatorday",p.days[p.index+1]):'<button class="button" disabled>Older</button>')+'</div></div>';
}
function creatorCoverageSummary(s,now=Date.now()){
 const roster=s.intelligence?.creatorUniverse??[],records=(s.intelligence?.records??[]).filter(r=>r.kind==="CREATOR"&&Number.isFinite(Date.parse(r.publishedAt))&&Date.parse(r.publishedAt)<=now);
 const recent=records.filter(r=>now-Date.parse(r.publishedAt)<=72*3600000),reviewed=r=>["FULL","PARTIAL"].includes(r.transcriptStatus),manual=r=>typeof r.sourceReportMarker==="string"&&/-MANUAL-/.test(r.sourceReportMarker),scheduled=r=>r.scheduledReview===true&&!manual(r)&&roster.includes(r.publisher);
 return {channels:roster.length,covered:roster.filter(n=>recent.some(r=>r.publisher===n&&reviewed(r))).length,independent:recent.filter(r=>reviewed(r)&&scheduled(r)).length,manual:recent.filter(r=>reviewed(r)&&manual(r)).length,pending:recent.filter(r=>!reviewed(r)).length,feed:s.creatorFeedStatus??"UNKNOWN",reader:s.delivery?.["creator-cards"]?.state??"UNKNOWN"};
}
function creatorPage(){
 const all=creatorRecords(),fresh=creatorFreshness(),paged=["Daily synthesis","Creator stories","Transcript library"].includes(creatorView),reviewed=[...fresh.active,...fresh.archive.map(x=>({...x,freshness:"ARCHIVED"}))],pool=creatorView==="Transcript library"?all:paged?[...reviewed,...(creatorView==="Creator stories"?fresh.pending:[])]:fresh.active,filtered=pool.filter(x=>(creatorName==="All"||x.publisher===creatorName)&&(!search||(x.title+" "+x.publisher+" "+x.summary).toLowerCase().includes(search.toLowerCase()))),dayPage=creatorDayPage(filtered,creatorDay),r=paged?dayPage.rows:filtered,usable=r.filter(x=>x.transcriptStatus!=="UNAVAILABLE"),pager=paged?creatorDayPager(dayPage):"";
 const roster=[...new Set([...snapshot.intelligence.creatorUniverse,...all.filter(r=>r.publisher==="Traders Reality"&&r.scheduledReview===true).map(r=>r.publisher)])];
 const coverage=card("Transcript coverage",'<div class="inside"><p>'+esc(snapshot.creatorFeedStatus??"UNAVAILABLE")+' · feed refreshed '+esc(snapshot.creatorFeedAt??"—")+' · reader '+esc(snapshot.delivery?.creators?.state??"Not measured")+' · Individual review cards '+esc(snapshot.creatorCardStatus??"Not measured")+' / '+esc(snapshot.delivery?.["creator-cards"]?.state??"Not measured")+' · '+(snapshot.creatorCardCount??0)+' admitted · '+(snapshot.creatorCardRejected??0)+' rejected</p><p>Publication age is distinct from feed refresh. Pending videos are not reviews. Traders Reality is a manually reviewed supplement, not part of the six-channel scheduled discovery roster.</p></div>'+table(["Creator","Records","Reviewed","Pending","Published in last 72h · reviewed","Latest reviewed publication","Latest discovery"],roster.map(n=>{const a=all.filter(x=>x.publisher===n),u=a.filter(x=>["FULL","PARTIAL"].includes(x.transcriptStatus));return [btn(n,"creatorname",n),a.length,u.length,a.filter(x=>x.transcriptStatus==="UNAVAILABLE").length,u.filter(x=>Date.parse(x.publishedAt)<=Date.now()&&Date.now()-Date.parse(x.publishedAt)<=72*3600000).length,esc(u.map(x=>x.publishedAt).sort().at(-1)??"—"),esc(a.map(x=>x.publishedAt).sort().at(-1)??"—")];})),"A zero means no validated records supplied, not no videos published.");
 const tabs=["Daily synthesis","Creator stories","Contradictions","Stock ideas","Framework insights","Transcript library"];
 const c=creatorCoverageSummary(snapshot),summary=card("Discovery & review coverage · 72h",'<div class="inside"><div class="regime-counts"><span>'+c.covered+' / '+c.channels+' channels with reviewed recent videos</span><span>'+c.independent+' scheduled-card records</span><span>'+c.manual+' manual-marker records</span><span>'+c.pending+' recent pending transcripts</span></div><p class="small">Feed '+esc(c.feed)+' · individual card reader '+esc(c.reader)+'. A scheduled-card marker does not prove an unattended run; compare publication, retrieval and delivery receipts. Missing records do not establish no new uploads.</p></div>');
 let body="";
 if(creatorView==="Daily synthesis")body=deskBrief([["CREATOR","Latest creator research report"]])+card("Latest creator inputs",pager+(usable.length?'<div class="ps-grid creator-grid">'+usable.map(intelCard).join("")+'</div>':empty("No transcript-derived research connected.")),"Cross-creator synthesis needs its own dated research record; this is a source overview, not a consensus forecast.");
 if(creatorView==="Creator stories")body=card("Individual stories",pager+(r.length?'<div class="ps-grid creator-grid">'+r.map(intelCard).join("")+'</div>':empty("No source-dated records.")),"Open each record to inspect claims, evidence, countercase and next check. Full chronological story structure requires a dedicated research edition.");
 if(creatorView==="Contradictions")body=card("Countercases to investigate",usable.length?'<div class="inside">'+usable.map(x=>'<article class="story-row"><h3>'+esc(x.publisher)+'</h3><p>'+esc(x.countercase)+'</p>'+btn("Read evidence","intel",x.id)+'</article>').join("")+'</div>':empty("No eligible records."),"Individual countercases do not establish a cross-creator disagreement. Comparative assessment pending.");
 if(creatorView==="Stock ideas")body=card("Market views & conditional ideas",table(["Creator / source","Assets or topics","Attributed reasoning"],usable.filter(x=>x.creatorDetails?.logic||x.instruments.length).map(x=>[esc(x.publisher)+"<div>"+btn(x.title,"intel",x.id)+"</div>",esc(x.creatorDetails?.topics.join(" · ")||x.instruments.join(" · ")||"Not extracted"),esc(x.creatorDetails?.logic??x.whyItMatters)])),"Conditional reasoning and mentions; not endorsements, verified trade signals or inferred buy/sell orders.");
 if(creatorView==="Framework insights")body=card("Hypothesis candidates",usable.length?'<div class="inside">'+usable.flatMap(x=>x.claims.filter(c=>c.kind==="CREATOR_VIEW"||c.kind==="INTERPRETATION").map((c,j)=>'<article class="story-row"><p>'+esc(c.text)+'</p><div class="small">'+esc(x.publisher)+' · '+esc(x.publishedAt)+' · unvalidated</div>'+btn("Queue for validation","queuestudy",x.id+"|"+x.claims.indexOf(c))+'</article>')).join("")+'</div>':empty("No eligible claims."),"Queue only; no automatically inferred framework changes.");
 if(creatorView==="Transcript library")body=coverage+card("Video evidence",pager+(r.length?table(["Creator","Video","Publication","Retrieval","Transcript"],r.map(x=>[creatorHead(x)+esc(x.publisher),btn(x.title,"intel",x.id),esc(x.publishedAt),esc(x.retrievedAt),esc(x.transcriptStatus)])):empty("No records.")));
 return '<div class="toolbar">'+tabs.map(t=>btn(t,"creatorview",t,t===creatorView)).join("")+'</div><div class="toolbar">'+["All",...roster].map(t=>btn(t,"creatorname",t,t===creatorName)).join("")+'</div>'+summary+body+(creatorView==="Transcript library"?"":'<p class="small">'+pageLink("Transcript coverage and data health","data-health")+'</p>')+reportIndex(["CREATOR"],true);
}
function queueStudy(id){if(studies.some(s=>s.id===id)||studies.length>=40)return;let title,source;
 if(id==="conditional-recovery"){title="Does recovery confirmation improve forward risk-adjusted returns?";source="Local hypothesis";}
 else{const k=id.lastIndexOf("|"),record=creatorRecords().find(r=>r.id===id.slice(0,k)),claim=record?.claims[Number(id.slice(k+1))];if(!record||record.transcriptStatus==="UNAVAILABLE"||!claim||!["CREATOR_VIEW","INTERPRETATION"].includes(claim.kind))return;title=claim.text;source=record.publisher+" · "+record.publishedAt;}
 studies.push({id,title,source});navigate("quant-lab");}
function quantReadinessPanel(){
 const q=snapshot.quantReadiness;
 if(!q||!Array.isArray(q.rows))return card("Frozen Quant protocol",empty("No authorized readiness receipt loaded. Sign in for the private collection receipt if available."),"Not a signal or backtest result.");
 return card("Frozen Quant protocol · "+esc(q.readyForReview)+"/"+esc(q.total)+" ready for protocol review",'<div class="inside"><div class="regime-counts"><span>'+esc(q.present)+' histories present</span><span>'+esc(q.readyForReview)+' structurally ready</span><span>'+esc(q.total-q.readyForReview)+' blocked</span></div><p class="small">'+esc(q.protocol)+' · completed '+esc(q.session??"—")+' · checked '+esc(q.checkedAt??"—")+'</p><p><b>Signal:</b> '+esc(q.signalPresence??"UNKNOWN")+' · <b>Ledger:</b> '+(q.ledgerMutated?"Receipt reports mutation":"No mutation reported")+'</p></div>'+table(["Instrument","Bars","Session","Readiness","Blocking checks"],q.rows.map(x=>[esc(x.symbol),esc(x.bars),esc(x.asOf??"—"),esc(x.status.replaceAll("_"," ")),esc((x.blockers??[]).join(" · ")||"Structural checks passed")])), "Ready is not a qualified signal. Verify adjustment/corporate-action parity and execute the frozen protocol before recording a signal or outcome.");
}
function registeredQuantStudiesPanel(){
 const rows=[
  ["QUANT-RETRO-CAPITULATION-QQQ-v1","Technical","QQQ Friday ≤ −2.5%, next Monday ≤ −1.5%","5 / 20 / 60 sessions","QQQ/SPY native adjusted OHLC; exchange calendar","https://x.com/OddStats/status/2130034264741953677"],
  ["QUANT-RETRO-CREDIT-EQUITY-v1","Intermarket","SPY rising; HY OAS widens versus eases over 20 sessions","5 / 20 / 60 sessions","Licensed HY OAS; matched equity history and publication clock","https://www.federalreserve.gov/econres/notes/feds-notes/updating-the-recession-risk-and-the-excess-bond-premium-20161006.html"],
  ["QUANT-RETRO-DOLLAR-STREAK-v1","Intermarket","First six consecutive positive DXY weeks","1 / 4 / 12 weeks","Exact DXY history; broad USD is a different study","https://x.com/KobeissiLetter/status/2130050935577510116"],
  ["QUANT-RETRO-PRODUCTIVITY-TIGHTENING-v1","Macro / structural","Productivity ≥ 3%, ULC ≤ 0%, Fed tightening","3 / 6 / 12 months","Point-in-time BLS release vintages and Fed policy","https://www.bls.gov/productivity/"],
  ["QUANT-RETRO-SECTOR-LEADERSHIP-REBOUND-v1","Intermarket","20-session relative strength in SPY rebounds below 200 SMA","5 / 20 / 60 sessions","Seven aligned native ETF histories","https://github.com/clydigital/pareto/blob/main/docs/PARETO_QUANT_ACADEMIC_LIBRARY.md"],
  ["QUANT-RETRO-SECTOR-CREDIT-REBOUND-HYG-LQD-v1","Intermarket","Leadership groups crossed with HYG/LQD price-ratio change","5 / 20 / 60 sessions","Nine aligned ETF histories; credit proxy, not OAS","https://github.com/clydigital/pareto/blob/main/docs/PARETO_QUANT_ACADEMIC_LIBRARY.md"]
 ];
 const link="https://github.com/clydigital/pareto/blob/main/docs/PARETO_QUANT_STUDY_REGISTRY.md";
 return card("Registered retrospective studies",'<div class="inside"><div class="regime-counts"><span>6 registered protocols</span><span>Results: see dated Investigation reports</span></div><p>Research only. Registration is not execution or validation. These are separate from the frozen prospective study. <a href="'+link+'" target="_blank" rel="noopener noreferrer">Methodology and qualification rules</a>.</p></div>'+table(["Study / family","Frozen hypothesis","Horizons","Required evidence","Source / discovery"],rows.map(r=>[esc(r[0])+" · "+esc(r[1]),esc(r[2]),esc(r[3]),esc(r[4]),'<a href="'+esc(r[5])+'" target="_blank" rel="noopener noreferrer">Source</a>'])), "No result is inferred from registration. Dated Investigation reports below carry actual reviewed evidence, blockers and limitations.");
}
function retrospectiveResultsPanel(){
 const q=snapshot.marketAccess==="CONNECTED"&&snapshot.privateMarket?snapshot.quantRetrospective:null;
 if(!q||q.version!==1||q.scope!=="OWNER_PRIVATE_MEASUREMENT_ONLY"||!Array.isArray(q.rows))return card("Automated study measurements",empty("No owner-private measurement receipt loaded. A registered study is not a backtest."),"Results never qualify the frozen forward ledger.");
 const label={CAPITULATION:"Capitulation",OTHER_MONDAYS:"Other Mondays",PROXY_WEAKENING:"Credit proxy weaker",PROXY_STRENGTHENING:"Credit proxy stronger",PROXY_FLAT:"Credit proxy flat",SIX_UP_WEEKS:"Six up weeks",OTHER_WEEKS:"Other weeks",PRODUCTIVITY_BOOM:"Productivity boom",OTHER_TIGHTENING:"Other tightening",ALL_TIGHTENING:"All tightening",BROAD:"Broad leadership",MIXED:"Mixed leadership",NARROW:"Narrow leadership",ALL_REBOUNDS:"All in cohort"};
 const fmtQ=x=>Number.isFinite(x)?x.toFixed(2):"—";
 const output=[];
 for(const r of q.rows.slice(0,12)){
  const m=r.measurement;const groups=[];
  const add=(hs,metric,unit)=>{for(const h of (Array.isArray(hs)?hs:[]).slice(0,3))for(const g of (Array.isArray(h.groups)?h.groups:[]).slice(0,16)){if(!Number.isInteger(g.n)||g.n<0)continue;groups.push([esc(metric),esc(h.horizon+" "+h.unit),esc(label[g.group]??g.group),esc(g.n),esc(g.n?fmtQ(100*g.positive/g.n)+"%":"—"),esc(fmtQ(g.mean)+(g.mean===null?"":" "+unit)),esc(fmtQ(g.median)+(g.median===null?"":" "+unit)),esc(g.smallSample?"SMALL SAMPLE":"UNQUALIFIED")]);}};
  if(m){add(m.outcomes?.filter(h=>Array.isArray(h.groups)),m.basis?.startsWith("LEADERSHIP_")||m.basis==="ETF_RELATIVE_PRICE_LEADERSHIP"?"SPY rebound below 200 SMA":"Price / index","%");add(m.allWeeks,"SPY all weeks","%");add(m.drawdownRebounds,"SPY drawdown rebound","%");add(m.spy,"SPY","%");add(m.qqq,"QQQ","%");add(m.lateSpy,"SPY · 2025 onward","%");add(m.lateQqq,"QQQ · 2025 onward","%");for(const h of m.outcomes??[])for(const s of h.series??[])add([{...h,groups:s.groups}],s.id,s.unit);}
  const moodDiagnostic=m?.basis==="ETF_PRICE_MOOD_TRANSITIONS"?'<p class="small">Matched sample '+esc(m.start)+' → '+esc(m.end)+' · '+esc(m.sessions)+' sessions · latest historical state '+esc(m.current?.state??"unknown")+' · transition '+esc(m.current?.transition??"none")+' · '+esc(m.end===q.session?"current session":"historical / stale")+'</p>':"";
  const diagnostic=m?.latestAlignedDay&&typeof m.latestAlignedDay.score==="number"?'<p class="small">Aligned daily diagnostic '+esc(m.latestAlignedDay.date)+' · leadership '+esc(m.latestAlignedDay.score)+'/5 · SPY 20-session '+esc(fmtQ(m.latestAlignedDay.spy20))+'% · '+esc(m.latestAlignedDay.above200?"above":"below")+' 200 SMA · '+esc(m.latestAlignedDay.rebound?"rebound condition met":"rebound condition not met")+(m.latestAlignedDay.credit?' · '+esc(label[m.latestAlignedDay.credit]??m.latestAlignedDay.credit)+' '+esc(fmtQ(m.latestAlignedDay.creditChange))+'%':"")+' · '+esc(m.latestAlignedDay.date===q.session?"aligned to receipt session":"historical / stale relative to receipt session")+'</p><p class="small">Completed week '+esc(m.latestCompletedWeek?.date??"unavailable")+' · '+esc(m.reboundWeeks??0)+' eligible rebound weeks · '+esc(m.excludedWeeks??0)+' excluded windows.</p>':"";
  const inputs=(Array.isArray(r.inputs)?r.inputs:[]).slice(0,12).map(x=>esc(x.id+" "+x.start+" → "+x.asOf)).join(" · ");
  output.push('<details class="inside"><summary><b>'+esc(r.id)+'</b> · '+esc(r.status)+'</summary><p class="small">'+inputs+'</p>'+diagnostic+moodDiagnostic+'<p>'+esc((r.blockers??[]).join(" · "))+'</p>'+(groups.length?table(["Metric","Horizon","Group","N","Positive","Mean","Median","Status"],groups):empty("No measured outcome."))+'</details>');
 }
 return card("Automated retrospective measurements",'<div class="inside"><p>Owner private · measured '+esc(q.checkedAt)+' · completed session '+esc(q.session??"unknown")+' · qualified 0. Historical inputs may lag this session. Proxies and revised-vintage studies are distinct from exact protocols.</p></div>'+output.join(""),"Research only; no rank, weight or ledger mutation.");
}
function manualQuantVaultPanel(){
 if(snapshot.quantVaultAccess!=="OWNER"||!["CONNECTED","SESSION_MISMATCH"].includes(snapshot.marketAccess))return card("Manual Quant research vault",empty("Sign in to inspect private study receipts."),"No automatic research or qualification.");
 const raw=snapshot.quantVault;
 if(!Array.isArray(raw))return card("Manual Quant research vault",empty("Vault read unavailable. Existing review receipts are not inferred."),"Refresh after owner access is restored.");
 const allowed=new Set(["REGISTERED_NOT_TESTED","BLOCKED","MEASURED_UNQUALIFIED","REPLICATED","VALIDATED","REJECTED"]);
 const gates=["protocol","data","replication","benchmark","uncertainty","holdout","manual_review"];
 const rows=raw.slice(0,100).filter(r=>r&&typeof r.study_id==="string"&&allowed.has(r.stage)&&typeof r.title==="string"&&typeof r.recorded_at==="string"&&Array.isArray(r.blockers));
 const latest=new Map();for(const r of rows)if(!latest.has(r.study_id))latest.set(r.study_id,r);
 const output=[];
 for(const r of latest.values()){
  const count=gates.filter(g=>r.gates?.[g]===true).length;
  const safe=typeof r.receipt_url==="string"&&/^https:\/\/(?:docs\.google\.com\/document\/d\/|github\.com\/clydigital\/pareto\/blob\/)/.test(r.receipt_url);
  const link=safe?'<a href="'+esc(r.receipt_url)+'" target="_blank" rel="noopener noreferrer">Evidence receipt</a>':"Evidence link unavailable";
  const history=rows.filter(x=>x.study_id===r.study_id);
  output.push('<details class="inside"><summary><b>'+esc(r.title)+'</b> · '+esc(r.stage)+' · '+esc(count)+'/7 review checks</summary><p class="small">'+esc(r.study_id)+' · '+esc(r.protocol_version??"unknown")+' · Evidence '+esc(r.evidence_date??"unknown")+' · Recorded '+esc(r.recorded_at)+'</p><p>'+esc(r.summary??"")+'</p><p class="small">Minimum completed sample: '+esc(Number.isInteger(r.sample_min)?r.sample_min:"not established")+' · '+link+'</p><p>'+esc(r.blockers.join(" · ")||"No recorded blockers")+'</p><p class="small">'+gates.map(g=>esc(g.replaceAll("_"," "))+": "+(r.gates?.[g]===true?"checked":"not attested")).join(" · ")+'</p>'+(history.length>1?table(["Recorded","Review","Stage"],history.map(x=>[esc(x.recorded_at),esc(x.review_key),esc(x.stage)])):"")+'</details>');
 }
 const validated=[...latest.values()].filter(x=>x.stage==="VALIDATED").length;
 return card("Manual Quant research vault",'<div class="inside"><p>'+esc(latest.size)+' studies · '+esc(rows.length)+' recent reviews · '+esc(validated)+' validated. Review evidence is dated, not a live signal. Latest 100 records; older rows remain in storage.</p><p>Manual sweep only. Existing deterministic refreshes are measurement-only; eligibility requires independent evidence and a recorded manual review.</p></div>'+(output.join("")||empty("No manual study receipts recorded.")),"No weight, trade, or frozen ledger changes.");
}
function structuralRows(s){
 const q=s?.marketAccess==="CONNECTED"&&s.privateMarket&&!s.privateMarket.stale?s.quantRetrospective?.signalWatch:null;
 if(q?.version!==1||q.scope!=="OWNER_PRIVATE_RESEARCH_WATCH"||!Array.isArray(q.rows)||s.quantRetrospective?.session!==s.expectedSession||!s.expectedSession)return [];
 return q.rows.filter(r=>r.status==="MEASURED_UNQUALIFIED"&&r.asOf===r.session&&r.downturn?.asOf===r.session&&(r.symbol==="BTCUSDT"?r.session===new Date(Date.now()-86400000).toISOString().slice(0,10):r.session===s.expectedSession));
}
function structuralInline(s,symbol){
 const r=structuralRows(s).find(x=>x.symbol===symbol),d=r?.downturn;
 if(!d)return "";
 return '<div class="small"><b>Structural:</b> '+esc(d.state.replaceAll("_"," "))+' · '+esc(d.underwaterDays)+'d from observed peak · '+esc(Number.isFinite(d.recoveredPct)?d.recoveredPct.toFixed(1)+"% repaired":"No active 10% episode")+(d.failedRecovery?.count?' · '+esc(d.failedRecovery.count)+' failed rallies':"")+(d.recoveryQuality?' · midpoint '+esc(d.recoveryQuality.status.replaceAll("_"," ")): "")+' · '+esc(r.asOf)+'</div>';
}
function structuralContextPanel(s,mode,symbols){
 if(s?.marketAccess!=="CONNECTED"||!s.privateMarket)return "";
 const all=structuralRows(s),rows=symbols?all.filter(r=>symbols.includes(r.symbol)):all;
 const label={ema:"EMA duration",hotpicks:"Hotpicks · value-trap review",power:"Power Stack · opportunity cost",stress:"Financial stress · recovery cross-check",quant:"Structural recovery research"}[mode]??"Structural recovery";
 if(!rows.length)return card(label,empty("No current verified structural receipt for this scope."),"No missing signal interpreted as weakness.");
 const number=(v,unit="")=>Number.isFinite(v)?v.toFixed(1)+unit:"—";
 const items=rows.map(r=>{const d=r.downturn,w=(d.weeklyDurations??[]).map(x=>x.period+"W: "+(x.belowWeeks===null?"warmup":(x.lowerBound?"≥":"")+x.belowWeeks+"w below")).join(" · "),o=(d.opportunity??[]).map(x=>x.horizonMatchedSessions+"s: "+number(x.relativePct,"%")).join(" · ");
 const quality=d.recoveryQuality; const held=quality?" · midpoint "+quality.status.replaceAll("_"," ")+" · "+quality.failures+" lost reclaims · "+quality.failedThenNewLow+" followed by new low":"";
 const failed=d.failedRecovery?d.failedRecovery.count+" failed 10% rallies"+(d.failedRecovery.lastFailureDate?" · last "+d.failedRecovery.lastFailureDate:""):"No active episode";
 const landmark=d.landmark; const analog=landmark?.age!=null?"Age "+landmark.age+" bars · depth "+landmark.depthBand+"% band · "+landmark.nMatched+" matched / "+landmark.nAge+" same-age prior episodes; "+landmark.rows.map(h=>h.horizonSessions+" bars: "+h.stillUnderwater+"/"+h.n+" underwater, "+h.freshLow+"/"+h.n+" fresh low").join("; "):landmark?.status??"Unavailable";
 const cash=(d.cashOpportunity??[]).map(x=>x.horizonBars+" bars: "+number(x.relativePct,"%")).join(" · ");
 const cohorts=(d.survivalResearch??[]).map(x=>x.thresholdPct+"%: "+x.completed+" recovered / "+x.censored+" censored; "+x.survival.map(h=>h.horizonSessions+"s "+(h.estimate==null?h.status:(100*h.estimate).toFixed(0)+"% descriptive") ).join(", ")).join(" | ");
 return [esc(r.symbol),esc(r.asOf),esc(d.state.replaceAll("_"," ")),esc(mode==="ema"?w||"Unavailable":mode==="power"?(o||"Unavailable")+" | vs hypothetical cash carry: "+(cash||"Unavailable"):mode==="quant"?failed+held+" · prior peak acceleration "+(d.blowOff?.match==null?"unknown":d.blowOff.match?"matched":"not matched"):failed),...(mode==="quant"?[esc(cohorts||"Unavailable"),esc(analog)]:[])];});
 return card(label,table(["Instrument","Session","Structural state",mode==="ema"?"Consecutive completed weeks below EMA":mode==="power"?"Relative price return vs SPY (matched sessions)":"Failed recovery / peak context",...(mode==="quant"?["Historical survival research · not forecast","Age & depth matched · counts, not forecasts"]:[])],items),mode==="stress"?"Compare independently with dated credit, real yields and breadth above. Stress is context, not a causal or calibrated signal.":mode==="power"?"SPY-relative price returns; cash comparison uses hypothetical lagged 3-month Treasury yield accrual (current vintage), not realized bill returns. No dividends, CPI or portfolio decision.": "Research only. No automatic rank or weight change; 1/3/6/12-month forecasts remain unvalidated.");
}
function downturnPersistencePanel(q){
 const fmt=(x,s="")=>Number.isFinite(x)?x.toFixed(1)+s:"—";
 const rows=q.rows.map(r=>{const d=r.downturn;if(!d||d.asOf!==r.asOf)return [esc(r.symbol),"Unavailable<div class=\"small\">"+esc(r.downturnBlocker??"No current verified receipt")+"</div>","—","—","—","—","—","—","—"];return [esc(r.symbol),esc(d.state.replaceAll("_"," ")),esc(fmt(d.drawdownPct,"%"))+'<div class="small">Observed peak '+esc(d.peakDate)+(d.peakBoundaryLimited?" · boundary limited":"")+'</div>',esc(d.underwaterDays+" days")+'<div class="small">Since trough '+esc(d.daysSinceTrough)+"d</div>",esc(fmt(d.midpoint))+'<div class="small">'+esc(fmt(d.recoveredPct,"%"))+' recovered</div>',esc(d.weaknessCount==null?"—":d.weaknessCount+"/5")+'<div class="small">'+esc(d.negativeTrend?"Falling 200 SMA":"Trend not negative")+' · 20W '+esc(d.weekly20?.status==="READY"?d.weekly20.position:"Unavailable / warmup")+' · 12m '+esc(fmt(d.momentum12mPct,"%"))+'</div>',esc(fmt(d.relative63Pct,"%")),esc(d.q3LowerHigh==null?"Unavailable":d.q3LowerHigh?"Lower high":"No lower high")+'<div class="small">'+esc(d.q3Year)+'</div>',esc(d.persistence.map(x=>x.horizonSessions+"d: "+x.stillUnderwater+"/"+x.n+(x.status==="INSUFFICIENT_SAMPLE"?" (small N)":"")).join(" · "))];});
 return '<div class="inside"><h3>Post-blow-off recovery & downturn persistence</h3><p>Observed-history close peaks; 10% drawdown episodes, 252-bar minimum, 50% recovery, lower highs/lows, 63-session momentum, 200 SMA trend and SPY-relative performance. Legacy completed-episode counts conditional on current age are selection-biased; see censored descriptive research below. Not forecast probabilities. 20/60/120 horizons are sessions (BTC UTC days). Missing or unverified history is unavailable; no lifetime ATH or real-return claim.</p></div>'+table(["Asset","Recovery state","Drawdown","Time underwater","Midpoint / recovery","Weakness checks","Relative 63 vs SPY","Q3 vs H1","Legacy completed-only count"],rows);
}
function pizzinoSignalWatchPanel(){
 const q=snapshot.marketAccess==="CONNECTED"&&snapshot.privateMarket?snapshot.quantRetrospective?.signalWatch:null;
 const about='<div class="inside"><p>Daily research watch · SPY, QQQ, IWM, DIA, RSP, SMH, SOXX, XLK, GLD, SLV, UUP, MAGS, NVDA, TSLA, MSTR, BTCUSDT. ETF proxies are not spot indices. BTC uses UTC daily closes.</p><p>Three-bar reversal and loss recapture: promising BTC pilot, small sample. Sweeps and midpoint: diagnostics only. Top warning: inconclusive. No validated edge or score adjustment.</p></div>';
 if(!q||q.version!==1||q.scope!=="OWNER_PRIVATE_RESEARCH_WATCH"||!Array.isArray(q.rows))return card("Pizzino · daily index signal watch",about+empty("Current research receipt not available. Sign in and use the latest completed collection."),"No current match inferred from missing data.");
 const keys=["reversal","lossRecapture","sweep","highVolumeSweep","midpointReclaim","topWarning"];
 const fmt=(r,k)=>{const v=r.signals?.[k],d=r.lastMatches?.[k];return esc(v==="MATCH"?"MATCH":v==="NO_MATCH"?"No match":"Unavailable")+(typeof d==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(d)?'<div class="small">Last '+esc(d)+'</div>':"");};
 const rows=q.rows.slice(0,16).map(r=>[esc(r.symbol),esc(r.asOf??"—")+'<div class="small">'+esc(r.source??"No source")+'</div>',...keys.map(k=>fmt(r,k)),esc(r.status==="MEASURED_UNQUALIFIED"?"Research only":"Unavailable")+'<div class="small">'+esc((r.blockers??[]).join(" · "))+'</div>']);
 return card("Pizzino · daily index signal watch",about+'<div class="inside"><p class="small">Checked '+esc(q.checkedAt??"—")+' · '+esc(q.rows.filter(r=>r.status==="MEASURED_UNQUALIFIED").length)+'/'+esc(q.rows.length)+' instruments measured · last match within 20 completed bars only.</p></div>'+table(["Instrument","Completed session / source","3-bar reversal","Loss recapture","Sweep","High-volume sweep","50% reclaim","3-bar top","Evidence"],rows)+downturnPersistencePanel(q)+structuralContextPanel(snapshot,"quant"),"Observed patterns only; no trade instruction, rank, weight or ledger mutation.");
}
function monthlyDcaResearchPanel(){return card("DCA vs confirmation · monthly research",'<div class="inside"><p>Registered manual study: 20% drawdown, twelve equal monthly deposits, 12/36/60-month outcomes. Compare immediate DCA, 38.2/50/61.8% running-range reclaims, sustained 50% reclaim plus rising 10-month SMA, cash carry and adjusted SPY. Confirmation uses the prior completed monthly observation. CPI adjusts each dated contribution; modeled fees and lagged Treasury yields are included. A spot monthly observation is not an executable price.</p><p><b>Evidence status:</b> exploratory pilot; small independent episode count; no calibrated recovery probability or change to rankings. Private input data and results are not published in the dashboard. See the Investigation receipt or run the local review with authorized data.</p><p><a href="https://github.com/clydigital/pareto/blob/main/docs/PARETO_QUANT_STUDY_REGISTRY.md" target="_blank" rel="noopener noreferrer">Study protocol</a></p></div>',"Research only; no automatic recommendation.");}
function quantPage(){return quantReadinessPanel()+registeredQuantStudiesPanel()+reportIndex(["INVESTIGATION"],true)+pizzinoSignalWatchPanel()+monthlyDcaResearchPanel()+retrospectiveResultsPanel()+manualQuantVaultPanel()+card("Research validation queue",'<div class="inside"><p>Queue candidate hypotheses from Creator Intelligence or Thesis Monitor. This session-only queue does not run backtests or persist private claims to browser storage.</p>'+btn("Queue recovery framework","queuestudy","conditional-recovery")+'</div>'+(studies.length?table(["Hypothesis","Origin","Status","Action"],studies.map(s=>[esc(s.title),esc(s.source),"NOT TESTED",btn("Remove","removestudy",s.id)])):empty("No queued hypotheses.")))+card("Study requirements",'<div class="inside"><p>Define universe, point-in-time data, benchmark, holding period, transaction costs, sample size and out-of-sample validation before reporting results.</p></div>');}
const inputField=(id,label)=>'<label class="tool-field">'+esc(label)+'<input id="'+id+'" type="number" step="any" inputmode="decimal" placeholder="Enter value"></label>';
function toolsPage(){return '<div class="grid2">'+card("Position sizing",'<div class="inside">'+inputField("riskCapital","Account equity (account currency)")+inputField("riskPct","Risk %")+inputField("stopDist","Stop distance (price units)")+inputField("pointValue","Value per price unit per quantity")+btn("Calculate","calc","risk")+'<p class="tool-output" id="riskOut" aria-live="polite">Enter values.</p></div>',"Excludes spread, slippage, fees, leverage and instrument-specific lot restrictions.")+card("MYR allocation",'<div class="inside">'+inputField("allocation","Budget MYR")+inputField("fxRate","MYR per unit of listing currency (1 for MYR)")+inputField("unitPrice","Share price in listing currency")+inputField("lotSize","Quantity increment / lot size")+btn("Calculate","calc","allocation")+'<p class="tool-output" id="allocationOut" aria-live="polite">Enter values.</p></div>',"Manual inputs only. No inferred account cash or live exchange rate.")+card("PE / PEG",'<div class="inside">'+inputField("pePrice","Price")+inputField("eps","EPS, same currency and basis")+inputField("growth","Expected EPS growth (%)")+btn("Calculate","calc","pe")+'<p class="tool-output" id="peOut" aria-live="polite">Enter values.</p></div>',"Negative or zero earnings/growth do not produce a meaningful conventional PE/PEG.")+card("EV / EBITDA",'<div class="inside">'+inputField("marketCap","Market cap")+inputField("debt","Debt")+inputField("cash","Cash")+inputField("ebitda","EBITDA")+btn("Calculate","calc","ev")+'<p class="tool-output" id="evOut" aria-live="polite">Enter values.</p></div>',"Simplified EV; excludes preferred shares, minority interests and other adjustments. All inputs same currency and scale.")+'</div>';}
function calculate(k){const n=id=>$(id)?.value.trim()?Number($(id).value):NaN,pos=v=>Number.isFinite(v)&&v>0,nonneg=v=>Number.isFinite(v)&&v>=0;let out="Invalid or incomplete inputs.";
 if(k==="risk"){const a=n("riskCapital"),p=n("riskPct"),d=n("stopDist"),v=n("pointValue");if([a,p,d,v].every(pos)&&p<=100){const risk=a*p/100,q=risk/(d*v);if(Number.isFinite(q))out="Risk budget "+fmt(risk)+" · theoretical quantity "+fmt(q);} $("riskOut").textContent=out;}
 if(k==="allocation"){const a=n("allocation"),f=n("fxRate"),p=n("unitPrice"),l=n("lotSize");if([a,f,p,l].every(pos)){const lots=Math.floor(a/(f*p*l)),q=lots*l,c=q*f*p;if(Number.isFinite(c))out="Quantity "+q.toLocaleString("en-US",{maximumFractionDigits:8})+" · MYR "+fmt(c)+" · remainder "+fmt(a-c);} $("allocationOut").textContent=out;}
 if(k==="pe"){const p=n("pePrice"),e=n("eps"),g=n("growth");if(pos(p)&&pos(e)){out="PE "+fmt(p/e)+"x · PEG "+(pos(g)?fmt(p/e/g):"—");} $("peOut").textContent=out;}
 if(k==="ev"){const m=n("marketCap"),d=n("debt"),c=n("cash"),e=n("ebitda");if(pos(m)&&nonneg(d)&&nonneg(c)&&pos(e)){const v=m+d-c;out="EV "+fmt(v)+" · EV/EBITDA "+(v>0?fmt(v/e)+"x":"—");} $("evOut").textContent=out;}
}

// Poll the owner-only snapshot, never the external providers. Avoid interrupting
// calculators, open detail dialogs, or hidden tabs. Auth expiry still clears private data.
// Age visible sentiment rows locally, even while normal snapshot polling is paused.
function expireAdanosRows(now=Date.now()){
 for(const row of document.querySelectorAll("[data-adanos-expiry]")){
  if(Number(row.dataset.adanosExpiry)<=now)row.remove();
 }
 for(const table of document.querySelectorAll("[data-adanos-table]")){
  if(!table.querySelector("[data-adanos-expiry]")){table.hidden=true;const note=table.nextElementSibling;if(note?.hasAttribute("data-adanos-empty"))note.hidden=false;}
 }
}
function pollPrivateSnapshot(){
 if(typeof window.paretoReadSnapshot!=="function"||document.visibilityState!=="visible"||$("drawer").open||page==="research-tools"||document.activeElement?.matches?.("input,textarea,select"))return;
 refresh();
}
const initial=location.hash.slice(1),canonical=canonicalPage(initial);if(pages.some(p=>p.id===canonical)){page=canonical;if(initial!==canonical)location.hash=canonical;}else if(typeof window.paretoReadSnapshot==="function")page="overview";render();refresh();
if(typeof window.setInterval==="function"){window.setInterval(pollPrivateSnapshot,5*60000);window.setInterval(expireAdanosRows,15000);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){expireAdanosRows();pollPrivateSnapshot();}});}
