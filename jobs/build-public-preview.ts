import {mkdir,copyFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {readModel} from "../web/read-model.ts";
// No data paths, provider calls or process.env credentials. Build only a blank
// read model to demonstrate page structure on a public static host.
const dir="dist-preview";await mkdir(join(dir,"api"),{recursive:true});
for(const name of ["style.css","app.js"])await copyFile(join("web",name),join(dir,name));
const {readFile}=await import("node:fs/promises");
const html=(await readFile("web/index.html","utf8")).replace('href="/style.css"','href="./style.css"').replace('src="/app.js"','src="./app.js"').replace("Private local reader","Public empty-state preview").replace("Local reader</span>","Public preview</span>");
const js=(await readFile(join(dir,"app.js"),"utf8")).replace('fetch("/api/snapshot"','fetch("./api/snapshot.json"').replace("Local source-dated reader · ","Public empty-state preview · ");
await writeFile(join(dir,"index.html"),html);await writeFile(join(dir,"app.js"),js);
const snapshot=readModel({},new Date());
await writeFile(join(dir,"api/snapshot.json"),JSON.stringify({...snapshot,official:{positioning:[],changes:[],receipt:{}},refreshReceipt:{},xWire:{status:"UNAVAILABLE",posts:[],attempts:[]}}));
await writeFile(join(dir,".nojekyll"),"");
