import {createServer} from "node:http";
import {readFile,stat} from "node:fs/promises";
import {readModel} from "./read-model.ts";
const port=Number(process.env.PARETO_PORT??4173);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid local port");
const routes:Record<string,[string,string]>={"/":["index.html","text/html; charset=utf-8"],"/style.css":["style.css","text/css; charset=utf-8"],"/app.js":["app.js","text/javascript; charset=utf-8"]};
createServer(async(req,res)=>{
 res.setHeader("Cache-Control","no-store");
 res.setHeader("X-Content-Type-Options","nosniff");
 res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
 res.setHeader("Referrer-Policy","no-referrer");
 if(req.method!=="GET"||!["127.0.0.1:"+port,"localhost:"+port].includes(req.headers.host??"")){res.writeHead(403).end();return;}
 try{
  if(req.url==="/api/snapshot"){
   let input:unknown={};
   const p=process.env.PARETO_PRIVATE_INPUT;
   if(p){if((await stat(p)).size>50000000)throw Error("Input exceeds bound");input=JSON.parse(await readFile(p,"utf8"));}
   res.setHeader("Content-Type","application/json");res.end(JSON.stringify(readModel(input,new Date())));return;
  }
  const route=routes[req.url??""];if(!route){res.writeHead(404).end();return;}
  res.setHeader("Content-Type",route[1]);res.end(await readFile(new URL(route[0],import.meta.url)));
 }catch{res.writeHead(503).end("Local input unavailable");}
}).listen(port,"127.0.0.1",()=>console.log("Pareto local terminal: http://127.0.0.1:"+port));
