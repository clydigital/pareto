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

/** No provider call or quota reservation unless the existing explicit opt-in and credential configuration both pass. */
export function marketActivation(env:NodeJS.ProcessEnv=process.env){
 const credential=credentialStatus(env).twelveData;
 const requested=env.PARETO_MARKET_APPROVED==="yes";
 const scheduledOptIn=env.PARETO_AUTO_MARKET==="yes";
 const status=credential==="CONFLICT"?"CREDENTIAL_CONFLICT":credential==="MISSING"?"NO_CREDENTIAL":!requested?"NOT_APPROVED":"CONFIGURED";
 return {credential,requested,scheduledOptIn,eligible:requested&&credential==="PRESENT",status,providerEntitlement:"UNVERIFIED",providerRequests:0} as const;
}

/** Massive is independent from Twelve Data. The same existing market lease
 * bounds the invocation, but a missing Twelve credential never blocks bulk. */
export function bulkMarketActivation(env:NodeJS.ProcessEnv=process.env){
 const requested=env.PARETO_MARKET_APPROVED==="yes"&&env.PARETO_BULK_MARKET==="yes";
 const configured=!!env.MASSIVE_API_KEY?.trim();
 return {requested,configured,eligible:requested&&configured,status:!requested?"NOT_APPROVED":configured?"CONFIGURED":"NO_CREDENTIAL",providerRequests:0} as const;
}
