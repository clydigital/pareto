import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
const profiles=app.slice(app.indexOf("const creatorProfiles="),app.indexOf("// Use the original video's own thumbnail"));
const dates=app.slice(app.indexOf("function creatorPublicationDay("),app.indexOf("function creatorPage("));
const ctx=vm.createContext({esc:(x:unknown)=>String(x).replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;"),btn:(label:string,_attr:string,value:string)=>label+" "+value});
vm.runInContext(profiles+"\n"+dates,ctx);
test("all seven creator avatars are source-linked, identity-matched and have fallback",()=>{
 for(const publisher of ["StockedUp","Wall Street Truth Bombs","FXEvolution","TraderNick","MeetKevin","ClearValueTax","Traders Reality"]){
  const r={kind:"CREATOR",publisher};
  const s=vm.runInContext("creatorHead("+JSON.stringify(r)+")",ctx);
  assert.match(s,/creator-avatar-fallback/);
  assert.match(s,/profile picture/);
  assert.match(s,publisher==="Traders Reality"?/traders-reality\.jpg/:/https:\/\/yt3\.ggpht\.com\//);
  assert.ok(s.includes(publisher));
 }
 assert.equal(vm.runInContext('creatorHead({kind:"CREATOR",publisher:"constructor"})',ctx),"");
 assert.equal(vm.runInContext('creatorHead({kind:"EVENT",publisher:"MeetKevin"})',ctx),"");
});
test("publication day uses MYT and archives older days rather than retrieval day",()=>{
 const records=[{id:"a",publishedAt:"2026-12-06T16:01:00Z",retrievedAt:"2026-12-07"},{id:"b",publishedAt:"2026-12-06T15:59:00Z",retrievedAt:"2026-12-07"},{id:"c",publishedAt:"2026-12-06T18:00:00Z"},{id:"bad",publishedAt:"invalid"},{id:"future",publishedAt:"2026-12-08T00:00:00Z"}];
 const now=Date.parse("2026-12-07T08:00:00Z");
 const p=vm.runInContext("creatorDayPage("+JSON.stringify(records)+",null,"+now+")",ctx);
 assert.equal(p.day,"2026-12-07");assert.equal(p.rows.map((r:{id:string})=>r.id).join(","),"c,a");assert.equal(p.total,3);
 assert.equal(p.days.join(","),"2026-12-07,2026-12-06");
 const older=vm.runInContext("creatorDayPage("+JSON.stringify(records)+",'2026-12-06',"+now+")",ctx);
 assert.equal(older.rows[0].id,"b");assert.equal(older.index,1);
 const nav=vm.runInContext("creatorDayPager(creatorDayPage("+JSON.stringify(records)+",null,"+now+"))",ctx);
 assert.match(nav,/Older 2026-12-06/);assert.match(nav,/Publication day · MYT/);
});
test("all creator views parse and filter changes reset the chosen publication day",()=>{
 assert.doesNotThrow(()=>new vm.Script(app));assert.match(app,/creatorName=d\.creatorname;creatorDay=null/);assert.match(app,/creatorView=d\.creatorview;creatorDay=null/);
 assert.match(app,/fresh\.archive\.map/);
});
