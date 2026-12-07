import {calculateEmaBand} from "./ema-sd-levels.ts";
import {QUANT_PROTOCOL} from "./quant-readiness.ts";

// Numerical measurement only. The sole scheduled protocol owner must first
// independently establish the full canonical seed, exact adjustment basis,
// corporate-action parity, regular-session calendar and actual record clock.
// A match here does not constitute qualified coverage, a ledger entry,
// a prospective observation or a trade instruction.
export function measureFrozenReentry(closes:readonly number[]){
 if(closes.length<1002||closes.some(v=>!Number.isFinite(v)||v<=0))return null;
 const previous=closes.slice(0,-1),prior50=calculateEmaBand(previous,50,1),
  current50=calculateEmaBand(closes,50,1),prior200=calculateEmaBand(previous,200,0);
 if(prior50?.status!=="READY"||current50?.status!=="READY"||prior200?.status!=="READY")return null;
 const prior=previous.at(-1)!,current=closes.at(-1)!;
 const matchesFrozenRule=prior<prior50.lower&&current>=current50.lower&&current<=current50.upper;
 return {protocol:QUANT_PROTOCOL,measurementOnly:true as const,matchesFrozenRule,
  priorRegime:prior>prior200.ema?"ABOVE" as const:"AT_OR_BELOW" as const,
  prior:{close:prior,ema50:prior50.ema,lower50:prior50.lower,ema200:prior200.ema},
  current:{close:current,ema50:current50.ema,lower50:current50.lower,upper50:current50.upper},
  seedSamples:closes.length};
}

// Input consists of exactly horizon scheduled regular-session bars, from
// next-session actual open through signal+h close, in a verified common basis.
// The caller must establish dates, source continuity and event inclusion first.
export function measureFrozenOutcome(horizon:number,bars:readonly {open:number;high:number;low:number;close:number}[]){
 if(![5,20,60].includes(horizon)||bars.length!==horizon||
  bars.some(b=>![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)||
   b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))return null;
 const entry=bars[0].open,exit=bars.at(-1)!.close,minimumLow=Math.min(...bars.map(b=>b.low));
 return {protocol:QUANT_PROTOCOL,measurementOnly:true as const,horizon,entry,exit,minimumLow,
  netReturnPct:100*(exit/entry-1)-0.10,adversePct:Math.min(0,100*(minimumLow/entry-1))};
}
