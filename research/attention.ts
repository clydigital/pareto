// Based on Bluebelly Research Attention Shadow v1 and the Dec 2–3 LJF refinement.
// Pure, bounded research routing; no web imports, model calls, or writes.
export const LJF_VERSION="pareto-ljf-attention/1";
export const LJF_LENSES=[
 "CAPITAL_COMPETITION","ECONOMIC_TRANSMISSION","DEMAND_PROFITABILITY","TIMING_EXHAUSTION"
] as const;
export const LJF_RULES=[
 "Ask what changed, who benefits or loses, where capital moves and why, what prevents transmission, when it becomes observable, and what evidence changes the decision.",
 "Capital competition: relative opportunity cost, capital destinations, incentives and financing advantage.",
 "Economic transmission: constraints, liquidity quantity/cost/access/destination, first- and second-order effects.",
 "Demand and profitability: distinguish destruction, displacement and substitution; funded commitments, realized revenue, cash conversion and profit are not interchangeable.",
 "Timing and exhaustion: distinguish explanatory, predictive and executable evidence; roadmap versus entry trigger; priced-in expectations, positioning and transmission lags.",
 "Conditional recovery: compare sustainable recovery, fragile rebound and renewed rejection using matched breadth, relative leadership, credit, nominal/real yields, dollar, volatility and measured D/W/M structure. Fixed yield thresholds are contextual; SMA reclaim duration is an untested hypothesis unless independently validated.",
 "Prioritize verified material contradictions, actual changed premises and new decision-relevant hypotheses. Preserve countercases and next observable tests. Discovery-only material cannot qualify by itself.",
 "Separate market research from investment underwriting: Power Stack evaluates thesis, valuation, timing and portfolio fit; no automatic scores, weights, orders or sizing."
] as const;
export type AttentionKind="CONTRADICTION"|"MATERIAL_CHANGE"|"EMERGING"|"OPEN";
export type AttentionLead={
 id:string;eventKey:string;hypothesisId:string|null;kind:AttentionKind;title:string;observedAt:string;
 expectation:string;observation:string;implication:string;countercase:string;nextTest:string;
 lenses:(typeof LJF_LENSES[number])[];affectedAssets:string[];
 materiality:"HIGH"|"MEDIUM"|"LOW";evidence:"SUPPORTED"|"ATTRIBUTED"|"DISCOVERY_ONLY";
 sourceIds:string[];originalIds:string[];reviewBy:string;
};
const bounded=(x:unknown,n:number):x is string=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const id=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:|-]{0,159}$/.test(x);
const date=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)?Date.parse(x):NaN;
const strings=(x:unknown,max:number)=>Array.isArray(x)&&x.length>0&&x.length<=max&&x.every(y=>bounded(y,200))&&new Set(x).size===x.length;
export function readAttentionLead(raw:unknown,now:Date):AttentionLead|null{
 const a=raw as AttentionLead,t=date(a?.observedAt),by=date(a?.reviewBy);
 if(!a||!id(a.id)||!id(a.eventKey)||a.hypothesisId!==null&&!id(a.hypothesisId)||!["CONTRADICTION","MATERIAL_CHANGE","EMERGING","OPEN"].includes(a.kind)||
 !bounded(a.title,180)||!bounded(a.expectation,600)||!bounded(a.observation,600)||!bounded(a.implication,600)||!bounded(a.countercase,600)||!bounded(a.nextTest,400)||
 !Array.isArray(a.lenses)||!a.lenses.length||a.lenses.length>4||!a.lenses.every(x=>LJF_LENSES.includes(x))||new Set(a.lenses).size!==a.lenses.length||
 !Array.isArray(a.affectedAssets)||a.affectedAssets.length>16||!a.affectedAssets.every(x=>bounded(x,40))||
 !["HIGH","MEDIUM","LOW"].includes(a.materiality)||!["SUPPORTED","ATTRIBUTED","DISCOVERY_ONLY"].includes(a.evidence)||!strings(a.sourceIds,20)||!strings(a.originalIds,20)||
 !Number.isFinite(t)||!Number.isFinite(by)||t>+now||by<=t||by<=+now||by>+now+7*86400000)return null;
 // Missing baseline/actual must be a research question, not a contradiction.
 if(a.kind==="CONTRADICTION"&&[a.expectation,a.observation].some(x=>/^(unknown|unavailable|not observed|not supplied|missing)\b/i.test(x.trim())))return null;
 if(a.kind==="MATERIAL_CHANGE"&&(!a.hypothesisId||/^(unknown|unavailable|not supplied|missing)\b/i.test(a.expectation.trim())))return null;
 return a;
}
const material={HIGH:3,MEDIUM:2,LOW:1};
const quality={SUPPORTED:2,ATTRIBUTED:1,DISCOVERY_ONLY:0};
const rank=(a:AttentionLead,b:AttentionLead)=>material[b.materiality]-material[a.materiality]||quality[b.evidence]-quality[a.evidence]||date(a.reviewBy)-date(b.reviewBy)||date(b.observedAt)-date(a.observedAt)||a.id.localeCompare(b.id);
export function attentionReservations(maxSlots=8){
 const total=Math.max(1,Math.min(8,Number.isFinite(maxSlots)?Math.floor(maxSlots):8)),contradiction=Math.floor(total*.25),currentDelta=Math.floor(total*.25),emerging=total>=4?Math.max(1,Math.floor(total*.125)):0;
 return {total,contradiction,currentDelta,emerging,open:total-contradiction-currentDelta-emerging};
}
export function selectAttention(input:unknown,now:Date,maxSlots=8){
 if(!Array.isArray(input)||input.length>100||!Number.isFinite(+now))throw Error("Invalid attention input");
 const valid=input.map(x=>readAttentionLead(x,now)).filter((x):x is AttentionLead=>x!==null),rejected=input.length-valid.length;
 const ids=new Map<string,AttentionLead[]>();for(const a of valid)ids.set(a.id,[...(ids.get(a.id)??[]),a]);
 // Conflicting reuse of a lead ID is rejected, not settled by input order.
 const conflicted=[...ids].filter(([,v])=>v.some(x=>JSON.stringify(x)!==JSON.stringify(v[0]))).map(([id])=>id);
 const usable=[...ids].filter(([id])=>!conflicted.includes(id)).map(([,v])=>v[0]).sort(rank);
 const groups=new Map<string,AttentionLead[]>();for(const a of usable)groups.set(a.eventKey,[...(groups.get(a.eventKey)??[]),a]);
 const eligible=[...groups.values()].map(rows=>({rows,lead:rows.find(x=>x.evidence!=="DISCOVERY_ONLY"&&x.materiality!=="LOW")})).filter(x=>x.lead!==undefined);
 const ordered=eligible.sort((a,b)=>rank(a.lead!,b.lead!)),reservations=attentionReservations(maxSlots);
 const selected:{lead:AttentionLead;relatedIds:string[];originalIds:string[];reservation:"CONTRADICTION"|"MATERIAL_CHANGE"|"EMERGING"|"OPEN"}[]=[],used=new Set<string>();
 function take(kind:typeof selected[number]["reservation"],n:number){
  for(const x of ordered){if(n<=0||selected.length>=reservations.total)break;const l=x.lead!;if(used.has(l.eventKey)||(kind!=="OPEN"&&!x.rows.some(r=>r.kind===kind&&r.evidence!=="DISCOVERY_ONLY"&&r.materiality!=="LOW")))continue;
   const representative=kind==="OPEN"?l:x.rows.find(r=>r.kind===kind&&r.evidence!=="DISCOVERY_ONLY"&&r.materiality!=="LOW")!;
   selected.push({lead:representative,relatedIds:x.rows.map(r=>r.id),originalIds:[...new Set(x.rows.filter(r=>r.evidence!=="DISCOVERY_ONLY").flatMap(r=>r.originalIds))].sort(),reservation:kind});used.add(l.eventKey);n--;
  }
 }
 take("CONTRADICTION",reservations.contradiction);take("MATERIAL_CHANGE",reservations.currentDelta);take("EMERGING",reservations.emerging);take("OPEN",reservations.total-selected.length);
 return {version:LJF_VERSION,status:"SHADOW_RESEARCH_ONLY",asOf:now.toISOString(),reservations,selected,eligibleClusters:eligible.length,watchOnlyClusters:groups.size-eligible.length,rejected,conflicted,unselected:eligible.length-selected.length};
}
