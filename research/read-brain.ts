import {validatePacket,validateDraft} from "./brain-contract.ts";
export function readBrain(raw:unknown,now:Date){
 try{
 const r=raw as any;if(r?.version!==1)throw Error();
 const p=validatePacket(r.packet,now),draft=validateDraft(r.draft,p);
 if(r.draft?.packetHash!==draft.packetHash||r.draft?.status!=="DRAFT_REVIEW_REQUIRED")throw Error();
 return {...draft,freshness:+now-Date.parse(draft.asOf)>24*3600000?"STALE":"DATED_DRAFT"};
 }catch{return null;}
}
