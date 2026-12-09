import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {allowedVisualUrl,approvedQueue,fetchVisual,archiveApprovedVisuals} from "../collectors/visual-binary.ts";
const now=new Date("2026-12-10T00:00:00Z"),url="https://pbs.twimg.com/media/ABC123.jpg",sourceUrl="https://x.com/KobeissiLetter/status/123456789012";
const a={url,sourceUrl,publisher:"Fixture",rightsBasis:"Fixture only",approvedAt:now.toISOString()};
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2uoAAAAASUVORK5CYII=","base64");png.writeUInt32BE(640,16);png.writeUInt32BE(480,20);
const hash=createHash("sha256").update(png).digest("hex"),key=createHash("sha256").update(sourceUrl+"\n"+url).digest("hex");
test("exact allowlist and approval validation",()=>{
 assert.equal(approvedQueue([a,a],now).length,1);
 for(const bad of ["https://pbs.twimg.com.evil.example/media/a.jpg","https://127.0.0.1/a.png","https://pbs.twimg.com/media/a.jpg?token=x","https://www.apollo.com/content/dam/a.svg","https://bluekurtic.com/wp-content/uploads/%2fsecret.png"])assert.equal(allowedVisualUrl(bad),null);
 assert.equal(approvedQueue([{...a,sourceUrl:"https://evil.example/x"}],now).length,0);assert.equal(approvedQueue([{...a,rightsBasis:""}],now).length,0);assert.equal(approvedQueue([a],new Date(+now+31*86400000)).length,0);
});
test("original bytes, MIME and SHA-256; no origin auth or redirects",async()=>{
 const asset=await fetchVisual(url,async(_u,init)=>{assert.equal(init?.redirect,"error");assert.equal(new Headers(init?.headers).has("Authorization"),false);return new Response(png,{headers:{"Content-Type":"image/png"}});});
 assert.deepEqual(asset.bytes,png);assert.equal(asset.sha256,hash);
 await assert.rejects(()=>fetchVisual(url,async()=>new Response("<html>",{headers:{"Content-Type":"image/png"}})),/INVALID_IMAGE_BYTES/);
 await assert.rejects(()=>fetchVisual(url,async()=>new Response(png,{headers:{"Content-Type":"image/png","Content-Length":"6000000"}})),/MIME_OR_SIZE/);
});
test("private folder, checksum readback and deduplication",async()=>{
 const cfg={folderId:"folder_123456789",clientId:"fixture-client",clientSecret:"fixture-secret",refreshToken:"fixture-refresh"};
 const owner={shared:false,ownedByMe:true,trashed:false,permissions:[{type:"user",role:"owner"}]},folder={...owner,id:cfg.folderId,mimeType:"application/vnd.google-apps.folder",capabilities:{canAddChildren:true}},file={...owner,id:"file_123456789",parents:[cfg.folderId],mimeType:"image/png",size:String(png.length),sha256Checksum:hash,appProperties:{paretoVisualSource:key,paretoVisualSha256:hash}};
 let downloads=0,uploads=0;
 const transport:typeof fetch=async(input,init)=>{
  const u=new URL(String(input)),headers=new Headers(init?.headers);
  if(u.hostname==="oauth2.googleapis.com")return Response.json({access_token:"fixture"});
  if(u.hostname==="pbs.twimg.com"){downloads++;assert.equal(headers.has("authorization"),false);return new Response(png,{headers:{"Content-Type":"image/png"}});}
  assert.equal(u.hostname,"www.googleapis.com");assert.equal(headers.get("Authorization"),"Bearer fixture");
  if(u.pathname.endsWith("/"+cfg.folderId))return Response.json(folder);
  if(u.pathname.startsWith("/upload/")){uploads++;assert.ok(Buffer.from(init?.body as Uint8Array).includes(png));return Response.json({id:file.id});}
  if(u.pathname.endsWith("/"+file.id))return Response.json(file);
  if(u.pathname==="/drive/v3/files")return Response.json({files:uploads?[file]:[]});
  throw Error("unexpected");
 };
 const r=await archiveApprovedVisuals([a],cfg,transport,now);assert.equal(r.saved,1);assert.equal(downloads,1);assert.equal(uploads,1);
 const again=await archiveApprovedVisuals([a],cfg,transport,now);assert.equal(again.existing,1);assert.equal(downloads,1);assert.equal(uploads,1);
 const denied:typeof fetch=async(input,init)=>String(input).includes("/files/"+cfg.folderId)?Response.json({...folder,shared:true}):transport(input,init);
 await assert.rejects(()=>archiveApprovedVisuals([a],cfg,denied,now),/DRIVE_FOLDER_NOT_PRIVATE/);
});
