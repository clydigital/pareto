// Private reuse lane: curated public research symbols, never account holdings.
export const SHARED_GROUPS={"Water infrastructure":["MWA","XYL","PNR","AWK","WTS"],"Cash-generating technology":["AMZN","GOOGL","MSFT","META","AAPL","IBM"],"Healthcare":["CI","IBB","XBI","CVS"],"Real estate and income":["MAA","O","INVH","PLD"],"Cybersecurity":["PANW","CRWD","FTNT","BUG","NET"],"Power and nuclear":["CEG","BWXT","VST","NUKZ","SMR","CCJ","GEV"],"Semiconductors and AI funding":["NVDA","MU","AVGO","AMD","ORCL","CRWV","NBIS"],"Growth and bonds":["GRAB","VGIT","TLT","SGOV","TTWO","TSLA","XOM"]};
export const SHARED_US_SYMBOLS=Object.freeze(Object.values(SHARED_GROUPS).flat());
const allowed=new Set(SHARED_US_SYMBOLS),pos=x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<1e12;
const day=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const url=x=>{try{const u=new URL(x);return u.protocol==="https:"&&!u.username&&!u.password&&["query1.finance.yahoo.com","query2.finance.yahoo.com","finance.yahoo.com","stooq.com","www.stooq.com","api.massive.com","massive.com","open.longbridge.com","finnhub.io","www.finnhub.io","investors.paloaltonetworks.com","www.stockquote.io","www.quantellect.ai","ycharts.com","www.quiverquant.com"].includes(u.hostname)?u.href:null}catch{return null}};
const returns=(p,n)=>p.length>=n+1?100*(p.at(-1).close/p.at(-1-n).close-1):null;
const points=(raw,sessions,close)=>{if(!Array.isArray(raw)||raw.length!==4||sessions.length<4)return [];const dates=sessions.slice(0,4).reverse();return raw.every((x,i)=>x?.date===dates[i]&&pos(x.close))&&Math.abs(raw[3].close-close)<1e-7?raw.map(x=>({date:x.date,close:x.close})):[]};
const validSource=new Set(["Longbridge regular-session close","Finnhub regular-session close","Yahoo Finance historical session close","Historical completed regular-session close"]);
export function sanitizePowerTape(raw,expected,now=Date.now()){
 if(raw?.contractVersion!=="power-stack-public-prices/1"||!Array.isArray(raw.rows)||raw.rows.length>120||!Number.isFinite(Date.parse(raw.generatedAt))||Date.parse(raw.generatedAt)>now+60000||now-Date.parse(raw.generatedAt)>8*86400000||!day(expected))return null;
 const seen=new Set(),rows=[];
 for(const x of raw.rows){if(!allowed.has(x?.ticker)||x.currency!=="USD"||x.providerSymbol!==x.ticker||x.status!=="CLOSED"||x.sessionDate!==expected||!pos(x.close)||!url(x.sourceUrl)||!["Yahoo Finance daily chart (unofficial, delayed)","Stooq historical daily bars (unofficial, delayed)"].includes(x.sourceName))continue;
 if(seen.has(x.ticker))return null;seen.add(x.ticker);
 const t=x.technicals,ema={};if(t?.contractVersion==="power-stack-daily-technicals/1"&&t.status==="OBSERVED"&&t.asOf===expected&&Number.isSafeInteger(t.lookbackSessions)&&t.lookbackSessions>=20&&t.lookbackSessions<=10000)for(const n of [20,50,100,200]){const b=t.emaBands?.[n];if(b&&pos(b.lower)&&pos(b.basis)&&pos(b.upper)&&b.lower<=b.basis&&b.basis<=b.upper&&b.sdMultiplier===(n<=50?1:n===100?.5:.25)&&t.lookbackSessions>=n)ema[n]={lower:b.lower,ema:b.basis,upper:b.upper,bars:t.lookbackSessions,warmup:t.lookbackSessions>=5*n?"READY":"SHORT_WARMUP"};}
 rows.push({ticker:x.ticker,providerSymbol:x.ticker,currency:"USD",status:"CLOSED",sessionDate:expected,close:x.close,sourceName:x.sourceName,sourceUrl:url(x.sourceUrl),closeHistory:Array.isArray(x.closeHistory)?x.closeHistory.slice(-4).map(p=>({date:p?.date,close:p?.close})):[],change3dPct:Number.isFinite(x.change3dPct)?x.change3dPct:null,technicals:{contractVersion:"power-stack-daily-technicals/1",status:"OBSERVED",asOf:expected,lookbackSessions:t?.lookbackSessions??0,emaBands:Object.fromEntries(Object.entries(ema).map(([n,b])=>[n,{basis:b.ema,lower:b.lower,upper:b.upper,sdMultiplier:Number(n)<=50?1:Number(n)===100?.5:.25}])),stochRsiD:Number.isFinite(t?.stochRsiD)&&t.stochRsiD>=0&&t.stochRsiD<=100?t.stochRsiD:null}});
 }
 return {contractVersion:raw.contractVersion,generatedAt:raw.generatedAt,rows};
}
export function sanitizeLedger(raw,expected,sessions){
 if(!Array.isArray(raw)||raw.length>400||!day(expected))return [];
 const valid=raw.filter(x=>allowed.has(x?.ticker)&&x.currency==="USD"&&x.timestamp_basis==="source_observation"&&validSource.has(x.source_name)&&url(x.source_url)&&day(x.observed_on)&&sessions.includes(x.observed_on)&&pos(Number(x.price)));
 // Exact source and source date. No owner id, balances, quantities or account metadata.
 return valid.map(x=>({ticker:x.ticker,currency:"USD",observed_on:x.observed_on,price:Number(x.price),source_name:x.source_name,source_url:url(x.source_url),timestamp_basis:"source_observation"}));
}
export function nativeTechnical(r,expected,price){
 if(!r||r.session!==expected||!pos(r.price)||!pos(price)||Math.abs(r.price/price-1)>.005||r.scan?.asOf!==expected||r.scan?.recentSessionQuality?.status!=="VERIFIED"||r.scan.recentSessionQuality.expectedSession!==expected||r.scan.recentSessionQuality.missingSessions?.length||r.scan.recentSessionQuality.unexpectedSessions?.length)return null;
 const obs=r.scan.observations;if(!Array.isArray(obs))return null;
 const bands={};for(const frame of ["D","W","M"]){bands[frame]={};for(const n of [20,50,100,200]){const b=obs.find(x=>x.frame===frame&&x.period===n&&x.asOf===expected);if(b&&pos(b.lower)&&pos(b.ema)&&pos(b.upper)&&b.lower<=b.ema&&b.ema<=b.upper&&b.multiplier===(n<=50?1:n===100?.5:.25)&&["READY","SHORT_WARMUP"].includes(b.warmup))bands[frame][n]={basis:b.ema,lower:b.lower,upper:b.upper,warmup:b.warmup,samples:b.sampleCount};}}
 if(!Object.keys(bands.D).length)return null;
 const d=r.momentum?.find(x=>x.frame==="D"&&x.asOf===expected&&x.status==="INDICATIVE");
 return {contractVersion:"pareto-native-technicals/1",asOf:expected,emaBands:bands.D,frames:bands,stochRsiD:Number.isFinite(d?.d)&&d.d>=0&&d.d<=100?d.d:null};
}
export function sharedMarket(base,ledger=[],tape=null,now=Date.now()){
 const expected=base.expectedSession,bulk=base.bulkMarket,sessions=Array.isArray(bulk?.sessions)?bulk.sessions.filter(day).slice(0,6):[];
 if(!day(expected)||sessions[0]!==expected)return {session:expected??null,rows:[],coverage:{total:SHARED_US_SYMBOLS.length,current:0,paths:0,technical:0},state:"SESSION_CALENDAR_UNAVAILABLE"};
 const ps=sanitizePowerTape(tape,expected,now),l=sanitizeLedger(ledger,expected,sessions),source=bulk?.source,grouped=Array.isArray(bulk?.rows)?bulk.rows:[],native=[...(Array.isArray(base.rows)?base.rows:[]),...(Array.isArray(base.sharedHistoryRows)?base.sharedHistoryRows:[])];
 const rows=SHARED_US_SYMBOLS.map(symbol=>{
 const n=native.find(r=>r.symbol===symbol&&r.session===expected&&pos(r.price)),g=grouped.find(r=>r.symbol===symbol&&r.session===expected&&r.status==="COMPLETED_CLOSE"&&r.source===source&&source==="Massive grouped daily · unadjusted price"&&pos(r.close)),t=ps?.rows.find(r=>r.ticker===symbol),q=l.find(r=>r.ticker===symbol&&r.observed_on===expected);
 const compare=[n?.price,g?.close,t?.close,q?.price].filter(pos),disagree=compare.length>1&&Math.max(...compare)/Math.min(...compare)-1>.005;
 const gp=g?points(g.closeHistory,sessions,g.close):[],tp=t?points(t.closeHistory,sessions,t.close):[],np=n?points(n.closeHistory,sessions,n.price):[];
 const lp=q?points(sessions.slice(0,4).reverse().map(date=>{const v=l.find(x=>x.ticker===symbol&&x.observed_on===date&&x.source_name===q.source_name);return {date,close:v?.price}}),sessions,q.price):[];
 const make=(price,path,ret,route,sourceName,sourceUrl)=>({symbol,price,session:expected,closeHistory:path,returns:{1:path.length?returns(path,1):null,3:path.length?returns(path,3):Number.isFinite(ret)?ret:null},route,sourceName,sourceUrl,currency:"USD"});
 // Prefer a complete native source, then an existing complete shared source; no cross-provider stitching.
 let row=n&&np.length?make(n.price,np,n.returns?.[3],"PARETO_HISTORY",n.sourceUrl,n.sourceUrl):g&&gp.length?make(g.close,gp,g.returns?.[3],"PARETO_GROUPED",source,bulk.sourceUrl):t&&tp.length?make(t.close,tp,t.change3dPct,"POWER_STACK_TAPE",t.sourceName,t.sourceUrl):n?make(n.price,[],n.returns?.[3],"PARETO_HISTORY",n.sourceUrl,n.sourceUrl):g?make(g.close,[],g.returns?.[3],"PARETO_GROUPED",source,bulk.sourceUrl):q?make(q.price,lp,null,"OWNER_LEDGER",q.source_name,q.source_url):t?make(t.close,[],t.change3dPct,"POWER_STACK_TAPE",t.sourceName,t.sourceUrl):{symbol,price:null,session:null,closeHistory:[],returns:{1:null,3:null},route:"UNAVAILABLE",sourceName:null,sourceUrl:null,currency:"USD"};
 // Technical context is explicitly separate, never promoted to native READY history.
 const matched=t&&pos(row.price)&&Math.abs(t.close/row.price-1)<=.005;
 const own=nativeTechnical(n,expected,row.price);const hasFallback=matched&&Object.keys(t.technicals?.emaBands??{}).length>0;
 const br=Array.isArray(base.sharedBridgeRows)?base.sharedBridgeRows.find(b=>b.symbol===symbol&&b.session===expected&&b.technical?.contractVersion==="pareto-close-bridge/1"&&b.technical.asOf===expected&&b.technical.appendedSessions>=1&&b.technical.appendedSessions<=7&&b.technical.overlapSessions===3&&pos(row.price)&&b.price===row.price):null;
 const projected=br&&!disagree&&!own&&!hasFallback?br.technical:null;
 return {...row,disagree,technical:own??(hasFallback?t.technicals:projected),technicalClose:own?n.price:hasFallback?t.close:projected?row.price:null,technicalSource:own?"Pareto native history · source-dated":hasFallback?t.sourceName:projected?"Pareto provisional close bridge":null};
 });
 return {session:expected,rows,coverage:{total:rows.length,current:rows.filter(r=>pos(r.price)).length,paths:rows.filter(r=>r.closeHistory.length===4).length,technical:rows.filter(r=>Object.keys(r.technical?.emaBands??{}).length>0).length,nativeTechnical:rows.filter(r=>r.technical?.contractVersion==="pareto-native-technicals/1").length,projectedTechnical:rows.filter(r=>r.technical?.contractVersion==="pareto-close-bridge/1").length},state:"SOURCE_DATED"};
}
// Do not call external evidence readers when native coverage already suffices.
export function needsSharedFallback(m){const c=m?.coverage;return !c||c.total!==SHARED_US_SYMBOLS.length||c.current<c.total||c.paths<c.total||c.technical<c.total;}
export const POWER_TAPE_URL="https://clydigital.github.io/power-stack/market-prices.json";
export async function readPowerTape(expected,transport=fetch,now=Date.now()){
 try{const r=await transport(POWER_TAPE_URL,{cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(9000)});if(!r.ok)return null;const rd=r.body?.getReader();if(!rd)return null;let n=0,s="";const d=new TextDecoder();try{for(;;){const v=await rd.read();if(v.done)break;n+=v.value.length;if(n>1200000)return null;s+=d.decode(v.value,{stream:true});}return sanitizePowerTape(JSON.parse(s+d.decode()),expected,now);}finally{await rd.cancel().catch(()=>{});}}catch{return null}
}
