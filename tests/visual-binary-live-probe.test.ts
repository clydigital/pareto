import test from "node:test";
import {fetchVisual} from "../collectors/visual-binary.ts";
test("live original-image binary diagnostic",{skip:process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_HEAD_REF!=="feat/private-visual-binary"},async()=>{
 for(const [label,url] of [["X_HOST","https://pbs.twimg.com/media/G6Y1DnWaAAE_0p5.jpg"],["BLUEKURTIC_HOST","https://bluekurtic.com/wp-content/uploads/2026/08/Screenshot-2026-08-09-at-8.50.30-AM-300x190.png"]]){
  try{const r=await fetchVisual(url,fetch);console.log("PARETO_VISUAL_PROBE "+label+" OK "+r.mime+" "+r.bytes.length+" bytes");}
  catch(e){console.log("PARETO_VISUAL_PROBE "+label+" "+(e instanceof Error&&/^(HTTP_\d+|MIME_OR_SIZE|SIZE_LIMIT|INVALID_IMAGE_BYTES|UNAPPROVED_URL)$/.test(e.message)?e.message:"NETWORK_OR_TIMEOUT"));}
 }
});
