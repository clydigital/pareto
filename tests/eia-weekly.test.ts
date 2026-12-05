import test from "node:test";import assert from "node:assert/strict";
import {parseWeeklyPetroleum,petroleumSpecs} from "../collectors/eia-weekly.ts";
import {parseMalaysiaMacro} from "../collectors/malaysia-macro.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {macroConditions} from "../core/macro-conditions.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
const now=new Date("2026-12-06T00:00:00Z");
const csv=(rows:string[][])=>rows.map(r=>r.map(x=>'"'+x+'"').join(",")).join("\n");
const rows=[
 ["STUB_1","11/27/26","11/20/26","Difference","Percent Change","11/28/25","Difference","Percent Change"],
 ["Commercial (Excluding SPR)","422.194","418.906","3.287","0.800","427.503","-5.310","-1.200"],
 ["Strategic Petroleum Reserve (SPR)","270.458","273.465","-3.007","-1.100","411.674","-141.216","-34.300"],
 ["Total Motor Gasoline","218.820","217.682","1.138","0.500","214.422","4.398","2.100"],
 ["Distillate Fuel Oil","106.809","105.616","1.193","1.100","114.286","-7.477","-6.500"],
 ["STUB_1","STUB_2","11/27/26","11/20/26","Difference","11/28/25","Difference","11/27/26","11/28/25","Percent Change","11/27/26","11/28/25","Percent Change"],
 ...[["Crude Oil Supply","(1)     Domestic Production","14,088","14,065"],["Crude Oil Supply","(8) Imports","5,704","6,250"],["Crude Oil Supply","(12) Exports","3,722","3,269"],["Crude Oil Supply","(17) Crude Oil Input to Refineries","17,405","17,346"],["Products Supplied","(30) Total","21,372","21,239"]].map(r=>[...r,"23","13,815","273","20,686","20,339","1.7","20,676","20,357","1.6"])
];
test("weekly EIA balance sheet preserves units, period and published stock change",()=>{
 const observations=parseWeeklyPetroleum(csv(rows),now);
 assert.equal(observations.filter(r=>r.date==="2026-11-27").length,petroleumSpecs.length);
 const latest=(id:string)=>observations.find(r=>r.id===id&&r.date==="2026-11-27");
 assert.equal(latest("EIA_CRUDE_STOCKS")?.value,422.194);
 assert.equal(latest("EIA_CRUDE_STOCK_CHANGE")?.value,3.287);
 assert.equal(latest("EIA_CRUDE_PRODUCTION")?.value,14088);
 assert.equal(latest("EIA_PRODUCT_SUPPLIED_4W")?.value,20686);
 assert.throws(()=>parseWeeklyPetroleum(csv(rows.filter(r=>r[0]!=="Commercial (Excluding SPR)")),now));
 assert.throws(()=>parseWeeklyPetroleum(csv(rows),new Date("2026-11-26")));
 const cache={version:1,entries:{"eia-weekly":cacheEntry(observations,now)}};
 const official=mergeOfficial({},{},{},cache,now);
 assert.equal(macroConditions(official.macro,now).metrics.find(m=>m.id==="EIA_CRUDE_STOCK_CHANGE")?.value,3.287);
});
test("DOSM labour values retain official monthly date and thousand-person scale",()=>{
 const rows=parseMalaysiaMacro("labour",[{date:"2026-09-01",u_rate:2.9,p_rate:71,lf_employed:16889.5}],now);
 assert.equal(rows.find(r=>r.id==="MY_EMPLOYED")?.value,16889.5);
 assert.equal(rows.find(r=>r.id==="MY_EMPLOYED")?.unit,"thousands");
 assert.equal(rows.find(r=>r.id==="MY_UNEMPLOYMENT")?.value,2.9);
});
