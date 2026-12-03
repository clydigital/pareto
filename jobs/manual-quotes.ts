import {twelveKey} from "../runtime/credentials.ts";
import {writeFile,rename,mkdir,readFile,stat} from "node:fs/promises";
import {resolve,dirname,basename,relative,isAbsolute} from "node:path";
import {randomUUID} from "node:crypto";
import {QUOTE_SYMBOLS,fetchTwelveQuote,type QuoteSymbol} from "../collectors/twelve-data-quote.ts";
const symbols=(process.env.PARETO_QUOTE_SYMBOLS??"SPY,QQQ,SMH").split(",").map(s=>s.trim());
if(!symbols.length||symbols.length>3||new Set(symbols).size!==symbols.length||symbols.some(s=>!(QUOTE_SYMBOLS as readonly string[]).includes(s)))throw Error("Select 1–3 supported symbols");
if(process.env.PARETO_QUOTE_MODE!=="collect"){console.log(JSON.stringify({mode:"plan",requested:symbols,network:false}));}
else{
 const key=twelveKey(),target=process.env.PARETO_QUOTE_INPUT;
 if(process.env.PARETO_TWELVE_DATA_APPROVED!=="yes"||!key||!target||!isAbsolute(target))throw Error("Provider approval, key and absolute private output path required");
 const path=resolve(target),rel=relative(process.cwd(),path);
 if(!rel.startsWith("..")||rel==="..")throw Error("Quote output must be outside the repository");
 const rows:Record<string,unknown>={};
 try{if((await stat(path)).size>10000000)throw Error("Existing quote file too large");const old=JSON.parse(await readFile(path,"utf8"));if(old&&typeof old==="object"&&!Array.isArray(old))for(const s of QUOTE_SYMBOLS)if(Object.hasOwn(old,s))rows[s]=old[s];}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw Error("Existing quote file unreadable");}
 let success=0;
 for(const s of symbols){try{rows[s]=await fetchTwelveQuote(s as QuoteSymbol,key,fetch);success++;}catch{}}
 if(success){await mkdir(dirname(path),{recursive:true,mode:0o700});const tmp=resolve(dirname(path),"."+basename(path)+"."+randomUUID());await writeFile(tmp,JSON.stringify(rows),{mode:0o600,flag:"wx"});await rename(tmp,path);}
 console.log(JSON.stringify({requested:symbols.length,collected:success,status:success===symbols.length?"COMPLETE":success?"PARTIAL":"UNAVAILABLE"}));
 if(success!==symbols.length)process.exitCode=1;
}
