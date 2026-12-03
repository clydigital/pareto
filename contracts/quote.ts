/** Version 1: observations are not automatically live or comparable. */
export type QuoteKind="live"|"delayed"|"official_close"|"indicative";
export type PriceBasis="unadjusted"|"split_adjusted"|"total_return";
export type Observation={
 id:string; instrumentId:string; value:number; unit:string; currency:string;
 basis:PriceBasis; observedAt:string; retrievedAt:string; session:string;
 source:string; sourceUrl:string; kind:QuoteKind;
};
export type Change={status:"available";value:number;unit:"percent"|"bps";currentId:string;baselineId:string}|{status:"unavailable";reason:string};
const unavailable=(reason:string):Change=>({status:"unavailable",reason});
const stamp=(s:string)=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(s)?Date.parse(s):NaN;
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
export function validObservation(o:Observation,asOf:string):boolean{
 const t=stamp(o.observedAt),r=stamp(o.retrievedAt),a=stamp(asOf);
 return [t,r,a,o.value].every(Number.isFinite)&&t<=r&&r<=a&&day(o.session)&&
 [o.id,o.instrumentId,o.currency,o.unit,o.source,o.sourceUrl].every(s=>typeof s==="string"&&s.trim().length>0)&&
 /^https:\/\//.test(o.sourceUrl)&&["live","delayed","official_close","indicative"].includes(o.kind)&&
 ["unadjusted","split_adjusted","total_return"].includes(o.basis);
}
/** The caller supplies a verified expected session from the relevant venue calendar.
 * This function does not infer market hours or claim the result is current. */
export function compareToClose(current:Observation|null,baseline:Observation|null,expectedBaselineSession:string,asOf:string,mode:"price"|"yield"):Change{
 if(!current||!baseline)return unavailable("Missing observation");
 if(!validObservation(current,asOf)||!validObservation(baseline,asOf))return unavailable("Invalid observation or time");
 if(current.instrumentId!==baseline.instrumentId||current.unit!==baseline.unit||current.currency!==baseline.currency||current.basis!==baseline.basis||current.source!==baseline.source)return unavailable("Non-comparable observations");
 if(baseline.kind!=="official_close"||baseline.session!==expectedBaselineSession||current.session<=baseline.session||stamp(current.observedAt)<=stamp(baseline.observedAt))return unavailable("Missing matched previous close");
 if(mode==="yield"&&current.unit!=="percent")return unavailable("Yield must be expressed in percent");
 if(mode==="price"&&(baseline.value<=0||current.value<=0))return unavailable("Non-positive price");
 const value=mode==="yield"?(current.value-baseline.value)*100:(current.value/baseline.value-1)*100;
 return Number.isFinite(value)?{status:"available",value,unit:mode==="yield"?"bps":"percent",currentId:current.id,baselineId:baseline.id}:unavailable("Non-finite change");
}
