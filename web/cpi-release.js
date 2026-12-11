// Shared Node/browser validation of compact, dated BLS archive evidence.
const day=d=>new Date(d).toISOString().slice(0,10);
const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&day(Date.parse(d))===d;
const months="January February March April May June July August September October November December".split(" ");
export function cpiEventRef(e){
 if(e?.region!=="US"||!/consumer price index|\bcpi\b/i.test(e.title??""))return null;
 const found=(String(e.period??"")+" "+String(e.title??"")).match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d\d)\b/i);
 return found?found[2]+"-"+String(months.findIndex(m=>m.toLowerCase()===found[1].toLowerCase())+1).padStart(2,"0")+"-01":null;
}
export function cpiReleaseDay(t){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t));}
export function cpiArchiveUrl(d){return "https://www.bls.gov/news.release/archives/cpi_"+d.slice(5,7)+d.slice(8,10)+d.slice(0,4)+".htm";}
export const CPI_RELEASE_FIELDS=Object.freeze([["US_CPI_MOM","Headline CPI MoM (SA)","headlineMoM"],["US_CORE_CPI_MOM","Core CPI MoM (SA)","coreMoM"],["US_CPI_YOY_NSA","Headline CPI YoY (NSA)","headlineYoY"],["US_CORE_CPI_YOY_NSA","Core CPI YoY (NSA)","coreYoY"]]);
export function readCpiRelease(raw,now){
 const p=raw,at=Date.parse(p?.scheduledAt),observed=Date.parse(p?.observedAt);
 if(p?.version!==1||p.basis!=="DATED_BLS_RELEASE_ARCHIVE"||!validDate(p.ref)||!p.ref.endsWith("-01")||!validDate(p.releaseDate)||!Number.isFinite(at)||!Number.isFinite(observed)||at>observed||observed>now||cpiReleaseDay(at)!==p.releaseDate||p.url!==cpiArchiveUrl(p.releaseDate))return null;
 const next=new Date(p.ref+"T00:00:00Z");next.setUTCMonth(next.getUTCMonth()+1);
 if(Date.parse(p.releaseDate)<+next||Date.parse(p.releaseDate)-+next>62*86400000)return null;
 if(!["headlineMoM","coreMoM"].every(k=>typeof p[k]==="number"&&Number.isFinite(p[k])&&Math.abs(p[k])<=100)||!["headlineYoY","coreYoY"].every(k=>p[k]===null||typeof p[k]==="number"&&Number.isFinite(p[k])&&Math.abs(p[k])<=100))return null;
 return {version:1,ref:p.ref,releaseDate:p.releaseDate,scheduledAt:new Date(at).toISOString(),observedAt:new Date(observed).toISOString(),url:p.url,basis:"DATED_BLS_RELEASE_ARCHIVE",headlineMoM:p.headlineMoM,coreMoM:p.coreMoM,headlineYoY:p.headlineYoY,coreYoY:p.coreYoY};
}
export function readCpiReleases(raw,now){
 if(!Array.isArray(raw)||raw.length>12)return [];
 const valid=raw.map(p=>readCpiRelease(p,now)).filter(Boolean),refs=new Set(),duplicate=new Set();
 for(const p of valid){if(refs.has(p.ref))duplicate.add(p.ref);refs.add(p.ref);}
 return valid.filter(p=>!duplicate.has(p.ref)).sort((a,b)=>a.ref.localeCompare(b.ref));
}
