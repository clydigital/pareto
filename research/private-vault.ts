import {mkdir,readFile,writeFile,link,unlink,rename,lstat,realpath,open} from "node:fs/promises";
import {resolve,relative,isAbsolute,join} from "node:path";
import {randomUUID} from "node:crypto";
import {validateEdition,editionHash,type Edition} from "./edition.ts";
const MAX=2_000_000;
export async function readBounded(path:string){const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>MAX)throw Error("Invalid private file");return JSON.parse(await readFile(path,"utf8"));}
export async function vaultPath(path:string){
 if(!isAbsolute(path))throw Error("Absolute private vault path required");
 const abs=resolve(path),root=await realpath(process.cwd());
 const inside=(p:string)=>{const rel=relative(root,p);return rel===""||(!rel.startsWith(".."+"/")&&!rel.startsWith(".."+"\\")&&rel!==".."&&!isAbsolute(rel));};
 if(inside(abs))throw Error("Vault must be outside repository");
 await mkdir(abs,{recursive:true,mode:0o700});
 const actual=await realpath(abs);
 if(inside(actual))throw Error("Resolved vault must be outside repository");
 return actual;
}
export async function publishEdition(input:unknown,dir:string,now:Date){
 const edition=validateEdition(input,now),hash=editionHash(edition),vault=await vaultPath(dir);
 const lock=join(vault,".publish-lock"),handle=await open(lock,"wx",0o600);
 const tmp=join(vault,".tmp-"+randomUUID()),archive=join(vault,edition.editionId+".json"),latest=join(vault,"latest.json");
 try{
  let prior:Edition|null=null;
  try{prior=await readBounded(latest);}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw Error("Latest edition unreadable");}
  if(prior&&(!Number.isFinite(Date.parse(prior.asOf))||Date.parse(prior.asOf)>Date.parse(edition.asOf)))throw Error("Cannot replace with older edition");
  if(prior&&Date.parse(prior.asOf)===Date.parse(edition.asOf)&&editionHash(prior)!==hash)throw Error("Conflicting same-time edition");
  const data=JSON.stringify(edition);
  await writeFile(tmp,data,{flag:"wx",mode:0o600});
  try{await link(tmp,archive);}catch(e){if((e as NodeJS.ErrnoException).code!=="EEXIST")throw e;const existing=await readBounded(archive);if(editionHash(existing)!==hash)throw Error("Immutable edition ID conflict");}
  // Archive is immutable; latest pointer is atomic and independently read back.
  await rename(tmp,latest);
  if(editionHash(await readBounded(latest))!==hash||editionHash(await readBounded(archive))!==hash)throw Error("Edition readback mismatch");
  return {editionId:edition.editionId,hash,assessed:edition.assessments.length,unavailable:edition.unavailable.length,status:edition.unavailable.length?"PARTIAL":"COMPLETE"};
 }finally{await unlink(tmp).catch(()=>{});await handle.close();await unlink(lock);}
}
