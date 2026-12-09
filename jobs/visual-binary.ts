import {archiveApprovedVisuals} from "../collectors/visual-binary.ts";
if(process.env.PARETO_VISUAL_DOWNLOAD_APPROVED!=="yes"||!process.env.PARETO_VISUAL_APPROVALS||!process.env.PARETO_VISUAL_DRIVE_OAUTH){
 console.log("PARETO_VISUAL_BINARY DISABLED_OR_AUTH_MISSING");
}else{
 try{
 const r=await archiveApprovedVisuals(JSON.parse(process.env.PARETO_VISUAL_APPROVALS),JSON.parse(process.env.PARETO_VISUAL_DRIVE_OAUTH),fetch,new Date());
 console.log("PARETO_VISUAL_BINARY "+JSON.stringify(r));
 }catch{console.log("PARETO_VISUAL_BINARY FAILED_CLOSED");process.exitCode=1;}
}
