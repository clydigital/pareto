/** Resolve existing Bluebelly naming without logging secret values. */
export function twelveKey(env:NodeJS.ProcessEnv=process.env){
 const a=env.TWELVE_DATA_API_KEY?.trim(),b=env.TWELVEDATA_API_KEY?.trim();
 if(a&&b&&a!==b)throw Error("Conflicting Twelve Data credential aliases");
 return a||b||"";
}
export function credentialStatus(env:NodeJS.ProcessEnv=process.env){
 let twelve:"PRESENT"|"MISSING"|"CONFLICT"="MISSING";
 try{if(twelveKey(env))twelve="PRESENT";}catch{twelve="CONFLICT";}
 return {twelveData:twelve,fmp:env.FMP_API_KEY?.trim()?"PRESENT":"MISSING"};
}
