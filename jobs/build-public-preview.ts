import {mkdir,copyFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {stripTypeScriptTypes} from "node:module";
import {readModel} from "../web/read-model.ts";
// No data paths, provider calls or process.env credentials. Build only a blank
// read model to demonstrate page structure on a public static host.
const dir="dist-preview";await mkdir(join(dir,"api"),{recursive:true});
for(const name of ["style.css","app.js","live-widgets.html","live-widgets.js","calendar-bootstrap.js","hosted-config.js","hosted-auth.js","hosted-pkce.js","shared-creator-feed.js","research-report-index.js","portfolio-archive.js","power-stack-review.js"])await copyFile(join("web",name),join(dir,name));
const {readFile}=await import("node:fs/promises");
// Reuse the actual validation contracts in the browser; build contains code only.
for(const [source,dest] of [["contracts/market-bias.ts","market-bias.js"],["research/edition-contract.ts","edition-contract.js"],["web/hosted-edition.ts","hosted-edition.js"]]){
 const ts=(await readFile(source,"utf8")).replaceAll("../contracts/market-bias.ts","./market-bias.js").replaceAll("../research/edition-contract.ts","./edition-contract.js");
 await writeFile(join(dir,dest),stripTypeScriptTypes(ts,{mode:"strip"}));
}
let html=(await readFile("web/index.html","utf8")).replace('href="/style.css"','href="./style.css"').replace('src="/app.js"','src="./app.js"').replace("Private local reader","Public empty-state preview").replace("Local reader</span>","Public preview</span>");
html=html.replace('<meta charset="utf-8">',"<meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://qdtlrfgxpsnxajiptrno.supabase.co; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'\"><meta name=\"referrer\" content=\"no-referrer\">").replace('<span id="mode" class="tag">Public preview</span>', '<span id="mode" class="tag">Public preview</span><button class="button" id="auth-open">Sign in</button>').replace('<script type="module" src="./app.js"></script>',"<dialog id=\"auth-dialog\"><div class=\"inside\"><div class=\"detail-head\"><h2>Private research sign-in</h2><button type=\"button\" class=\"button\" id=\"auth-close\">Close</button></div><p>Choose the approved Google account. Only the authorized owner may read private research.</p><button class=\"button\" id=\"auth-google\" type=\"button\">Continue with Google</button><p id=\"auth-status\" aria-live=\"polite\"></p></div></dialog><script type=\"module\" src=\"./hosted-auth.js\"></script><script type=\"module\" src=\"./app.js\"></script>");
const js=(await readFile(join(dir,"app.js"),"utf8")).replace('fetch("/api/snapshot"','fetch("./api/snapshot.json"').replace("Local source-dated reader · ","Public empty-state preview · ");
await writeFile(join(dir,"index.html"),html);await writeFile(join(dir,"app.js"),js);
const snapshot=readModel({},new Date());
await writeFile(join(dir,"api/snapshot.json"),JSON.stringify({...snapshot,official:{positioning:[],changes:[],receipt:{}},refreshReceipt:{},xWire:{status:"UNAVAILABLE",posts:[],attempts:[]}}));
await writeFile(join(dir,".nojekyll"),"");
