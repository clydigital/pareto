import {X_ROSTER,fetchXPage} from "../collectors/x-wire.ts";
import {retainXPhotos} from "../collectors/x-wire-visuals.ts";
import type {XVisualCandidate} from "../collectors/x-wire-visuals.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const roster=new Map(X_ROSTER.map(h=>[h.toLowerCase(),h]));
type Post={id:string;handle:string;url:string;publishedAt:string;text:string;provider:"FxEmbed";attribution:"THIRD_PARTY_ONLY";retrievedAt:string;visualCandidates?:XVisualCandidate[]};
type Attempt={handle:string;provider:"FxEmbed";status:string;count:number;asOf:string};
function retained(cache:unknown,now:Date){
 const raw=obj(obj(cache).xHosted),posts:Post[]=[],attempts:Attempt[]=[];
 if(Array.isArray(raw.posts)&&raw.posts.length<=150)for(const p of raw.posts){
  if(p&&typeof p.handle==="string"&&roster.has(p.handle.toLowerCase())&&/^\d{6,25}$/.test(p.id)&&p.url==="https://x.com/"+p.handle+"/status/"+p.id&&typeof p.text==="string"&&p.text.trim()&&p.text.length<=300&&p.provider==="FxEmbed"&&p.attribution==="THIRD_PARTY_ONLY"&&Number.isFinite(Date.parse(p.publishedAt))&&Date.parse(p.publishedAt)<=Date.parse(p.retrievedAt)&&Date.parse(p.retrievedAt)<=+now){const {visualCandidates:rawVisuals,...other}=p;const visualCandidates=retainXPhotos(rawVisuals,p.id,now);posts.push({...other,...(visualCandidates.length?{visualCandidates}:{})});}
 }
 if(Array.isArray(raw.attempts)&&raw.attempts.length<=X_ROSTER.length)for(const a of raw.attempts)if(a&&typeof a.handle==="string"&&roster.has(a.handle.toLowerCase())&&a.provider==="FxEmbed"&&["PARTIAL","PREVIEW","EMPTY","UNAVAILABLE","DEFERRED"].includes(a.status)&&Number.isInteger(a.count)&&a.count>=0&&a.count<=40&&Number.isFinite(Date.parse(a.asOf))&&Date.parse(a.asOf)<=+now)attempts.push(a);
 return {posts,attempts};
}
export function readHostedX(cache:unknown,now:Date){
 const p=retained(cache,now),asOf=p.posts.map(p=>p.retrievedAt).sort().at(-1)??null;
 return {status:!asOf?"UNAVAILABLE":p.posts.some(p=>+now-Date.parse(p.publishedAt)<=12*3600000)?"DISCOVERY_PREVIEW":"STALE_PREVIEW",asOf,latestPublishedAt:p.posts.map(p=>p.publishedAt).sort().at(-1)??null,verifiedCount:0,posts:p.posts,attempts:p.attempts};
}
export async function collectHostedX(cache:unknown,env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date()){
 if(env.PARETO_OFFICIAL_APPROVED!=="yes"||env.PARETO_X_AUTO==="no")return {cache,status:"NOT_APPROVED",requests:0};
 const c=obj(cache),now=clock(),p=retained(c,now),posts=new Map(p.posts.map(x=>[x.id,x])),attempts=new Map(p.attempts.map(x=>[x.handle.toLowerCase(),x]));
 // Owner priority: Kobeissi first, ZeroHedge second. FirstSquawk is ordinary rotation.
 const priority=["KobeissiLetter","zerohedge"];
 const blockedUntil=Date.parse(obj(c.xHosted).blockedUntil??"");
 if(Number.isFinite(blockedUntil)&&blockedUntil>+now)return {cache,status:"PROVIDER_BACKOFF",requests:0};
 const due=(h:string)=>{const t=Date.parse(attempts.get(h.toLowerCase())?.asOf??"");return !Number.isFinite(t)||+now-t>=(priority.includes(h)?90*60000:4*3600000);};
 const rank=(h:string)=>Date.parse(attempts.get(h.toLowerCase())?.asOf??"")||0;
 const primary=priority.filter(due);
 const plan=[...primary,...X_ROSTER.filter(h=>!priority.includes(h)&&due(h)).sort((a,b)=>rank(a)-rank(b)).slice(0,7-primary.length)];
 const initialPlan=[...plan],attempted=new Set<string>(),retry:string[]=[];
 let requests=0,acquired=0,successful=0,failed=0,truncated=0,blocked=false,nextBlock:string|null=null;
 for(let i=0;i<plan.length&&requests<7;i++){
  if(blocked)break;
  const handle=plan[i];requests++;attempted.add(handle);
  try{
   // Cover a bounded gap after outages without increasing request count.
   const prior=attempts.get(handle.toLowerCase());
   const hours=prior&&["PREVIEW","EMPTY"].includes(prior.status)?Math.min(72,Math.max(24,(+now-Date.parse(prior.asOf))/3600000+2)):72;
   const r=await fetchXPage("FxEmbed",handle,env,transport,now,hours);
   successful++;if(r.possiblyTruncated)truncated++;
   let count=0;
   for(const post of r.posts){const old=posts.get(post.id);if(old){if(old.handle.toLowerCase()===post.handle.toLowerCase()&&old.publishedAt===post.publishedAt&&!old.visualCandidates?.length&&post.visualCandidates?.length)posts.set(post.id,{...old,visualCandidates:post.visualCandidates});continue;}posts.set(post.id,{...post,provider:"FxEmbed",text:post.text.slice(0,300),retrievedAt:clock().toISOString()});count++;}
   acquired+=count;attempts.set(handle.toLowerCase(),{handle,provider:"FxEmbed",status:r.possiblyTruncated?"PARTIAL":r.posts.length?"PREVIEW":"EMPTY",count:r.posts.length,asOf:now.toISOString()});
  }catch(e){failed++;attempts.set(handle.toLowerCase(),{handle,provider:"FxEmbed",status:"UNAVAILABLE",count:0,asOf:now.toISOString()});if(e instanceof Error&&/HTTP (401|403|429)/.test(e.message)){blocked=true;nextBlock=new Date(+now+(/HTTP 429/.test(e.message)?2:6)*3600000).toISOString();}else if(i<primary.length)retry.push(handle);}
  // Give both priority accounts their initial attempt before one retry each.
  // Retries consume the same seven-request budget, displacing rotation slots only.
  if(i===primary.length-1&&!blocked&&retry.length)plan.splice(primary.length,0,...retry);
 }
 // Keep up to ten usable records per source, never evict another account or
 // evict on a failed/empty request. Full legacy source archive stays separate.
 const all=[...posts.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)),byHandle=new Map<string,number>();
 // Keep one recent post per represented account before filling the 150-post cache.
 const eligible=all.filter(x=>{const h=x.handle.toLowerCase(),n=byHandle.get(h)??0;if(n>=10)return false;byHandle.set(h,n+1);return true;});
 const first=new Set<string>();
 const kept=eligible.filter(x=>{const h=x.handle.toLowerCase();if(first.has(h))return false;first.add(h);return true;});
 const selected=new Set(kept.map(x=>x.id));
 for(const post of eligible)if(kept.length<150&&!selected.has(post.id))kept.push(post);
 kept.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 // Keep the existing SQL X-lane payload limit (250 KB including JSONB overhead). Preserve posts if enrichment would exceed it.
 const next={...c,xHosted:{posts:kept,attempts:[...attempts.values()],blockedUntil:nextBlock}};
 if(Buffer.byteLength(JSON.stringify(next.xHosted))>220000){for(const p of [...kept].reverse()){if(!p.visualCandidates)continue;delete p.visualCandidates;if(Buffer.byteLength(JSON.stringify(next.xHosted))<=220000)break;}}
 if(Buffer.byteLength(JSON.stringify(next))>7000000)return {cache,status:"SIZE_LIMIT_RETAINED",requests};
 const deferred=initialPlan.filter(h=>!attempted.has(h)).length;
 const status=!requests?"NOT_DUE":!successful?"UNAVAILABLE":failed||deferred||truncated?"PARTIAL":acquired?"ACQUIRED":"NO_NEW_USABLE_POSTS";
 return {cache:next,status,requests,successful,failed,deferred,truncated,acquired};
}
