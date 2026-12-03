import {collect,plan} from "./collect-etfs.ts";
import {persist} from "../storage/psql-store.ts";
const symbols=(process.env.PARETO_SYMBOLS??"SPY,QQQ,SMH").split(",").map(s=>s.trim());
const now=new Date(),p=plan(symbols,now);
if(process.env.PARETO_MODE!=="collect"){
 console.log(JSON.stringify({mode:"plan",symbols:p.symbols,expectedSession:p.expected,network:false,storage:false}));
}else{
 // All live acquisition must be approved before spending a provider request.
 if(process.env.PARETO_PROVIDER_APPROVED!=="yes"||!process.env.PGHOST||!process.env.PGDATABASE||!process.env.PGUSER||!process.env.PGPASSWORD||process.env.PGSSLMODE!=="verify-full")throw Error("Live collection is not configured or authorized");
 const b=await collect(symbols,now,fetch);
 persist(b);
 console.log(JSON.stringify({status:b.run.status,requested:symbols.length,collected:b.run.receipt.results.filter(x=>x.status==="COLLECTED").length,readback:true}));
 if(b.run.status!=="COMPLETE")process.exitCode=1;
}
