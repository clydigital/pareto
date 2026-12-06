import {LJF_RULES} from "./attention.ts";
/** Portable, non-secret adaptation of the Dossier-first and research-first
 * standards. One lead lane; shared evidence; no extra scheduled services. */
export const POLICY_VERSION="pareto-research-1";
export const LANES={
 MACRO:{owner:"MacroPulse",destinations:["Overview","Market Conditions","Calendar"],focus:"US rates and real yields; bonds/credit; tech/AI; oil, physical energy and inflation; USD, gold, breadth. Check Asia and Europe when material. Decompose important releases, compare prior/consensus/actual/revisions and time-matched reaction."},
 GAP:{owner:"Research Investigation",destinations:["Changes","Thesis Monitor","Divergences","Quant Lab"],focus:"Begin with the existing thesis and deciding catalyst. Distinguish new facts, corroboration, escalation, reversal, contradiction and unexplained tape. Test competing mechanisms and identify the smallest next discriminator."},
 MATERIAL:{owner:"Material Events Intelligence",destinations:["Intelligence","Calendar","Thesis Monitor"],focus:"Original release, issuer filing, policy or physical disruption. Establish event time, expectations, transmission, affected regions, cross-asset response and next catalyst."},
 CREATOR:{owner:"Creator Market Intelligence",destinations:["Creator Intelligence","Quant Lab","Power Stack"],focus:"One creator at a time. Use transcript-backed publication chronology, central tension, initial argument, new clue, complication, learning moment, competing explanation and latest documented view. Preserve disagreement, explicit verification state and exact videos. Missing transcript is not consumed."},
 EQUITY:{owner:"AI Bubble Regime / equity research",destinations:["Fundamentals","Power Stack","Intelligence"],focus:"Exact issuer, fiscal period, demand/revenue, margins, cash PP&E vs leases and commitments, CFO/FCF, financing, valuation and technical setup. Distinguish healthy capex digestion from demand deterioration; test the strongest countercase. No trading orders."},
 DOSSIER:{owner:"Market dossier synthesis",destinations:["Overview","Thesis Monitor","Market Compass","Intelligence"],focus:"One cohesive answer: what changed, why it matters, what investors price/reward/punish, what challenges the view and what to watch. US rates→bonds→tech/AI→oil/war; cross-asset confirmation, stock radar, earnings and catalysts."}
} as const;
export type Lane=keyof typeof LANES;
export const CREATORS=["StockedUp","Wall Street Truth Bombs","FXEvolution","TraderNick","MeetKevin","ClearValueTax"] as const;
export const GAP_STATES=["ALREADY_COVERED","EXPLAIN_ONLY","MATERIAL_NEW_DELTA","TARGETED_RESEARCH","UNRESOLVED","NO_ACTION"] as const;
export const THESIS_STATES=["CONFIRMED","WEAKENED","INVALIDATED","UNRESOLVED","EVOLVED"] as const;
export const SOURCE_CLASSES=["PRIMARY","MARKET_DATA","REPORTING","CREATOR","SOCIAL","INTERPRETATION"] as const;
export const RULES=[
 "Original source identity precedes connector brand. Two vendors of the same original do not count as independent corroboration.",
 "Keep event, release, observation and retrieval times distinct; preserve original vintages and completed market sessions.",
 "Compare only matching instrument, metric definition, unit, currency, period, adjustment, benchmark and methodology. Missing is unknown, not zero.",
 "Freeze pre-event expectations; compare actual and matched reactions. Tape disagreement is a research question, not proof of causality.",
 "News is a dated development; Motion is an observed market-relevant change; Story is an evolving question; Regime is market behaviour, not an indicator average.",
 "Separate reported facts, attributed creator claims, measured observations, hypotheses and interpretation. Discovery sources are leads, not independent verification.",
 "One primary region; affected regions may be multiple. Deduplicate original events, not separate geographic copies.",
 "For material central banks, target T-24 with preflight T-36 to T-24, official votes/wording, separately dated survey and market pricing, conditional surprises and frozen post-event comparison.",
 "Soft source failure qualifies affected claim rather than blocking useful research. Never fabricate data, canonical IDs or prior editions.",
 "Human review and source verification precede promotion. Private investment research is not Alchemy public publication; no auto-orders.",
 "Use one lead workflow, minimal relevant sources and reusable receipts. Prioritize research quality rather than number of calls.",
 ...LJF_RULES
] as const;
export function planLane(lane:unknown){if(typeof lane!=="string"||!Object.hasOwn(LANES,lane))throw Error("Unknown research lane");return {lane:lane as Lane,...LANES[lane as Lane],policy:POLICY_VERSION,rules:RULES};}
