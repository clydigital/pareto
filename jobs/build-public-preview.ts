import {mkdir,copyFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {readModel} from "../web/read-model.ts";
// No data paths, provider calls or process.env credentials. Build only a blank
// read model to demonstrate page structure on a public static host.
const dir="dist-preview";await mkdir(join(dir,"api"),{recursive:true});
for(const name of ["style.css","app.js","hosted-config.js","hosted-auth.js"])await copyFile(join("web",name),join(dir,name));
const {readFile}=await import("node:fs/promises");
let html=(await readFile("web/index.html","utf8")).replace('href="/style.css"','href="./style.css"').replace('src="/app.js"','src="./app.js"').replace("Private local reader","Public empty-state preview").replace("Local reader</span>","Public preview</span>");
html=html.replace('<meta charset="utf-8">',"<meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' https://qdtlrfgxpsnxajiptrno.supabase.co; object-src 'none'; base-uri 'none'; form-action 'none'\"><meta name=\"referrer\" content=\"no-referrer\">").replace('<span id="mode" class="tag">Public preview</span>', '<span id="mode" class="tag">Public preview</span><button class="button" id="auth-open">Sign in</button>').replace('<script type="module" src="./app.js"></script>',"<dialog id=\"auth-dialog\"><form id=\"auth-form\"><div class=\"detail-head\"><h2>Private research sign-in</h2><button type=\"button\" class=\"button\" id=\"auth-close\">Close</button></div><p>Use the approved existing Supabase account. This page cannot create accounts.</p><label class=\"tool-field\">Email<input id=\"auth-email\" type=\"email\" autocomplete=\"username\" required></label><label class=\"tool-field\">Password<input id=\"auth-password\" type=\"password\" autocomplete=\"current-password\" required></label><button class=\"button\" id=\"auth-submit\" type=\"submit\">Sign in</button><p id=\"auth-status\" aria-live=\"polite\"></p></form></dialog><script type=\"module\" src=\"./hosted-auth.js\"></script><script type=\"module\" src=\"./app.js\"></script>");
const js=(await readFile(join(dir,"app.js"),"utf8")).replace('fetch("/api/snapshot"','fetch("./api/snapshot.json"').replace("Local source-dated reader · ","Public empty-state preview · ");
await writeFile(join(dir,"index.html"),html);await writeFile(join(dir,"app.js"),js);
const snapshot=readModel({},new Date());
await writeFile(join(dir,"api/snapshot.json"),JSON.stringify({...snapshot,official:{positioning:[],changes:[],receipt:{}},refreshReceipt:{},xWire:{status:"UNAVAILABLE",posts:[],attempts:[]}}));
await writeFile(join(dir,".nojekyll"),"");
