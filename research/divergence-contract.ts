const stamp=(x:string)=>Date.parse(x);
export type Expectation={eventId:string;instrument:string;window:string;expected:"UP"|"DOWN"|"FLAT";frozenAt:string;eventAt:string;sourceId:string};
export type Reaction={eventId:string;instrument:string;window:string;startAt:string;endAt:string;observedAt:string;change:number;unit:string;sourceId:string};
const windows=["5m","30m","4h","session_close","next_session"];
export function compareReaction(e:Expectation|null,r:Reaction|null,now:Date){
 const unknown=(reason:string)=>({state:"UNKNOWN",reason});
 if(!e||!r)return unknown("Expectation or reaction missing");
 if(![e.frozenAt,e.eventAt,r.startAt,r.endAt,r.observedAt].every(v=>typeof v==="string"&&/(Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(stamp(v))))return unknown("Invalid timestamp");
 if(stamp(e.frozenAt)>=stamp(e.eventAt))return unknown("No frozen pre-event expectation");
 if(!e.sourceId||!r.sourceId||e.eventId!==r.eventId||e.instrument!==r.instrument||e.window!==r.window||!windows.includes(e.window)||!["UP","DOWN","FLAT"].includes(e.expected))return unknown("Non-comparable event, asset or window");
 if(stamp(r.startAt)<stamp(e.eventAt)||stamp(r.endAt)<=stamp(r.startAt)||stamp(r.observedAt)<stamp(r.endAt)||stamp(r.observedAt)>+now||!Number.isFinite(r.change)||!["percent","bps","price"].includes(r.unit))return unknown("Invalid reaction measurement");
 if(e.window==="session_close"||e.window==="next_session")return unknown("Exchange calendar and exact session anchors required");
 const minutes={"5m":5,"30m":30,"4h":240}[e.window];if(minutes&&(stamp(r.startAt)!==stamp(e.eventAt)||stamp(r.endAt)-stamp(r.startAt)!==minutes*60000))return unknown("Window not matched");
 const actual=r.change>0?"UP":r.change<0?"DOWN":"FLAT";
 return {state:actual===e.expected?"ALIGNED":actual==="FLAT"||e.expected==="FLAT"?"PARTIAL":"DIVERGENCE",expected:e.expected,actual,reason:"Directional comparison only. Competing mechanisms, source verification and confounders require research."};
}
