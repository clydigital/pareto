import {probeEodhd} from "./eodhd-probe.ts";
import {fetchFred,FRED_SERIES} from "../collectors/official-sources.ts";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {twelveKey} from "./credentials.ts";
import {fetchTwelveQuote,parseTwelveQuote} from "../collectors/twelve-data-quote.ts";
import {fetchTreasuryRates} from "../collectors/treasury-rates.ts";
import {parseNominal} from "../core/macro-conditions.ts";
import {generateGemini} from "../research/gemini-router.ts";
import {generateExtra} from "../research/extra-ai-router.ts";
export const SECRET_NAMES=["EODHD_API_KEY","FRED_API_KEY","TWELVEDATA_API_KEY","FMP_API_KEY","MASSIVE_API_KEY","iSaham_API_KEY","ALPHA_VANTAGE_API_KEY","FINNHUB_API_KEY","EIA_API_KEY","GEMINI_AM_API_KEY","GEMINI_FREE_API_KEY","OPENAI_API_KEY","GROQ_API_KEY","OPENROUTER_API_KEY","YOUTUBE_DATA_API_KEY","SUPADATA_API_KEY","TRANSCRIPT_API_KEY","JINA_API_KEY","NOTION_API_KEY","TWEX_API","GetXAPI_KEY","TweetAPI_KEY","SOCIALDATA_API_KEY"] as const;
export function inventory(env:NodeJS.ProcessEnv){return SECRET_NAMES.map(name=>({name,status:env[name]?.trim()?"PRESENT":"MISSING"}));}
export async function providerCheck(mode:string,env:NodeJS.ProcessEnv,transport:typeof fetch){
 if(!["inventory","market-probe","gemini-probe","ai-probe","eodhd-probe"].includes(mode))throw Error("Invalid check mode");
 const result:{mode:string;inventory:ReturnType<typeof inventory>;checks:{name:string;status:string;attempts?:unknown}[];network:boolean;retained:false}={mode,inventory:inventory(env),checks:[],network:mode!=="inventory",retained:false};
 if(mode==="inventory")return result;
 if(env.PARETO_PILOT_APPROVED!=="yes")throw Error("Explicit provider usage approval required");
 if(mode==="eodhd-probe"){result.checks.push(...await probeEodhd(env,transport));}
 else if(mode==="market-probe"){
 let key="";try{key=twelveKey(env);}catch{result.checks.push({name:"Twelve Data",status:"CONFLICT"});}
 if(key){try{const q=await fetchTwelveQuote("SPY",key,transport);const parsed=parseTwelveQuote("SPY",q.payload,new Date(q.retrievedAt),new Date());result.checks.push({name:"Twelve Data",status:parsed?"VALID_"+parsed.status:"INVALID_RESPONSE"});}catch{result.checks.push({name:"Twelve Data",status:"UNAVAILABLE"});}}
 else if(!result.checks.length)result.checks.push({name:"Twelve Data",status:"NO_CREDENTIAL"});
 if(env.FMP_API_KEY?.trim()){try{const t=await fetchTreasuryRates(env.FMP_API_KEY,transport);result.checks.push({name:"FMP",status:parseNominal(t,new Date())?.rows.length?"VALID_RESPONSE":"INVALID_RESPONSE"});}catch{result.checks.push({name:"FMP",status:"UNAVAILABLE"});}}
 else result.checks.push({name:"FMP",status:"NO_CREDENTIAL"});
 if(env.FRED_API_KEY?.trim()){try{const r=await fetchFred(FRED_SERIES[0],env.FRED_API_KEY,transport,new Date());result.checks.push({name:"FRED",status:r.length?"VALID_RESPONSE":"INVALID_RESPONSE"});}catch{result.checks.push({name:"FRED",status:"UNAVAILABLE"});}}else result.checks.push({name:"FRED",status:"NO_CREDENTIAL"});
 }else if(mode==="ai-probe"){
 for(const route of ["GROQ","OPENROUTER"] as const){
 const g=await generateExtra(route,"Reply with the single word OK. No external information is needed.",{env,transport,maxOutputTokens:256});
 result.checks.push({name:route,status:g.status==="ACCEPTED"&&g.text?.trim().toUpperCase()!=="OK"?"UNEXPECTED_OUTPUT":g.status,attempts:g.attempts});
 }
 }else{
 const g=await generateGemini("Reply with the single word OK. No external information is needed.",{env,transport,maxOutputTokens:128});
 result.checks.push({name:"Gemini",status:g.status==="ACCEPTED"?"ACCEPTED_"+g.route:g.status,attempts:g.attempts});
 }
 return result;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{const r=await providerCheck(process.env.PARETO_PILOT_MODE??"inventory",process.env,fetch);console.log(JSON.stringify(r,null,2));}
 catch{console.error("Provider check rejected or unavailable. No raw provider response logged.");process.exitCode=1;}
}
