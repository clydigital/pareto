import {twelveKey} from "../runtime/credentials.ts";
import {readFile,writeFile,rename,unlink,open,lstat,realpath} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {COMPASS_SPECS,fetchCompassQuote,type CompassId,parseCompassQuote} from "../collectors/compass-quotes.ts";
import {vaultPath} from "../research/private-vault.ts";
const requested=(process.env.PARETO_COMPASS_SYMBOLS??"XAUUSD,USDJPY,EURUSD,SEMIS,SPX").split(",").map(s=>s.trim());
if(!requested.length||requested.length>6||new Set(requested).size!==requested.length||requested.some(s=>!COMPASS_SPECS.some(x=>x.id===s)))throw Error("Invalid compass universe");
if(process.env.PARETO_COMPASS_MODE!=="collect")console.log(JSON.stringify({mode:"plan",requested,writes:false,network:false}));
else{
 if(process.env.PARETO_COMPASS_APPROVED!=="yes")throw Error("Provider approval required");
 const dir=await vaultPath(process.env.PARETO_MARKET_VAULT??""),path=join(dir,"compass-quotes.json"),lock=join(dir,".compass-lock"),tmp=join(dir,".quotes-"+randomUUID());
 const handle=await open(lock,"wx",0o600);
 try{
 let rows:Record<string,unknown>={};
 try{const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>1000000)throw Error("Invalid existing input");rows=JSON.parse(await readFile(path,"utf8"));if(!rows||typeof rows!=="object"||Array.isArray(rows))throw Error("Invalid existing input");}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw Error("Existing input unavailable");}
 let received=0,updated=0;const results=[];
 for(const id of requested as CompassId[]){
 const spec=COMPASS_SPECS.find(s=>s.id===id)!,key=spec.provider==="FMP"?process.env.FMP_API_KEY:twelveKey();
 if(!key){results.push({id,status:"NO_CREDENTIAL"});continue;}
 try{
 const next=await fetchCompassQuote(id,key,fetch),now=new Date(),q=parseCompassQuote(id,next,now),prev=parseCompassQuote(id,rows[id],now);
 received++;
 if(!prev.observedAt||Date.parse(q.observedAt!)>=Date.parse(prev.observedAt)){rows[id]=next;updated++;}
 results.push({id,status:q.status});
 }catch{results.push({id,status:"UNAVAILABLE"});}
 }
 if(updated){await writeFile(tmp,JSON.stringify(rows),{mode:0o600,flag:"wx"});await rename(tmp,path);}
 console.log(JSON.stringify({requested:requested.length,received,updated,results}));if(received!==requested.length)process.exitCode=1;
 }finally{await unlink(tmp).catch(()=>{});await handle.close();await unlink(lock);}
}
