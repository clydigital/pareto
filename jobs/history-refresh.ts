import {twelveKey} from "../runtime/credentials.ts";
import {readFile,writeFile,rename,unlink,open,lstat} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {PILOT_ETFS,type PilotEtf} from "../collectors/us-etf-history.ts";
import {fetchTwelveHistory,parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {vaultPath} from "../research/private-vault.ts";
const requested=(process.env.PARETO_HISTORY_SYMBOLS??"SPY,QQQ,SMH").split(",").map(s=>s.trim());
const outputsize=Number(process.env.PARETO_HISTORY_BARS??1500);
if(!requested.length||requested.length>3||new Set(requested).size!==requested.length||requested.some(s=>!(PILOT_ETFS as readonly string[]).includes(s))||!Number.isInteger(outputsize)||outputsize<30||outputsize>5000)throw Error("Invalid history plan");
if(process.env.PARETO_HISTORY_MODE!=="collect"){console.log(JSON.stringify({mode:"plan",requested,outputsize,network:false,writes:false}));}
else{
 const key=twelveKey();
 if(process.env.PARETO_HISTORY_APPROVED!=="yes"||!key)throw Error("Authorized provider access required");
 const dir=await vaultPath(process.env.PARETO_MARKET_VAULT??""),path=join(dir,"etf-history.json"),lock=join(dir,".history-lock"),tmp=join(dir,".history-"+randomUUID());
 const handle=await open(lock,"wx",0o600);
 try{
 let rows:Record<string,unknown>={};
 try{const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>50000000)throw Error("Invalid input");rows=JSON.parse(await readFile(path,"utf8"));if(!rows||typeof rows!=="object"||Array.isArray(rows))throw Error("Invalid input");}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw Error("Private history unavailable");}
 const results=[];let updated=0;
 for(const s of requested as PilotEtf[]){
 try{
 const next=await fetchTwelveHistory(s,key,fetch,outputsize),now=new Date(),history=parseTwelveHistory(s,next,now);
 if(history.status!=="CURRENT"){results.push({symbol:s,status:history.status,bars:history.bars.length});continue;}
 let old=null;try{old=parseTwelveHistory(s,rows[s],now);}catch{}
 if(old&&(old.asOf>history.asOf||old.bars.length>history.bars.length)){results.push({symbol:s,status:"RETAINED_LONGER_OR_NEWER"});continue;}
 rows[s]=next;updated++;results.push({symbol:s,status:"CURRENT",bars:history.bars.length,asOf:history.asOf});
 }catch{results.push({symbol:s,status:"UNAVAILABLE"});}
 }
 if(updated){await writeFile(tmp,JSON.stringify(rows),{mode:0o600,flag:"wx"});await rename(tmp,path);}
 console.log(JSON.stringify({requested:requested.length,updated,results}));if(updated!==requested.length)process.exitCode=1;
 }finally{await unlink(tmp).catch(()=>{});await handle.close();await unlink(lock);}
}
