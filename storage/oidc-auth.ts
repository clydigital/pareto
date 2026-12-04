// No Supabase service key leaves the server. Trust only this repository's owner
// and exact reviewed workflow on main. Do not accept PRs or arbitrary audiences.
export const ISSUER="https://token.actions.githubusercontent.com";
export const AUDIENCE="pareto-official-cache-v1";
export const WORKFLOW="clydigital/pareto/.github/workflows/persistent-official.yml@refs/heads/main";
const decode=(s:string)=>{if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("Invalid token encoding");return Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));};
const parse=(s:string)=>JSON.parse(new TextDecoder().decode(decode(s)));
export async function verifyOidc(token:string,getKeys:()=>Promise<JsonWebKey[]>,now=Date.now()/1000){
 try{
 if(token.length>16000)return false;const p=token.split(".");if(p.length!==3)return false;
 const h=parse(p[0]),c=parse(p[1]);
 if(h.alg!=="RS256"||typeof h.kid!=="string"||h.kid.length>200||h.crit!==undefined)return false;
 if(c.iss!==ISSUER||c.aud!==AUDIENCE||c.repository!=="clydigital/pareto"||c.repository_id!=="1478756379"||c.repository_owner_id!=="184374203"||c.actor_id!=="184374203"||c.ref!=="refs/heads/main"||c.workflow_ref!==WORKFLOW||!["workflow_dispatch","push","schedule"].includes(c.event_name))return false;
 if(![c.exp,c.iat,c.nbf].every(Number.isSafeInteger)||c.exp<=now||c.nbf>now+30||c.iat>now+30||c.iat<now-600||c.exp-c.iat>600||c.exp<=c.iat)return false;
 const keys=(await getKeys()).filter((k:any)=>k.kid===h.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig"));
 if(keys.length!==1)return false;
 const key=await crypto.subtle.importKey("jwk",keys[0],{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
 return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode(p[2]),new TextEncoder().encode(p[0]+"."+p[1]));
 }catch{return false;}
}
