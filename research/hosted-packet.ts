import {qualifyOpportunities} from "./opportunity-qualification.ts";
import {compareThesisLedger} from "./thesis-change.ts";
import {reviewRelationships} from "./relationship-registry.ts";
import {readIntelligence} from "../core/fundamentals-intelligence.ts";
import {preparePacket} from "./prepare-packet.ts";
import {packetHash,packetAudit} from "./brain-contract.ts";
import type {readModel} from "../web/read-model.ts";
export function prepareHostedPacket(snapshot:ReturnType<typeof readModel>,context:unknown,now:Date){
 const c=context&&typeof context==="object"&&!Array.isArray(context)?context as Record<string,unknown>:{};
 const raw=Array.isArray(c.creators)?c.creators.slice(0,150):[];
 const imported=readIntelligence({version:1,records:raw},now);
 const records=[...snapshot.intelligence.records,...imported.records].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 const p=preparePacket({...snapshot,intelligence:{...snapshot.intelligence,records}}, "DOSSIER",now,c.versions);
 const relationshipReview=reviewRelationships(snapshot.radar,now);
 const thesisChangeReview=compareThesisLedger(c.versions,now);
 const opportunityReview=qualifyOpportunities(snapshot.rows,snapshot.radar,now);
 return {packet:p,hash:packetHash(p),audit:packetAudit(p),relationshipReview,thesisChangeReview,opportunityReview};
}
