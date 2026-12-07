import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const build=readFileSync(new URL("../jobs/build-public-preview.ts",import.meta.url),"utf8");
const src=app.slice(app.indexOf("function creatorBanner("),app.indexOf("function intelCard("));
const context=vm.createContext({esc:(x:unknown)=>String(x).replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;")});
vm.runInContext(src,context);
test("all admitted creators use exact source video thumbnail, no transcript or auth dependency",()=>{
 for(const publisher of ["StockedUp","Wall Street Truth Bombs","FXEvolution","TraderNick","MeetKevin","ClearValueTax","Traders Reality"]){
  const record={kind:"CREATOR",publisher,id:"bb-youtube-QoZXYt4Cj64",url:"https://www.youtube.com/watch?v=QoZXYt4Cj64"};
  const s=vm.runInContext("creatorBanner("+JSON.stringify(record)+")",context);
  assert.match(s,/https:\/\/i\.ytimg\.com\/vi\/QoZXYt4Cj64\/hqdefault\.jpg/);
  assert.match(s,/loading="lazy"/);assert.match(s,/referrerpolicy="no-referrer"/);
  assert.ok(s.includes(publisher));
 }
});
test("noncreator and inconsistent or malformed identity do not create remote image requests",()=>{
 for(const r of [{kind:"EVENT",id:"bb-youtube-QoZXYt4Cj64",url:"https://www.youtube.com/watch?v=QoZXYt4Cj64"},{kind:"CREATOR",id:"bb-youtube-QoZXYt4Cj64",url:"https://bad.example"},{kind:"CREATOR",id:'bb-youtube-"><script',url:"https://www.youtube.com/"}]){
  assert.equal(vm.runInContext("creatorBanner("+JSON.stringify(r)+")",context),"");
 }
});
test("render includes creator banners and restrictive thumbnail origin",()=>{
 assert.doesNotThrow(()=>new vm.Script(app));assert.match(app,/\+creatorBanner\(r\)\+/);
 assert.match(build,/img-src 'self' https:\/\/i\.ytimg\.com https:\/\/yt3\.ggpht\.com;/);
});
