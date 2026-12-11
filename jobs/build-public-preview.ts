import {mkdir,copyFile,writeFile,access} from "node:fs/promises";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {stripTypeScriptTypes} from "node:module";
import {readModel} from "../web/read-model.ts";
// No data paths, provider calls or process.env credentials. Build only a blank
// read model to demonstrate page structure on a public static host.
const dir="dist-preview";await mkdir(join(dir,"api"),{recursive:true});
for(const name of ["style.css","hotpicks-widget.html","app.js","traders-reality.jpg","hosted-config.js","hosted-reader.js","owner-market.js","collection-schedule.js","hosted-pkce.js","calendar-bootstrap.js","calendar-values.js","provider-calendar.js","biquote-public.js","shared-creator-feed.js","research-report-index.js","attention-findings.js","portfolio-archive.js","power-stack-review.js","shared-market.js"])await copyFile(join("web",name),join(dir,name));
const {readFile}=await import("node:fs/promises");
// Reuse the actual validation contracts in the browser; build contains code only.
for(const [source,dest] of [["contracts/market-bias.ts","market-bias.js"],["research/edition-contract.ts","edition-contract.js"],["web/hosted-edition.ts","hosted-edition.js"],["research/thesis-change.ts","thesis-change.js"]]){
 const ts=(await readFile(source,"utf8")).replaceAll("../contracts/market-bias.ts","./market-bias.js").replaceAll("../research/edition-contract.ts","./edition-contract.js").replaceAll("../web/research-report-index.js","./research-report-index.js");
 await writeFile(join(dir,dest),stripTypeScriptTypes(ts,{mode:"strip"}));
}
let html=(await readFile("web/index.html","utf8")).replace('href="/style.css"','href="./style.css"').replace('src="/app.js"','src="./app.js"').replace("Private local reader","Research desk").replace("Local reader</span>","Research desk</span>");
html=html.replace('<meta charset="utf-8">',"<meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://i.ytimg.com https://yt3.ggpht.com; connect-src 'self' https://qdtlrfgxpsnxajiptrno.supabase.co https://showmytrades.com https://biquote.io; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'\"><meta name=\"referrer\" content=\"no-referrer\">").replace('<script type="module" src="./app.js"></script>','<script type="module" src="./hosted-reader.js"></script><script type="module" src="./app.js"></script>');
const js=(await readFile(join(dir,"app.js"),"utf8")).replace('else{const r=await fetch("/api/snapshot",{cache:"no-store"});if(!r.ok)throw Error();next=await r.json();}','else{throw Error("Hosted research reader failed to initialize");}').replace("Local source-dated reader · ","Research desk · ");
html=html.replace('Independent terminal<br>Research desk</footer>','Independent terminal<br>Research desk · no account needed<details class="owner-access"><summary>Exchange data access</summary><p>Public research and broker prices remain open. Connect your authorized account to see protected exchange closes and technical history.</p></details></footer>');
html=html.replace('<span class="spacer"></span>','<span class="spacer"></span><button id="auth-open" class="button" title="Connect authorized exchange data · remember this browser for 30 days">Sign in</button>');
// Version the full static module graph bottom-up, not only the entry point.
// Otherwise a cached dependency can lack a newly imported named export and
// prevent the hosted reader from registering, leaving the blank base model.
const version=(b:string|Buffer)=>createHash("sha256").update(b).digest("hex").slice(0,16);
const versions=new Map<string,string>(),visiting=new Set<string>();
async function versionModule(name:string):Promise<string>{
 if(versions.has(name))return versions.get(name)!;
 if(visiting.has(name))throw Error("Circular hosted module dependency: "+name);
 visiting.add(name);
 let source=await readFile(join(dir,name),"utf8");
 const imports=[...source.matchAll(/(?:\bfrom\s*|\bimport\s*)["']\.\/([A-Za-z0-9_-]+\.js)["']/g)];
 // Resolve browser-only sibling modules recursively, rather than requiring
 // every new dependency to be manually added to the static asset allowlist.
 // The import grammar above limits names to flat local JavaScript basenames.
 for(const [,dependency] of imports){
  try{await access(join(dir,dependency));}catch{await copyFile(join("web",dependency),join(dir,dependency));}
 }
 for(const match of imports){
  const dependency=match[1],v=await versionModule(dependency);
  source=source.replaceAll('"./'+dependency+'"','"./'+dependency+'?v='+v+'"').replaceAll("'./"+dependency+"'","'./"+dependency+"?v="+v+"'");
 }
 await writeFile(join(dir,name),source);
 const v=version(source);versions.set(name,v);visiting.delete(name);return v;
}
const readerVersion=await versionModule("hosted-reader.js");
const appVersion=version(js),styleVersion=version(await readFile(join(dir,"style.css")));
html=html.replace('src="./hosted-reader.js"','src="./hosted-reader.js?v='+readerVersion+'"');
html=html.replace('src="./app.js"','src="./app.js?v='+appVersion+'"').replace('href="./style.css"','href="./style.css?v='+styleVersion+'"');
await writeFile(join(dir,"index.html"),html);await writeFile(join(dir,"app.js"),js);
const snapshot=readModel({},new Date());
await writeFile(join(dir,"api/snapshot.json"),JSON.stringify({...snapshot,official:{positioning:[],changes:[],receipt:{}},refreshReceipt:{},xWire:{status:"UNAVAILABLE",posts:[],attempts:[]}}));
await writeFile(join(dir,".nojekyll"),"");
