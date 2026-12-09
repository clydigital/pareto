import {lstat,readFile,realpath} from "node:fs/promises";
import {isAbsolute,join,relative,resolve} from "node:path";
import {HISTORY_SYMBOLS,type HistorySymbol} from "../collectors/us-etf-history.ts";
import {privateYfinanceReview,optionalPrimaryHistory} from "../collectors/yfinance-personal.ts";
const root=await realpath(process.cwd()),raw=process.env.PARETO_MARKET_VAULT??"";
if(process.env.PARETO_YFINANCE_PERSONAL_APPROVED!=="yes"||!isAbsolute(raw))throw Error("Approved absolute personal vault required");
const vault=await realpath(raw),rel=relative(root,vault);
if(rel===""||!rel.startsWith(".."+(process.platform==="win32"?"\\":"/"))&&rel!==".."&&!isAbsolute(rel))throw Error("Vault must be outside repository");
const dir=join(vault,"yfinance-personal"),st=await lstat(dir);
if(!st.isDirectory()||st.isSymbolicLink()||process.platform!=="win32"&&(st.mode&0o077)!==0)throw Error("Invalid private directory");
const symbols=(process.env.PARETO_YFINANCE_SYMBOLS??"SPY,QQQ,SMH").split(",");
if(!symbols.length||symbols.length>20||new Set(symbols).size!==symbols.length||symbols.some(s=>!(HISTORY_SYMBOLS as readonly string[]).includes(s)))throw Error("Invalid symbol selection");
async function read(path:string,max:number){
 const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size>max)throw Error("Invalid private input");
 return JSON.parse(await readFile(path,"utf8"));
}
let primary:Record<string,unknown>={};try{primary=optionalPrimaryHistory(await read(join(vault,"etf-history.json"),50000000));}catch{}
const now=new Date(),rows=[];
for(const symbol of symbols as HistorySymbol[]){
 try{rows.push(privateYfinanceReview(symbol,await read(join(dir,symbol+".json"),2000000),primary[symbol],now));}
 catch{rows.push({symbol,status:"UNAVAILABLE",source:"yahoo-secondary-yfinance",quantEligible:false,productionEligible:false});}
}
console.log(JSON.stringify({scope:"PRIVATE_PERSONAL_RESEARCH_ONLY",productionWrites:false,checkedAt:now.toISOString(),rows}));
if(rows.some(r=>r.status!=="CURRENT"))process.exitCode=1;
