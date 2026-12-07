import {mkdir,copyFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {stripTypeScriptTypes} from "node:module";
import {readModel} from "../web/read-model.ts";
// No data paths, provider calls or process.env credentials. Build only a blank
// read model to demonstrate page structure on a public static host.
const dir="dist-preview";await mkdir(join(dir,"api"),{recursive:true});
for(const name of ["style.css","app.js","traders-reality.jpg","hosted-config.js","hosted-reader.js","owner-market.js","hosted-pkce.js","calendar-bootstrap.js","calendar-values.js","provider-calendar.js","biquote-public.js","shared-creator-feed.js","research-report-index.js","attention-findings.js","portfolio-archive.js","power-stack-review.js","shared-market.js"])await copyFile(join("web",name),join(dir,name));
const {readFile}=await import("node:fs/promises");
// Reuse the actual validation contracts in the browser; build contains code only.
for(const [source,dest] of [["contracts/market-bias.ts","market-bias.js"],["research/edition-contract.ts","edition-contract.js"],["web/hosted-edition.ts","hosted-edition.js"],["research/thesis-change.ts","thesis-change.js"]]){
 const ts=(await readFile(source,"utf8")).replaceAll("../contracts/market-bias.ts","./market-bias.js").replaceAll("../research/edition-contract.ts","./edition-contract.js").replaceAll("../web/research-report-index.js","./research-report-index.js");
 await writeFile(join(dir,dest),stripTypeScriptTypes(ts,{mode:"strip"}));
}
let html=(await readFile("web/index.html","utf8")).replace('href="/style.css"','href="./style.css"').replace('src="/app.js"','src="./app.js"').replace("Private local reader","Research desk").replace("Local reader</span>","Research desk</span>");
html=html.replace('<meta charset="utf-8">',"<meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://i.ytimg.com https://yt3.ggpht.com; connect-src 'self' https://qdtlrfgxpsnxajiptrno.supabase.co https://showmytrades.com https://biquote.io; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'\"><meta name=\"referrer\" content=\"no-referrer\">").replace('<script type="module" src="./app.js"></script>','<script type="module" src="./hosted-reader.js"></script><script type="module" src="./app.js"></script>');
const js=(await readFile(join(dir,"app.js"),"utf8")).replace('fetch("/api/snapshot"','fetch("./api/snapshot.json"').replace("Local source-dated reader · ","Research desk · ");
html=html.replace('Independent terminal<br>Research desk</footer>','Independent terminal<br>Research desk · no account needed<details class="owner-access"><summary>Exchange data access</summary><p>Public research and broker prices remain open. Connect your authorized account to see protected exchange closes and technical history.</p><button id="auth-open" class="button" title="Optional restricted provider access">Sign in</button></details></footer>');
// Content-version the UI entry and stylesheet so a cached older asset cannot
// render a fresh HTML document with the previous layout. Keep the hosted reader
// URL stable: its auth and module graph are outside this presentation fix.
const version=(b:string|Buffer)=>createHash("sha256").update(b).digest("hex").slice(0,16);
const appVersion=version(js),styleVersion=version(await readFile(join(dir,"style.css")));
const pkce=await readFile(join(dir,"hosted-pkce.js"),"utf8"),shared=await readFile(join(dir,"shared-market.js"),"utf8"),owner=(await readFile(join(dir,"owner-market.js"),"utf8")).replace('"./hosted-pkce.js"','"./hosted-pkce.js?v='+version(pkce)+'"').replace('"./shared-market.js"','"./shared-market.js?v='+version(shared)+'"');
await writeFile(join(dir,"owner-market.js"),owner);
const reader=(await readFile(join(dir,"hosted-reader.js"),"utf8")).replace('"./owner-market.js"','"./owner-market.js?v='+version(owner)+'"');
await writeFile(join(dir,"hosted-reader.js"),reader);
html=html.replace('src="./hosted-reader.js"','src="./hosted-reader.js?v='+version(reader)+'"');
html=html.replace('src="./app.js"','src="./app.js?v='+appVersion+'"').replace('href="./style.css"','href="./style.css?v='+styleVersion+'"');
await writeFile(join(dir,"index.html"),html);await writeFile(join(dir,"app.js"),js);
const snapshot=readModel({},new Date());
await writeFile(join(dir,"api/snapshot.json"),JSON.stringify({...snapshot,official:{positioning:[],changes:[],receipt:{}},refreshReceipt:{},xWire:{status:"UNAVAILABLE",posts:[],attempts:[]}}));
await writeFile(join(dir,".nojekyll"),"");
