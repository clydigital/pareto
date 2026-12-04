import {CREATOR_ROSTER} from "./brain-policy.ts";
const iso=(x:unknown)=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const safeId=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_-]{11}$/.test(x);
export type Video={videoId:string;creator:string;title:string;publishedAt:string;discoveredAt:string;transcriptStatus:"FULL"|"PARTIAL"|"UNAVAILABLE";transcriptHash:string|null;retrievedAt:string|null;provider:string|null;language:string|null;consumedHash:string|null};
export function creatorQueue(raw:unknown,now:Date){
 if(!Array.isArray(raw)||raw.length>2000)throw Error("Invalid creator manifest");
 const seen=new Set<string>(),videos:Video[]=[];
 for(const x of raw){if(!x||typeof x!=="object"||!safeId(x.videoId)||seen.has(x.videoId)||!CREATOR_ROSTER.includes(x.creator)||typeof x.title!=="string"||!x.title.trim()||x.title.length>250||!iso(x.publishedAt)||!iso(x.discoveredAt)||Date.parse(x.publishedAt)>Date.parse(x.discoveredAt)||Date.parse(x.discoveredAt)>+now||!["FULL","PARTIAL","UNAVAILABLE"].includes(x.transcriptStatus))throw Error("Invalid video");
 if(x.transcriptStatus==="UNAVAILABLE"){if(x.transcriptHash!==null||x.retrievedAt!==null||x.consumedHash!==null)throw Error("Unavailable video cannot be consumed");}
 else if(!/^[a-f0-9]{64}$/.test(x.transcriptHash??"")||!iso(x.retrievedAt)||Date.parse(x.retrievedAt)<Date.parse(x.discoveredAt)||Date.parse(x.retrievedAt)>+now||typeof x.provider!=="string"||!x.provider.trim()||x.provider.length>100||typeof x.language!=="string"||!x.language.trim()||x.language.length>40||x.consumedHash!==null&&!/^[a-f0-9]{64}$/.test(x.consumedHash))throw Error("Invalid transcript receipt");
 if(x.transcriptStatus!=="FULL"&&x.consumedHash!==null)throw Error("Partial transcript not fully consumed");
 seen.add(x.videoId);videos.push({videoId:x.videoId,creator:x.creator,title:x.title,publishedAt:x.publishedAt,discoveredAt:x.discoveredAt,transcriptStatus:x.transcriptStatus,transcriptHash:x.transcriptHash,retrievedAt:x.retrievedAt,provider:x.provider??null,language:x.language??null,consumedHash:x.consumedHash});
 }
 const ordered=videos.sort((a,b)=>a.publishedAt.localeCompare(b.publishedAt));
 const roster=CREATOR_ROSTER.map(creator=>{const v=ordered.filter(x=>x.creator===creator),ready=v.filter(x=>x.transcriptStatus==="FULL"&&x.transcriptHash!==x.consumedHash),pending=v.filter(x=>x.transcriptStatus!=="FULL"),consumed=v.filter(x=>x.transcriptStatus==="FULL"&&x.transcriptHash===x.consumedHash);return {creator,ready:ready.map(x=>x.videoId),retry:pending.map(x=>x.videoId),consumed:consumed.map(x=>x.videoId),latestConsumedPublication:consumed.at(-1)?.publishedAt??null};});
 return {videos:ordered,roster,notice:"Per-video hash is authoritative. Watermark is descriptive only; older late transcripts remain eligible."};
}
export function validateCreatorStory(raw:unknown,manifest:ReturnType<typeof creatorQueue>){
 const r=raw as any;if(!r||!CREATOR_ROSTER.includes(r.creator)||typeof r.headline!=="string"||!r.headline.trim()||r.headline.length>200||typeof r.latestView!=="string"||!r.latestView.trim()||r.latestView.length>1000||!Array.isArray(r.acts)||r.acts.length<1||r.acts.length>8||!Array.isArray(r.watchpoints)||!r.watchpoints.length||r.watchpoints.length>12||r.watchpoints.some((w:unknown)=>typeof w!=="string"||!w.trim()||w.length>400))throw Error("Invalid creator story");
 const eligible=manifest.videos.filter(v=>v.creator===r.creator&&v.transcriptStatus==="FULL"&&v.transcriptHash!==v.consumedHash),byId=new Map(eligible.map(v=>[v.videoId,v])),covered=new Set<string>();
 let prior=-Infinity;
 for(const a of r.acts){if(!a||typeof a.title!=="string"||!a.title.trim()||a.title.length>180||typeof a.text!=="string"||!a.text.trim()||a.text.length>2500||!Array.isArray(a.videoIds)||!a.videoIds.length||a.videoIds.some((i:unknown)=>!byId.has(String(i)))||!["NEW","REINFORCES","EXTENDS","REVISES","CONTRADICTS","UNRESOLVED","UNRELATED"].includes(a.change))throw Error("Unattributed story act");
 const dates=a.videoIds.map((i:string)=>Date.parse(byId.get(i)!.publishedAt));if(Math.min(...dates)<prior)throw Error("Out-of-order acts");prior=Math.min(...dates);a.videoIds.forEach((i:string)=>covered.add(i));}
 if(!eligible.length||eligible.some(v=>!covered.has(v.videoId)))throw Error("Eligible transcript omitted");
 return {creator:r.creator,headline:r.headline,acts:r.acts.map((a:any)=>({title:a.title,text:a.text,videoIds:a.videoIds,change:a.change})),latestView:r.latestView,watchpoints:r.watchpoints,covered:[...covered],pending:manifest.roster.find(x=>x.creator===r.creator)!.retry,status:"DRAFT_REVIEW_REQUIRED",consumptionAdvanced:false,verification:"ATTRIBUTED_NOT_INDEPENDENTLY_VERIFIED"};
}
