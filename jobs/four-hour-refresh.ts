import {twelveKey} from "../runtime/credentials.ts";
import {readFile,writeFile,rename,unlink,open,lstat} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {FOUR_H_UNIVERSE,fetchFourHour,readFourHour} from "../collectors/four-hour.ts";
import {vaultPath} from "../research/private-vault.ts";
const symbols=(process.env.PARETO_FOUR_H_SYMBOLS??"XAU/USD,USD/JPY,EUR/USD").split(",").map(s=>s.trim());
if(!symbols.length||symbols.length>3||new Set(symbols).size!==symbols.length||symbols.some(s=>!(FOUR_H_UNIVERSE as readonly string[]).includes(s)))throw Error("Select 1–3 supported symbols");
if(process.env.PARETO_FOUR_H_MODE!=="collect")console.log(JSON.stringify({mode:"plan",symbols,network:false,writes:false}));
else{
 const key=twelveKey();
 if(process.env.PARETO_FOUR_H_APPROVED!=="yes"||!key)throw Error("Authorized provider access required");
 const dir=await vaultPath(process.env.PARETO_MARKET_VAULT??""),path=join(dir,"four-hour.json"),lock=join(dir,".four-hour-lock"),tmp=join(dir,".four-hour-"+randomUUID()),handle=await open(lock,"wx",0o600);
 try{
 let rows:Record<string,unknown>={};try{const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>50000000)throw Error("Invalid input");rows=JSON.parse(await readFile(path,"utf8"));if(!rows||typeof rows!=="object"||Array.isArray(rows))throw Error("Invalid input");}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw Error("Private 4H input unavailable");}
 const results=[];let updated=0;
 for(const s of symbols){try{const next=await fetchFourHour(s,key,fetch),now=new Date(),q=readFourHour(s,next,now),old=readFourHour(s,rows[s],now);if(old.asOf&&q.asOf&&old.asOf>q.asOf){results.push({symbol:s,status:"RETAINED_NEWER"});continue;}rows[s]=next;updated++;results.push({symbol:s,status:q.status,bars:q.sampleCount});}catch{results.push({symbol:s,status:"UNAVAILABLE"});}}
 if(updated){await writeFile(tmp,JSON.stringify(rows),{mode:0o600,flag:"wx"});await rename(tmp,path);}
 console.log(JSON.stringify({requested:symbols.length,updated,results}));if(updated!==symbols.length)process.exitCode=1;
 }finally{await unlink(tmp).catch(()=>{});await handle.close();await unlink(lock);}
}
