import {createHash} from "node:crypto";
export type XVisualCandidate={candidateId:string;url:string;alt:string;width:number;height:number;observedAt:string;scope:"POST_ATTACHMENT";status:"UNVERIFIED_LINK"};
const safe=(raw:unknown)=>{
 if(typeof raw!=="string"||raw.length>250)return null;
 try{
  const u=new URL(raw);
  if(u.origin!=="https://pbs.twimg.com"||u.username||u.password||u.hash||!/^\/media\/[A-Za-z0-9_-]{1,120}(?:\.(?:jpg|jpeg|png|webp))?$/.test(u.pathname))return null;
  for(const [k,v] of u.searchParams){if(k==="format"? !/^(?:jpg|jpeg|png|webp)$/.test(v):k==="name"?!/^(?:orig|large|medium|small|thumb|\d{1,4}x\d{1,4})$/.test(v):true)return null;}
  return u.toString()===raw?raw:null;
 }catch{return null;}
};
const clean=(s:unknown)=>typeof s==="string"?s.replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,120):"";
const validDimension=(n:unknown,min:number)=>typeof n==="number"&&Number.isInteger(n)&&n>=min&&n<=10000;
const id=(postId:string,url:string)=>"XVIS-"+createHash("sha256").update(postId+"\n"+url).digest("hex").slice(0,24);
export function xPhotoCandidates(raw:unknown,postId:string,now:Date):XVisualCandidate[]{
 if(!Array.isArray(raw)||!Number.isFinite(+now))return [];
 const result:XVisualCandidate[]=[],seen=new Set<string>();
 for(const p of raw.slice(0,4)){
  if(!p||p.type!=="photo"||!validDimension(p.width,240)||!validDimension(p.height,160))continue;
  const url=safe(p.url);
  if(!url||seen.has(url)||result.length>=2)continue;
  seen.add(url);result.push({candidateId:id(postId,url),url,alt:clean(p.altText),width:p.width,height:p.height,observedAt:now.toISOString(),scope:"POST_ATTACHMENT",status:"UNVERIFIED_LINK"});
 }
 return result;
}
export function retainXPhotos(raw:unknown,postId:string,now:Date):XVisualCandidate[]{
 if(!Array.isArray(raw))return [];
 const result:XVisualCandidate[]=[],seen=new Set<string>();
 for(const p of raw.slice(0,2)){
  const url=safe(p?.url),t=Date.parse(p?.observedAt);
  if(!url||seen.has(url)||p.candidateId!==id(postId,url)||p.scope!=="POST_ATTACHMENT"||p.status!=="UNVERIFIED_LINK"||!Number.isFinite(t)||t>+now||!validDimension(p.width,240)||!validDimension(p.height,160))continue;
  seen.add(url);result.push({candidateId:p.candidateId,url,alt:clean(p.alt),width:p.width,height:p.height,observedAt:new Date(t).toISOString(),scope:"POST_ATTACHMENT",status:"UNVERIFIED_LINK"});
 }
 return result;
}
