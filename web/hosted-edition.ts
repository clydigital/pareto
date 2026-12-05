import {validateEdition} from "../research/edition-contract.ts";
import {readBiases} from "../contracts/market-bias.ts";
// This is a read-only overlay, fetched only after owner authentication. A malformed
// newest edition must not silently fall back to an older edition.
export function hostedEdition(rows:unknown,now:Date){
 if(!Array.isArray(rows)||rows.length!==1)return null;
 const r=rows[0],published=Date.parse(r?.published_at),as=Date.parse(r?.as_of);
 if(!Number.isFinite(published)||!Number.isFinite(as)||as>published||published>+now||typeof r?.edition_hash!=="string"||!/^[a-f0-9]{64}$/.test(r.edition_hash))return null;
 try{
  const edition=validateEdition(r.edition,new Date(published));
  if(edition.editionId!==r.edition_id||Date.parse(edition.asOf)!==as)return null;
  const biases=readBiases(edition,now),current=biases.flatMap(b=>b.horizons).filter(h=>h.status==="CURRENT").length;
  return {biases,researchCoverage:{current,total:18},researchStatus:current===18?"CURRENT":current?"PARTIAL":"UNAVAILABLE",researchEdition:{editionId:edition.editionId,asOf:edition.asOf,publishedAt:new Date(published).toISOString(),hash:r.edition_hash}};
 }catch{return null;}
}
