import {writeFile,rename,unlink,open} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {X_ROSTER,xPreview} from "../collectors/x-wire.ts";
import {vaultPath} from "../research/private-vault.ts";
if(process.env.PARETO_X_MODE!=="collect")console.log(JSON.stringify({mode:"plan",handles:X_ROSTER,network:false,writes:false}));
else{
 if(process.env.PARETO_X_APPROVED!=="yes")throw Error("Source access and private retention approval required");
 const dir=await vaultPath(process.env.PARETO_MARKET_VAULT??""),lock=join(dir,".x-wire-lock"),handle=await open(lock,"wx",0o600),tmp=join(dir,".x-wire-"+randomUUID());
 try{
 const result=await xPreview(X_ROSTER,process.env,fetch);
 if(result.attempts.some(a=>a.status==="PREVIEW"||a.status==="PARTIAL")){await writeFile(tmp,JSON.stringify(result),{flag:"wx",mode:0o600});await rename(tmp,join(dir,"x-wire-preview.json"));}
 console.log(JSON.stringify({asOf:result.asOf,attempts:result.attempts,posts:result.posts.length,complete:false}));
 }finally{await unlink(tmp).catch(()=>{});await handle.close();await unlink(lock);}
}
