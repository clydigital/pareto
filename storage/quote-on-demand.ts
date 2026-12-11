// No secrets in the client or logs. Owner authentication + row-level readback
// precede quota reservation and a single explicitly requested provider quote.
const PROJECT="https://qdtlrfgxpsnxajiptrno.supabase.co",ORIGIN="https://clydigital.github.io";
const US=new Set("SPY RSP QQQ IWM SMH SOXX GLD UUP XLB XLC XLE XLF XLI XLK XLP XLRE XLU XLV XLY SHY IEF TLT TIP HYG LQD DIA IGV NVDA MSFT AVGO MU ORCL GRAB PWR TSLA TTWO SMR XYL NUKZ".split(" "));
const mics=new Set(["ARCX","XNYS","XNAS","XNGS","XNMS","XNCM","XASE","BATS","CBOE","IEXG"]);
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
const num=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v.trim()?Number(v):NaN;
const headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store","Content-Type":"application/json","X-Content-Type-Options":"nosniff"};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
async function read(r:Response,max=100000){
 const body=r.body?.getReader();if(!body)throw Error("Missing response");let n=0,s="";const d=new TextDecoder();
 try{while(true){const c=await body.read();if(c.done)break;n+=c.value.length;if(n>max)throw Error("Response too large");s+=d.decode(c.value,{stream:true});}return JSON.parse(s+d.decode());}finally{await body.cancel().catch(()=>{});}
}
export async function handleQuote(req:Request,env:(name:string)=>string|undefined,transport:typeof fetch,clock=()=>new Date()){
 try{
  if(req.headers.get("origin")!==ORIGIN)return reply(403,{status:"DENIED"});
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return reply(405,{status:"DENIED"});
  const auth=req.headers.get("authorization");
  if(!auth||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>16000)return reply(401,{status:"DENIED"});
  const publicKey=env("SUPABASE_ANON_KEY"),service=env("SUPABASE_SERVICE_ROLE_KEY");
  if(!publicKey||!service)return reply(503,{status:"UNAVAILABLE"});
  const http=async(url:string,init:RequestInit={})=>transport(url,{...init,redirect:"error",signal:AbortSignal.timeout(8000)});
  const userHeaders={apikey:publicKey,Authorization:auth,accept:"application/json"};
  const user=await http(PROJECT+"/auth/v1/user",{headers:userHeaders});
  if(!user.ok){await user.body?.cancel().catch(()=>{});return reply(401,{status:"DENIED"});}
  const u=obj(await read(user));if(typeof u.id!=="string"||!/^[0-9a-f-]{36}$/i.test(u.id))return reply(401,{status:"DENIED"});
  // Do not use the service key for this read; RLS must prove owner access.
  const owner=await http(PROJECT+"/rest/v1/pareto_dashboard_snapshot?select=revision&singleton=eq.true",{headers:userHeaders});
  if(!owner.ok){await owner.body?.cancel().catch(()=>{});return reply(403,{status:"DENIED"});}
  const rows=await read(owner);
  if(!Array.isArray(rows)||rows.length!==1||!Number.isSafeInteger(rows[0].revision))return reply(403,{status:"DENIED"});
  const body=obj(await read(new Response(req.body),1024)),symbol=body.symbol,provider=body.market==="US"?"TWELVE":body.market==="MY"?"ISAHAM":null;
  if(!provider||typeof symbol!=="string"||(provider==="TWELVE"?!US.has(symbol):!/^\d{4}$/.test(symbol)))return reply(400,{status:"INVALID"});
  if(env("PARETO_ON_DEMAND_QUOTES")==="no")return reply(200,{status:"NOT_ENABLED"});
  if(provider==="ISAHAM"&&+clock()>=Date.parse("2027-01-06T00:00:00+08:00"))return reply(200,{status:"ENDPOINT_RETIRED"});
  const a=(env("TWELVE_DATA_API_KEY")??"").trim(),b=(env("TWELVEDATA_API_KEY")??"").trim();
  const i=(env("ISAHAM_API_KEY")??"").trim(),j=(env("iSaham_API_KEY")??"").trim();
  const key=provider==="TWELVE"?(a&&b&&a!==b?"":a||b):(i&&j&&i!==j?"":i||j);
  if(!key)return reply(200,{status:"NO_CREDENTIAL"});
  const budget=await http(PROJECT+"/rest/v1/rpc/pareto_quote_reserve",{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify({p_provider:provider,p_symbol:symbol})});
  if(!budget.ok){await budget.body?.cancel().catch(()=>{});return reply(503,{status:"UNAVAILABLE"});}
  const lease=obj(await read(budget));if(lease.status!=="RESERVED")return reply(200,{status:["COOLDOWN","QUOTA_LIMIT"].includes(lease.status)?lease.status:"UNAVAILABLE"});
  const get=async(url:string,authorization:string)=>{const r=await http(url,{headers:{Authorization:authorization,accept:"application/json"}});if(!r.ok){await r.body?.cancel().catch(()=>{});return null;}return obj(await read(r));};
  if(provider==="ISAHAM"){
   // Zero-credit usage endpoint; keep a fifty-credit buffer and never call fundamentals.
   const usage=await get("https://api.isaham.my/v1/account/usage","Bearer "+key);
   const remaining=obj(usage?.data).credits_remaining;
   if(usage?.status!=="success"||typeof remaining!=="number"||!Number.isFinite(remaining)||remaining<=50)return reply(200,{status:"PROVIDER_QUOTA_OR_UNAVAILABLE"});
   const q=await get("https://api.isaham.my/v1/stocks/quote?symbol="+encodeURIComponent(symbol),"Bearer "+key),d=obj(q?.data);
   const p=d.last_price,at=d.last_updated_timestamp,now=clock();
   const alias=({ "5347":"TENAGA","6742":"YTLPOWR","5141":"DAYANG"} as Record<string,string>)[symbol];
   if(q?.status!=="success"||(d.symbol!==symbol&&(!alias||d.symbol!==alias))||d.currency!=="MYR"||typeof p!=="number"||!Number.isFinite(p)||p<=0||typeof at!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?\+08:00$/.test(at)||!Number.isFinite(Date.parse(at))||Date.parse(at)>+now+60000)return reply(200,{status:"PROVIDER_UNAVAILABLE"});
   return reply(200,{status:"OBSERVATION",symbol,currency:"MYR",price:p,observedAt:at,retrievedAt:now.toISOString(),source:"iSaham",timeBasis:"Provider batch start (not a trade timestamp)",remaining:lease.remaining});
  }
  const url=new URL("https://api.twelvedata.com/quote");url.searchParams.set("symbol",symbol);url.searchParams.set("country","US");url.searchParams.set("interval","1day");url.searchParams.set("prepost","false");
  const q=await get(url.href,"apikey "+key),p=num(q?.close),t=num(q?.last_quote_at),now=clock();
  if(!q||q.status==="error"||q.symbol!==symbol||q.currency!=="USD"||!mics.has(String(q.mic_code))||!Number.isFinite(p)||p<=0||!Number.isSafeInteger(t)||t<=0||t*1000>+now||typeof q.is_market_open!=="boolean")return reply(200,{status:"PROVIDER_UNAVAILABLE"});
  const at=new Date(t*1000).toISOString(),fresh=q.is_market_open&&+now-t*1000<=15*60000;
  return reply(200,{status:"OBSERVATION",symbol,currency:"USD",price:p,observedAt:at,retrievedAt:now.toISOString(),source:"Twelve Data",timeBasis:fresh?"Recent provider quote; exchange delay may apply":"Last provider quote; not verified live",remaining:lease.remaining});
 }catch{return reply(503,{status:"UNAVAILABLE"});}
}
