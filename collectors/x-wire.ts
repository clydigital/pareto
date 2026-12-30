import {xPhotoCandidates,retainXPhotos} from "./x-wire-visuals.ts";
import type {XVisualCandidate} from "./x-wire-visuals.ts";
// Roster and window policy ported from Bluebelly x-sweep-core.ts; no runtime dependency.
export const X_ROSTER=["HFI_Research","OilandEnergy","HormuzReport","TheStudyofWar","Currentreport1","arena","KobeissiLetter","FirstSquawk","zerohedge","TGLetter","macropaperr","OddStats","DrJStrategy","SaraEisen","LizAnnSonders","unusual_whales"] as const;
export const X_PROVIDERS=["FxEmbed","GetXAPI","SocialData","TweetAPI"] as const;
type Provider=typeof X_PROVIDERS[number];
type Post={id:string;handle:string;url:string;publishedAt:string;text:string;provider:Provider;attribution:"THIRD_PARTY_ONLY";visualCandidates?:XVisualCandidate[]};
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const known=(h:string)=>X_ROSTER.some(x=>x.toLowerCase()===h.toLowerCase());
const str=(x:unknown)=>typeof x==="string"?x:"";
const keys={GetXAPI:"GetXAPI_KEY",SocialData:"SOCIALDATA_API_KEY",TweetAPI:"TweetAPI_KEY"} as const;
export function normalizePage(provider:Provider,payload:unknown,handle:string,now:Date,hours=2.5){
 if(!known(handle)||!Number.isFinite(+now)||hours<1||hours>72)throw Error("Invalid X window");
 const p=obj(payload),rows=provider==="FxEmbed"?(p.code===200?p.results:null):provider==="TweetAPI"?p.data:p.tweets;
 if(!Array.isArray(rows)||rows.length>100)throw Error("Invalid provider envelope");
 const posts:Post[]=[],ids=new Set<string>();let rejected=0,oldest=Infinity;
 for(const raw of rows){const r=obj(raw),a=obj(provider==="SocialData"?r.user:r.author);
 const id=str(provider==="SocialData"?r.id_str:r.id),screen=str(provider==="GetXAPI"?a.userName:provider==="TweetAPI"?a.username:a.screen_name);
 const time=Date.parse(str(provider==="SocialData"?r.tweet_created_at:provider==="FxEmbed"?r.created_at:r.createdAt));
 const text=str(provider==="SocialData"?r.full_text:r.text).trim();
 if(!/^\d{6,25}$/.test(id)||screen.toLowerCase()!==handle.toLowerCase()||!Number.isFinite(time)||time>+now||!text||text.length>30000||a.protected===true||a.isProtected===true||provider==="FxEmbed"&&r.type!=="status"){rejected++;continue;}
 oldest=Math.min(oldest,time);
 if(time<+now-hours*3600000||r.reposted_by||r.retweeted_status||r.retweetedTweet||r.retweeted_tweet||r.isPromoted===true||/^RT\s+@/i.test(text)||ids.has(id))continue;
 const visualCandidates=provider==="FxEmbed"&&r.possibly_sensitive!==true?xPhotoCandidates(obj(r.media).photos,id,now):[];
 ids.add(id);posts.push({id,handle:screen,url:"https://x.com/"+screen+"/status/"+id,publishedAt:new Date(time).toISOString(),text:text.slice(0,2000),provider,attribution:"THIRD_PARTY_ONLY",...(visualCandidates.length?{visualCandidates}:{})});
 }
 const more=Boolean(p.next_cursor||p.nextCursor||p.has_more||p.hasMore||obj(p.cursor).bottom||obj(p.pagination).nextCursor);
 // A first page is always just a preview; never certify complete coverage.
 return {posts:posts.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,40),rejected,possiblyTruncated:rejected>0||rows.length>=20||more&&oldest>=+now-hours*3600000};
}
export async function fetchXPage(provider:Provider,handle:string,env:NodeJS.ProcessEnv,transport:typeof fetch,now:Date,hours=2.5){
 if(!known(handle))throw Error("Unregistered X account");
 const headers:Record<string,string>={accept:"application/json"};
 const since=Math.floor((+now-hours*3600000)/1000);
 let url:URL;
 if(provider==="FxEmbed"){url=new URL("https://api.fxtwitter.com/2/profile/"+handle+"/statuses");url.searchParams.set("count","50");url.searchParams.set("since",String(since));}
 else{
 const key=env[keys[provider]]?.trim();if(!key||env.PARETO_X_PAID_APPROVED!=="yes")throw Error("Authenticated X provider not authorized");
 if(provider==="GetXAPI"){url=new URL("https://api.getxapi.com/twitter/user/tweets");url.searchParams.set("userName",handle);headers.Authorization="Bearer "+key;}
 else{url=new URL(provider==="SocialData"?"https://api.socialdata.tools/twitter/search":"https://api.tweetapi.com/tw-v2/search");url.searchParams.set("query","from:"+handle+" since_time:"+since);url.searchParams.set("type","Latest");if(provider==="TweetAPI")headers["X-API-Key"]=key;else headers.Authorization="Bearer "+key;}
 }
 const r=await transport(url,{headers,redirect:"error",signal:AbortSignal.timeout(8000)});
 if(r.status===204&&provider==="FxEmbed")return {posts:[] as Post[],rejected:0,possiblyTruncated:true};
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("X provider HTTP "+r.status);}
 const reader=r.body?.getReader();if(!reader)throw Error("No response");let bytes=0,body="";const decoder=new TextDecoder();
 try{while(true){const c=await reader.read();if(c.done)break;bytes+=c.value.byteLength;if(bytes>2000000)throw Error("X response too large");body+=decoder.decode(c.value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 return normalizePage(provider,JSON.parse(body),handle,now,hours);
}
export async function xPreview(handles:readonly string[],env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date()){
 if(!handles.length||handles.length>X_ROSTER.length||handles.some(h=>!known(h))||new Set(handles.map(h=>h.toLowerCase())).size!==handles.length)throw Error("Invalid roster");
 const now=clock(),backup=env.PARETO_X_BACKUP;
 if(backup&&!["GetXAPI","SocialData","TweetAPI"].includes(backup))throw Error("Unsupported X backup");
 const posts=new Map<string,Post>(),attempts:{handle:string;provider:string;status:string;count:number}[]=[];
 let freeBlocked=false,backupUsed=false;
 for(const handle of handles){
 let success=false;
 for(const provider of ["FxEmbed",...(backup&&env.PARETO_X_PAID_APPROVED==="yes"?[backup]:[])] as Provider[]){
 if(provider==="FxEmbed"&&freeBlocked||provider!=="FxEmbed"&&backupUsed)continue;
 if(provider!=="FxEmbed"){if(!env[keys[provider]]?.trim())continue;backupUsed=true;}
 try{const r=await fetchXPage(provider,handle,env,transport,now);for(const p of r.posts)if(!posts.has(p.id))posts.set(p.id,p);attempts.push({handle,provider,status:r.possiblyTruncated?"PARTIAL":"PREVIEW",count:r.posts.length});success=true;break;}
 catch(e){if(provider==="FxEmbed"&&e instanceof Error&&/HTTP (401|403|429)/.test(e.message))freeBlocked=true;attempts.push({handle,provider,status:"UNAVAILABLE",count:0});}
 }
 if(!success&&!attempts.some(a=>a.handle===handle))attempts.push({handle,provider:"none",status:"DEFERRED",count:0});
 }
 return {version:1,asOf:now.toISOString(),windowHours:2.5,posts:[...posts.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,250),attempts,complete:false,notice:"Third-party preview only; original source and claims not independently verified."};
}
export function readXPreview(raw:unknown,now:Date){
 const r=obj(raw),asOf=str(r.asOf),t=Date.parse(asOf);
 if(r.version!==1||!Number.isFinite(t)||t>+now||+now-t>24*3600000||!Array.isArray(r.posts)||r.posts.length>250)return {status:"UNAVAILABLE",asOf:null,posts:[],attempts:[]};
 const posts=r.posts.flatMap(raw=>{const p=obj(raw),handle=str(p.handle),id=str(p.id),published=Date.parse(str(p.publishedAt));
 if(!known(handle)||!/^\d{6,25}$/.test(id)||p.url!=="https://x.com/"+handle+"/status/"+id||!Number.isFinite(published)||published>t||published<t-2.5*3600000||!X_PROVIDERS.includes(p.provider as Provider)||p.attribution!=="THIRD_PARTY_ONLY"||!str(p.text).trim()||str(p.text).length>2000)return [];
 const visualCandidates=p.provider==="FxEmbed"?retainXPhotos(p.visualCandidates,id,now):[];
 return [{id,handle,url:p.url,publishedAt:p.publishedAt,text:p.text,provider:p.provider,...(visualCandidates.length?{visualCandidates}:{})}];});
 const attempts=Array.isArray(r.attempts)?r.attempts.slice(0,X_ROSTER.length*2).flatMap(raw=>{const a=obj(raw);return known(str(a.handle))&&["FxEmbed","GetXAPI","SocialData","TweetAPI","none"].includes(str(a.provider))&&["PARTIAL","PREVIEW","UNAVAILABLE","DEFERRED"].includes(str(a.status))&&typeof a.count==="number"&&Number.isInteger(a.count)&&a.count>=0&&a.count<=40?[{handle:a.handle,provider:a.provider,status:a.status,count:a.count}]:[];}):[];
 return {status:+now-t>3*3600000?"STALE_PREVIEW":"PREVIEW",asOf,posts:[...new Map(posts.map(p=>[p.id,p])).values()],attempts};
}
