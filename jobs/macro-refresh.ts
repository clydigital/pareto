import {readFile,writeFile,rename,unlink,open,lstat} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {fetchTreasuryRates} from "../collectors/treasury-rates.ts";
import {parseNominal} from "../core/macro-conditions.ts";
import {vaultPath} from "../research/private-vault.ts";
if(process.env.PARETO_MACRO_MODE!=="collect")console.log(JSON.stringify({mode:"plan",provider:"FMP Treasury rates",requests:1,writes:false}));
else{
 const key=process.env.FMP_API_KEY??"";if(!key||process.env.PARETO_MACRO_APPROVED!=="yes")throw Error("Authorized provider access required");
 const dir=await vaultPath(process.env.PARETO_MARKET_VAULT??""),path=join(dir,"macro.json"),lock=join(dir,".macro-lock"),tmp=join(dir,".macro-"+randomUUID()),handle=await open(lock,"wx",0o600);
 try{
 let input:Record<string,unknown>={};try{const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size>2000000)throw Error("Invalid macro input");input=JSON.parse(await readFile(path,"utf8"));if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid macro input");}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw Error("Private macro input unreadable");}
 const next=await fetchTreasuryRates(key,fetch),now=new Date(),parsed=parseNominal(next,now)!,old=parseNominal(input.nominal,now);
 if(old&&old.rows.at(-1)!.date>parsed.rows.at(-1)!.date)throw Error("Older Treasury response retained previous data");
 const merged=new Map((old?.rows??[]).map(r=>[r.date,r]));for(const r of parsed.rows)merged.set(r.date,r);
 input.nominal={...next,payload:[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-1000)};
 await writeFile(tmp,JSON.stringify(input),{mode:0o600,flag:"wx"});await rename(tmp,path);console.log(JSON.stringify({status:"COLLECTED",asOf:parsed.rows.at(-1)?.date,rows:parsed.rows.length}));
 }finally{await unlink(tmp).catch(()=>{});await handle.close();await unlink(lock);}
}
