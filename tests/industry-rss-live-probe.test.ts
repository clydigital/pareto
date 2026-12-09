import test from "node:test";
import {execFileSync} from "node:child_process";
// Explicit diagnostic PR only. Ordinary CI and scheduled collection never fetch
// live sources during unit tests. The probe emits only technical metadata.
test("live RSS endpoint diagnostic",{skip:process.env.GITHUB_ACTIONS!=="true"||!["industry-rss-validation","feature/ap-ai-context-20261210"].includes(process.env.GITHUB_HEAD_REF??""),timeout:150000},()=>{
 const out=execFileSync(process.execPath,["--experimental-strip-types","jobs/industry-rss-probe.ts"],{encoding:"utf8",timeout:140000,env:{...process.env,...(process.env.GITHUB_HEAD_REF==="feature/ap-ai-context-20261210"?{PARETO_RSS_PROBE_AP_ONLY:"yes"}:{})}});
 process.stdout.write(out);
});
