export const CALLBACK="https://clydigital.github.io/pareto/";
export const STORAGE_KEY="pareto.oauth.pkce.v1";
// GitHub Pages serves the same desk at /pareto/ and /pareto/index.html.
export function isDeskEntry(href){try{const u=new URL(href),c=new URL(CALLBACK);return u.origin===c.origin&&(u.pathname===c.pathname||u.pathname===c.pathname+"index.html");}catch{return false;}}
const routes=new Set(["overview","markets","live-markets","intelligence","creator-intelligence","ideas-today","hotpicks","power-stack","ema-scanner","market-conditions","thesis-monitor","fundamentals","calendar","divergences","changes","screener","quant-lab","research-tools","data-health"]);
export function safeDeskHash(hash){const id=typeof hash==="string"?hash.replace(/^#/,""):"";return routes.has(id)?"#"+(id==="live-markets"?"markets":id==="ideas-today"?"hotpicks":id):"";}
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
export async function createFlow(project,now=Date.now()){
 const verifier=b64(crypto.getRandomValues(new Uint8Array(32)));
 const challenge=b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
 const u=new URL(project+"/auth/v1/authorize");
 u.searchParams.set("provider","google");
 u.searchParams.set("redirect_to",CALLBACK);
 u.searchParams.set("code_challenge",challenge);
 u.searchParams.set("code_challenge_method","s256");
 u.searchParams.set("prompt","select_account");
 return {url:u.href,pending:{verifier,createdAt:now}};
}
export function consumeCallback(href,pending,now=Date.now()){
 const u=new URL(href);
 if(u.origin+u.pathname!==CALLBACK)throw Error("Unexpected callback");
 if(u.hash.includes("access_token")||u.hash.includes("refresh_token")||u.searchParams.has("error")||u.searchParams.has("error_code"))throw Error("Authorization rejected");
 if(u.searchParams.getAll("code").length!==1)throw Error("Invalid callback");
 const code=u.searchParams.get("code");
 if(!/^[A-Za-z0-9_-]{8,512}$/.test(code??"")||!pending||typeof pending.verifier!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(pending.verifier)||!Number.isFinite(pending.createdAt)||pending.createdAt>now||now-pending.createdAt>600000)throw Error("No valid pending authorization");
 return {auth_code:code,code_verifier:pending.verifier};
}
