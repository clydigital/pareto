import test from "node:test";
import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:net";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
test("local reader serves its own code and validated empty snapshot; rejects other paths", {timeout:15000},async()=>{
 assert.equal(spawnSync(process.execPath,["--check","web/app.js"]).status,0);
 const probe=createServer();probe.listen(0,"127.0.0.1");await once(probe,"listening");
 const port=(probe.address() as {port:number}).port;
 await new Promise<void>(resolve=>probe.close(()=>resolve()));
 const dir=await mkdtemp(join(tmpdir(),"pareto-fixture-")),input=join(dir,"fixture.json");
 await writeFile(input,"{}");
 const child=spawn(process.execPath,["--experimental-strip-types","web/server.ts"],{env:{...process.env,PARETO_PORT:String(port),PARETO_PRIVATE_INPUT:input},stdio:["ignore","pipe","pipe"]});
 try{
  await new Promise<void>((resolve,reject)=>{const t=setTimeout(()=>reject(Error("Startup timeout")),5000);child.stdout.on("data",b=>{if(String(b).includes("Pareto local terminal")){clearTimeout(t);resolve();}});child.once("exit",()=>{clearTimeout(t);reject(Error("Server exited"));});});
  const base="http://127.0.0.1:"+port;
  const page=await fetch(base+"/");assert.equal(page.status,200);assert.match(await page.text(),/PARETO/);
  assert.match(page.headers.get("content-security-policy")??"",/default-src 'self'/);
  assert.equal((await fetch(base+"/app.js")).status,200);
  assert.equal((await fetch(base+"/style.css")).status,200);
  const m=await (await fetch(base+"/api/snapshot")).json();assert.equal(m.coverage.available,0);
  assert.equal((await fetch(base+"/package.json")).status,404);
  assert.equal((await fetch(base+"/api/snapshot",{method:"POST"})).status,403);
  await writeFile(input,"broken");
  assert.equal((await fetch(base+"/api/snapshot")).status,503);
 }finally{child.kill();await once(child,"exit").catch(()=>{});await rm(dir,{recursive:true,force:true});}
});
