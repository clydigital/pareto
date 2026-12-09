import {createHash,randomUUID} from "node:crypto";
const CAP=5*1024*1024,DRIVE="https://www.googleapis.com/drive/v3",UPLOAD="https://www.googleapis.com/upload/drive/v3/files";
const sha=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
const id=(x:unknown)=>typeof x==="string"&&/^[A-Za-z0-9_-]{10,150}$/.test(x);
const plain=(x:unknown,n:number)=>typeof x==="string"&&x.length>0&&x.length<=n&&!/[\u0000-\u001f\u007f]/.test(x);
type Approval={url:string;sourceUrl:string;publisher:string;rightsBasis:string;approvedAt:string};
type Config={folderId:string;clientId:string;clientSecret:string;refreshToken:string};
export function allowedVisualUrl(raw:unknown){
 if(typeof raw!=="string"||raw.length>600)return null;
 try{
 const u=new URL(raw);
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||u.href!==raw||/%(?:2f|5c|2e|00)/i.test(u.pathname))return null;
 if(u.hostname==="pbs.twimg.com"){
  if(!/^\/media\/[A-Za-z0-9_-]{1,120}(?:\.(?:jpg|jpeg|png|webp))?$/.test(u.pathname))return null;
  for(const [k,v] of u.searchParams)if(k==="format"?!/^(jpg|jpeg|png|webp)$/.test(v):k==="name"?!/^(orig|large|medium|small|thumb|\d{1,4}x\d{1,4})$/.test(v):true)return null;
 }else if(u.search||!/\.(png|jpe?g|webp)$/i.test(u.pathname)||!(u.hostname==="bluekurtic.com"&&u.pathname.startsWith("/wp-content/uploads/")||u.hostname==="www.apollo.com"&&u.pathname.startsWith("/content/dam/")||["www.bls.gov","www.federalreserve.gov"].includes(u.hostname)))return null;
 return u;
 }catch{return null;}
}
export function approvedQueue(raw:unknown,now:Date):Approval[]{
 if(!Array.isArray(raw)||raw.length>50)return [];
 const seen=new Set<string>(),out:Approval[]=[];
 for(const a of raw){
  const u=allowedVisualUrl(a?.url),at=Date.parse(a?.approvedAt);
  if(!u||seen.has(u.href)||!plain(a.publisher,100)||!plain(a.rightsBasis,500)||!plain(a.sourceUrl,600)||!Number.isFinite(at)||at>+now||+now-at>30*86400000)continue;
  try{const s=new URL(a.sourceUrl);if(s.protocol!=="https:"||s.username||s.password||s.port||s.hash||s.search||!(u.hostname==="pbs.twimg.com"?s.hostname==="x.com"&&/^\/[A-Za-z0-9_]{1,15}\/status\/\d{6,25}$/.test(s.pathname):s.hostname===u.hostname))continue;}catch{continue;}
  seen.add(u.href);out.push({url:u.href,sourceUrl:a.sourceUrl,publisher:a.publisher,rightsBasis:a.rightsBasis,approvedAt:new Date(at).toISOString()});
 }
 return out;
}
export async function fetchVisual(raw:string,transport:typeof fetch){
 const u=allowedVisualUrl(raw);if(!u)throw Error("UNAPPROVED_URL");
 const r=await transport(u,{headers:{Accept:"image/png,image/jpeg,image/webp"},redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("HTTP_"+r.status);}
 const mime=r.headers.get("content-type")?.split(";")[0].trim().toLowerCase()??"";
 if(!["image/png","image/jpeg","image/webp"].includes(mime)||!r.body||Number(r.headers.get("content-length"))>CAP){await r.body?.cancel().catch(()=>{});throw Error("MIME_OR_SIZE");}
 const reader=r.body.getReader(),parts:Uint8Array[]=[];let n=0;
 try{while(true){const p=await reader.read();if(p.done)break;n+=p.value.byteLength;if(n>CAP)throw Error("SIZE_LIMIT");parts.push(p.value);}}finally{await reader.cancel().catch(()=>{});}
 const bytes=Buffer.concat(parts);let ext="";
 if(mime==="image/png"&&n>=45&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString("ascii",12,16)==="IHDR"&&bytes.readUInt32BE(16)>=120&&bytes.readUInt32BE(20)>=80&&bytes.readUInt32BE(16)<=10000&&bytes.readUInt32BE(20)<=10000&&bytes.toString("ascii",n-8,n-4)==="IEND")ext="png";
 if(mime==="image/jpeg"&&n>=128&&bytes[0]===255&&bytes[1]===216&&bytes[n-2]===255&&bytes[n-1]===217)ext="jpg";
 if(mime==="image/webp"&&n>=24&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP"&&bytes.readUInt32LE(4)+8===n)ext="webp";
 if(!ext)throw Error("INVALID_IMAGE_BYTES");
 return {bytes,mime,ext,sha256:sha(bytes)};
}
const owner=(v:any)=>v?.shared===false&&v?.ownedByMe===true&&v?.trashed===false&&Array.isArray(v.permissions)&&v.permissions.length===1&&v.permissions[0]?.type==="user"&&v.permissions[0]?.role==="owner";
const validFile=(v:any,folder:string)=>owner(v)&&id(v.id)&&Array.isArray(v.parents)&&v.parents.length===1&&v.parents[0]===folder&&/^[a-f0-9]{64}$/.test(v.sha256Checksum??"")&&["image/png","image/jpeg","image/webp"].includes(v.mimeType)&&Number(v.size)>0&&Number(v.size)<=CAP;
const FIELDS="id,parents,trashed,shared,ownedByMe,permissions(type,role),mimeType,size,sha256Checksum,appProperties";
export async function archiveApprovedVisuals(raw:unknown,cfg:Config,transport:typeof fetch,now:Date,deadline=Date.now()+100000){
 const queue=approvedQueue(raw,now);
 if(!queue.length)return {status:"NO_APPROVED_ASSETS",saved:0,existing:0,failed:0};
 if(!id(cfg?.folderId)||!plain(cfg?.clientId,300)||!plain(cfg?.clientSecret,500)||!plain(cfg?.refreshToken,2000))return {status:"DRIVE_AUTH_NOT_CONFIGURED",saved:0,existing:0,failed:0};
 const tokenRes=await transport("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:cfg.clientId,client_secret:cfg.clientSecret,refresh_token:cfg.refreshToken,grant_type:"refresh_token"}),redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!tokenRes.ok)throw Error("DRIVE_AUTH_FAILED");
 const token=(await tokenRes.json()).access_token;if(typeof token!=="string"||!token||token.length>8000)throw Error("DRIVE_AUTH_FAILED");
 const auth={Authorization:"Bearer "+token};
 const get=async(u:URL)=>{const r=await transport(u,{headers:auth,redirect:"error",signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("DRIVE_READ_FAILED");return r.json();};
 const folderUrl=new URL(DRIVE+"/files/"+cfg.folderId);folderUrl.searchParams.set("fields","id,mimeType,trashed,shared,ownedByMe,permissions(type,role),capabilities(canAddChildren)");
 const folder=await get(folderUrl);if(!owner(folder)||folder.id!==cfg.folderId||folder.mimeType!=="application/vnd.google-apps.folder"||folder.capabilities?.canAddChildren!==true)throw Error("DRIVE_FOLDER_NOT_PRIVATE");
 const find=async(k:string,v:string)=>{
  const u=new URL(DRIVE+"/files");u.searchParams.set("q","'"+cfg.folderId+"' in parents and trashed = false and appProperties has { key='"+k+"' and value='"+v+"' }");u.searchParams.set("fields","nextPageToken,files("+FIELDS+")");u.searchParams.set("pageSize","2");
  const j=await get(u);if(j.nextPageToken||!Array.isArray(j.files)||j.files.length>1)throw Error("DUPLICATE_CONFLICT");
  const f=j.files[0];if(f&&(!validFile(f,cfg.folderId)||f.appProperties?.[k]!==v))throw Error("DRIVE_FILE_NOT_PRIVATE");return f??null;
 };
 let saved=0,existing=0,failed=0,attempts=0,checked=0;
 for(const a of queue){
  if(attempts>=2||checked>=8||Date.now()>deadline-35000)break;
  checked++;
  try{
   const sourceKey=sha(a.sourceUrl+"\n"+a.url);
   if(await find("paretoVisualSource",sourceKey)){existing++;continue;}
   attempts++;
   const x=await fetchVisual(a.url,transport);
   if(await find("paretoVisualSha256",x.sha256)){existing++;continue;}
   const meta={name:"CHART-"+now.toISOString().slice(0,10).replace(/-/g,"")+"-"+x.sha256.slice(0,16)+"."+x.ext,parents:[cfg.folderId],mimeType:x.mime,description:"Private research visual; exact delivered bytes, not necessarily original resolution.\nSource: "+a.sourceUrl+"\nImage: "+a.url+"\nPublisher: "+a.publisher+"\nRetention approval: "+a.rightsBasis+"\nApproved: "+a.approvedAt+"\nSHA-256: "+x.sha256,appProperties:{paretoVisualSource:sourceKey,paretoVisualSha256:x.sha256}};
   const boundary="pareto_"+randomUUID().replace(/-/g,""),body=Buffer.concat([Buffer.from("--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(meta)+"\r\n--"+boundary+"\r\nContent-Type: "+x.mime+"\r\n\r\n"),x.bytes,Buffer.from("\r\n--"+boundary+"--\r\n")]);
   const u=new URL(UPLOAD);u.searchParams.set("uploadType","multipart");u.searchParams.set("fields","id");
   const r=await transport(u,{method:"POST",headers:{...auth,"Content-Type":"multipart/related; boundary="+boundary},body,redirect:"error",signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error("DRIVE_UPLOAD_FAILED");const receipt=await r.json();if(!id(receipt.id))throw Error("DRIVE_UPLOAD_UNVERIFIED");
   const v=new URL(DRIVE+"/files/"+receipt.id);v.searchParams.set("fields",FIELDS);
   const f=await get(v);
   if(!validFile(f,cfg.folderId)||f.sha256Checksum!==x.sha256||Number(f.size)!==x.bytes.length||f.mimeType!==x.mime||f.appProperties?.paretoVisualSource!==sourceKey)throw Error("DRIVE_READBACK_MISMATCH");
   saved++;
  }catch(e){failed++;if(e instanceof Error&&/^HTTP_(403|429)$/.test(e.message))break;}
 }
 return {status:failed?"PARTIAL":saved?"SAVED":"NO_NEW_FILES",saved,existing,failed,attempts,checked};
}
