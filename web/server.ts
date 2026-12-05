import {readBrain} from "../research/read-brain.ts";
import {readBounded} from "../research/private-vault.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {readXPreview} from "../collectors/x-wire.ts";
import {join} from "node:path";
import {createServer} from "node:http";
import {readFile,stat} from "node:fs/promises";
import {readModel} from "./read-model.ts";
const port=Number(process.env.PARETO_PORT??4173);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid local port");
const routes:Record<string,[string,string]>={"/":["index.html","text/html; charset=utf-8"],"/style.css":["style.css","text/css; charset=utf-8"],"/app.js":["app.js","text/javascript; charset=utf-8"],"/live-widgets.html":["live-widgets.html","text/html; charset=utf-8"],"/live-widgets.js":["live-widgets.js","text/javascript; charset=utf-8"]};
createServer(async(req,res)=>{
 res.setHeader("Cache-Control","no-store");
 res.setHeader("X-Content-Type-Options","nosniff");
 res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
 res.setHeader("Referrer-Policy","no-referrer");
 if(req.method!=="GET"||!["127.0.0.1:"+port,"localhost:"+port].includes(req.headers.host??"")){res.writeHead(403).end();return;}
 try{
  if(req.url==="/api/snapshot"){
   let input:unknown={};
   const p=process.env.PARETO_MARKET_VAULT?join(process.env.PARETO_MARKET_VAULT,"etf-history.json"):process.env.PARETO_PRIVATE_INPUT;
   if(p){try{if((await stat(p)).size>50000000)throw Error("Input exceeds bound");input=JSON.parse(await readFile(p,"utf8"));}catch(e){if(!process.env.PARETO_MARKET_VAULT||(e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}}
   let quotes:unknown={};const qp=process.env.PARETO_MARKET_VAULT?join(process.env.PARETO_MARKET_VAULT,"quotes.json"):process.env.PARETO_QUOTE_INPUT;
   if(qp){try{if((await stat(qp)).size>10000000)throw Error();quotes=JSON.parse(await readFile(qp,"utf8"));}catch{/* missing quote file must not block history */}}
   let biases:unknown={};const bp=process.env.PARETO_RESEARCH_VAULT?join(process.env.PARETO_RESEARCH_VAULT,"latest.json"):process.env.PARETO_BIAS_INPUT;
   if(bp){try{if((await stat(bp)).size>2000000)throw Error();biases=JSON.parse(await readFile(bp,"utf8"));}catch{/* malformed research is unavailable */}}
   let compass:unknown={};const cp=process.env.PARETO_MARKET_VAULT?join(process.env.PARETO_MARKET_VAULT,"compass-quotes.json"):process.env.PARETO_COMPASS_INPUT;
   if(cp){try{if((await stat(cp)).size>1000000)throw Error();compass=JSON.parse(await readFile(cp,"utf8"));}catch{}}
   let fourHour:unknown={};const fp=process.env.PARETO_MARKET_VAULT?join(process.env.PARETO_MARKET_VAULT,"four-hour.json"):process.env.PARETO_FOUR_H_INPUT;
   if(fp){try{if((await stat(fp)).size>50000000)throw Error();fourHour=JSON.parse(await readFile(fp,"utf8"));}catch{}}
   const privateInput=async(name:string,env:string)=>{const p=process.env.PARETO_MARKET_VAULT?join(process.env.PARETO_MARKET_VAULT,name):process.env[env];if(!p)return {};try{if((await stat(p)).size>2000000)throw Error();return JSON.parse(await readFile(p,"utf8"));}catch{return {};}};
   const macro=await privateInput("macro.json","PARETO_MACRO_INPUT"),calendar=await privateInput("calendar.json","PARETO_CALENDAR_INPUT");
   const portfolio=await privateInput("portfolio.json","PARETO_PORTFOLIO_INPUT");
   const fundamentals=await privateInput("fundamentals.json","PARETO_FUNDAMENTALS_INPUT"),intelligence=await privateInput("intelligence.json","PARETO_INTELLIGENCE_INPUT");
   const xWire=readXPreview(await privateInput("x-wire-preview.json","PARETO_X_INPUT"),new Date());
   const official=mergeOfficial(macro,calendar,intelligence,await privateInput("official-cache.json","PARETO_OFFICIAL_INPUT"),new Date());
   let brain=null;try{if(process.env.PARETO_RESEARCH_VAULT)brain=readBrain(await readBounded(join(process.env.PARETO_RESEARCH_VAULT,"brain-review.json")),new Date());}catch{}
   const receipt=await privateInput("refresh-receipt.json","PARETO_REFRESH_RECEIPT");
   res.setHeader("Content-Type","application/json");res.end(JSON.stringify({...readModel(input,new Date(),quotes,biases,compass,fourHour,official.macro,official.calendar,portfolio,fundamentals,official.intelligence),refreshReceipt:receipt,xWire,brain,official:{positioning:official.positioning,changes:official.changes,receipt:official.receipt}}));return;
  }
  const route=routes[req.url??""];if(!route){res.writeHead(404).end();return;}
  if(req.url==="/live-widgets.html"){res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self' https://s3.tradingview.com; style-src 'unsafe-inline'; img-src https://*.tradingview.com https://*.tradingview-widget.com data:; frame-src https://*.tradingview.com https://*.tradingview-widget.com; connect-src https://*.tradingview.com https://*.tradingview-widget.com; frame-ancestors 'self'; sandbox allow-scripts allow-popups; base-uri 'none'; form-action 'none'; object-src 'none'");}
  res.setHeader("Content-Type",route[1]);res.end(await readFile(new URL(route[0],import.meta.url)));
 }catch{res.writeHead(503).end("Local input unavailable");}
}).listen(port,"127.0.0.1",()=>console.log("Pareto local terminal: http://127.0.0.1:"+port));
