// Adapted orchestration rules, not verbatim proprietary skill or task prompts.
export const LANES=["MACRO","GAP","MATERIAL_EVENTS","CREATOR","EQUITY_AI","REGIME","EDITORIAL"] as const;
export type Lane=typeof LANES[number];
const config={
 MACRO:{lead:"market-change-and-gap",destination:"overview / market conditions",sources:["official releases","dated market observations","regional primary sources"],maxOriginalFamilies:3,review:"What happened, expectation vs actual, response, why it matters, next test."},
 GAP:{lead:"market-change-and-gap",destination:"changes / thesis monitor",sources:["prior research edition","original event","matched market evidence"],maxOriginalFamilies:3,review:"Identify a material delta, opposing mechanism and smallest next discriminator."},
 MATERIAL_EVENTS:{lead:"market-change-and-gap",destination:"intelligence",sources:["issuer / authority originals","dated price reaction"],maxOriginalFamilies:3,review:"Event identity, affected assets, novelty, uncertainty, next verification."},
 CREATOR:{lead:"creator-story",destination:"creator intelligence / quant lab",sources:["eligible original videos","transcript coverage","independent originals"],maxOriginalFamilies:3,review:"One creator per story. Chronological thesis evolution, caveats, next observable test."},
 EQUITY_AI:{lead:"equity-research-adapter",destination:"fundamentals / power stack",sources:["SEC / issuer IR / exchange filings","matched financial periods","dated price tape"],maxOriginalFamilies:3,review:"Revenue, cash PP&E vs commitments, CFO/FCF, financing, margins, demand, countercase."},
 REGIME:{lead:"motion-story-regime",destination:"thesis monitor / compass",sources:["frozen prior edition","admitted evidence references","dated cross-asset observations"],maxOriginalFamilies:3,review:"What investors reward/punish, supporting and contradictory observations, next falsifier."},
 EDITORIAL:{lead:"external-editorial-owner",destination:"Bluebelly approved editorial workflow",sources:["verified original sources","approved editorial owner"],maxOriginalFamilies:3,review:"Manual handoff only; no Pareto publishing."}
} as const;
export function routeLane(raw:unknown){if(typeof raw!=="string"||!(LANES as readonly string[]).includes(raw))throw Error("Unsupported research lane");const lane=raw as Lane;return {lane,...config[lane],audit:"source-and-measurement",status:"RESEARCH_ONLY",canonicalAdmission:false,automaticPublication:false,model:lane==="EDITORIAL"?"EXTERNAL_OWNER":"GEMINI_AM_THEN_FREE",schedule:"UNCHANGED"};}
export const GAP_STATES=["ALREADY_COVERED","EXPLAIN_ONLY","MATERIAL_NEW_DELTA","TARGETED_RESEARCH","UNRESOLVED","NO_ACTION"] as const;
export const CREATOR_ROSTER=["StockedUp","Wall Street Truth Bombs","FXEvolution","TraderNick","Traders Reality","MeetKevin"] as const;
export const WORKFLOW_MAP=[
 {existing:"MacroPulse Market Watch",lane:"MACRO",target:"Overview / Market Conditions"},
 {existing:"Bluebelly Research Investigation",lane:"GAP",target:"Changes / Thesis Monitor"},
 {existing:"Material Events Intelligence",lane:"MATERIAL_EVENTS",target:"Intelligence"},
 {existing:"Creator Market Intelligence",lane:"CREATOR",target:"Creator Intelligence"},
 {existing:"AI Bubble Regime — 16 Companies",lane:"EQUITY_AI",target:"Fundamentals / Power Stack"}
] as const;
