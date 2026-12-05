const roster=new Set(["StockedUp","Wall Street Truth Bombs","FXEvolution","TraderNick","MeetKevin","ClearValueTax"]);
const s=(x,n)=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
// Only bounded, attributed review fields; no raw transcript or HTML is admitted.
export function readCreatorDetails(input,reviewed){
 if(!reviewed||!input||typeof input!=="object")return null;
 const claims=Array.isArray(input.claims)?input.claims.slice(0,10).filter(x=>x&&s(x.text,600)).map(x=>({text:x.text,check:s(x.check,400)?x.check:null,verificationNeeded:x.verificationNeeded===true})):[]; 
 const notes=Array.isArray(input.notes)?input.notes.slice(0,10).filter(x=>x&&s(x.kind,60)&&s(x.text,600)).map(x=>({kind:x.kind,text:x.text})):[];
 const topics=Array.isArray(input.topics)?[...new Set(input.topics.filter(x=>s(x,100)))].slice(0,16):[];
 return {logic:s(input.logic,1200)?input.logic:null,claims,notes,topics};
}
export function mergeCreatorFeed(snapshot,row,now=Date.now()){
 if(!row||!Array.isArray(row.records)||row.records.length>150||!Number.isFinite(Date.parse(row.refreshed_at))||Date.parse(row.refreshed_at)>now+60000)return {...snapshot,creatorFeedStatus:"UNAVAILABLE"};
 const records=new Map((snapshot.intelligence?.records??[]).filter(r=>r.kind!=="CREATOR"||roster.has(r.publisher)).map(r=>[r.id,r]));
 for(const r of row.records){
 if(!r||!/^bb-youtube-[A-Za-z0-9_-]{11}$/.test(r.id)||r.kind!=="CREATOR"||!roster.has(r.publisher)||r.url!=="https://www.youtube.com/watch?v="+r.id.slice(11)||!s(r.title,200)||!s(r.summary,1000)||!s(r.whyItMatters,1200)||!s(r.countercase,500)||!s(r.nextCheck,500))continue;
 const pub=Date.parse(r.publishedAt),ret=Date.parse(r.retrievedAt);
 if(!Number.isFinite(pub)||!Number.isFinite(ret)||pub>ret||ret>now+60000)continue;
 const partial=r.transcriptStatus==="PARTIAL"&&r.summaryBasis==="TRANSCRIPT",pending=r.transcriptStatus==="UNAVAILABLE"&&r.summaryBasis==="METADATA_ONLY";
 if(!partial&&!pending||pending&&pub<now-30*86400000)continue;
 records.set(r.id,{id:r.id,title:r.title,publisher:r.publisher,url:r.url,kind:"CREATOR",publishedAt:r.publishedAt,retrievedAt:r.retrievedAt,summary:r.summary,whyItMatters:r.whyItMatters,countercase:r.countercase,nextCheck:r.nextCheck,transcriptStatus:r.transcriptStatus,claims:partial&&Array.isArray(r.claims)?r.claims.filter(c=>c?.kind==="INTERPRETATION"&&s(c.text,500)).slice(0,1).map(c=>({kind:c.kind,text:c.text,evidenceUrl:null,evidenceAt:null})):[],instruments:[],themes:[],creatorDetails:readCreatorDetails(r.creatorDetails,partial),upstreamState:s(r.upstreamState,30)?r.upstreamState:"unknown"});
 }
 return {...snapshot,intelligence:{...snapshot.intelligence,records:[...records.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))},creatorFeedStatus:now-Date.parse(row.refreshed_at)>4*3600000?"STALE":"CONNECTED",creatorFeedAt:row.refreshed_at};
}
