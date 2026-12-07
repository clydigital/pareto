import test from "node:test";import assert from "node:assert/strict";import {splitAttention,attentionDesk,readAttentionArchive,storyJourneys,calendarPreparation} from "../web/attention-findings.js";import {readReportIndex} from "../web/research-report-index.js";
const now=Date.parse("2026-12-06T04:30:00Z"),f={eventKey:"leadership:chips:2026-12-04",title:"Synthetic leadership test",views:["DIVERGENCES","CHANGES"],kind:"MATERIAL_CHANGE",evidence:"RETAINED_REVIEW",materiality:"HIGH",lenses:["CAPITAL_COMPETITION"],assets:["SMH","QQQ"],sourceMarkers:["BRI-prior"],sourceLinks:["https://example.com/release"],sourceDate:"2026-12-04",asOf:"2026-12-06T04:00:00Z",reviewBy:"2026-12-08T00:00:00Z",prior:"Prior leadership",observation:"Dated synthetic observation",implication:"Research hypothesis",countercase:"Alternative",nextTest:"Next close",limitations:"Synthetic",priorReference:"BRI-prior",relationshipId:"chips"};
const body=(rows:any[])=>"Full source-dated report\n\nPARETO_ATTENTION_V1\n"+JSON.stringify({version:1,findings:rows});
const r=(rows:any[],marker="BRI-fixture")=>readReportIndex([{lane:"INVESTIGATION",marker,report_day:"2026-12-06",status:"PARTIAL",title:"Fixture",summary:"Fixture",limitations:"Synthetic",body:body(rows)}],now,true)[0];
test("one source record appears in both views without duplicate attention allocation",()=>{const q=r([f]);assert.equal(q.body,"Full source-dated report");assert.equal(q.attention_validation,"VALID");const out=attentionDesk([q],now,"2026-12-04");assert.equal(out.total,1);assert.equal(out.byView.DIVERGENCES.length,1);assert.equal(out.byView.CHANGES.length,1);assert.equal(out.byView.SCREENER.length,0);});
test("unqualified technical setup rejected; research-only lead remains a lead",()=>{const x={...f,views:["SCREENER"],symbol:"NVDA",opportunityKind:"RECOVERY_TEST"};assert.equal(splitAttention(body([x]),now).validation,"INVALID");const q=r([{...x,opportunityKind:"RESEARCH_LEAD"}]);assert.equal(attentionDesk([q],now).byView.SCREENER[0].qualification,"RESEARCH_ONLY");});
test("current qualified technical record becomes due when session advances",()=>{const q=r([{...f,views:["SCREENER"],symbol:"SMH",opportunityKind:"RECOVERY_TEST",qualification:"RULES_EXECUTED",evidence:"SOURCE_CHECKED",session:"2026-12-04",conditions:["Ready band","Matched momentum"]}]);assert.equal(attentionDesk([q],now,"2026-12-04").byView.SCREENER[0].state,"DATED_RESEARCH");assert.equal(attentionDesk([q],now,"2026-12-07").byView.SCREENER[0].state,"REVIEW_DUE");});
test("same event same clock conflicts withheld, identical copies deduplicated, expiration retained",()=>{const q=r([f]);assert.equal(attentionDesk([q,r([f],"BRI-copy")],now).total,1);assert.equal(attentionDesk([q,r([{...f,observation:"Conflict"}],"BRI-conflict")],now).conflicts,1);assert.equal(attentionDesk([q],Date.parse("2026-12-09"),"2026-12-08").byView.CHANGES[0].state,"REVIEW_DUE");});
test("missing prior, future, private URLs and duplicate markers cannot admit",()=>{for(const x of [{...f,priorReference:""},{...f,asOf:"2026-12-07T00:00:00Z"},{...f,sourceLinks:["https://docs.google.com/document/d/private"]}])assert.equal(splitAttention(body([x]),now).validation,"INVALID");assert.equal(splitAttention(body([f,f]),now).validation,"INVALID");});

test("archived source excerpt survives report rotation without duplicate records or invented body",()=>{const x={version:1,reports:[{key:"report:BRI-fixture",marker:"BRI-fixture",lane:"INVESTIGATION",status:"PARTIAL",report_day:"2026-12-06",handoff:JSON.stringify({version:1,findings:[f]})}]};const archive=readAttentionArchive(x,now);assert.equal(archive.length,1);assert.equal(archive[0].attention_validation,"VALID");assert.equal(Object.hasOwn(archive[0],"body"),false);assert.equal(attentionDesk(archive,now).total,1);assert.equal(attentionDesk([r([f]),...archive],now).total,1);assert.equal(readAttentionArchive({...x,reports:[{...x.reports[0],key:"report:wrong"}]},now).length,0);});

const v={id:"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",storyId:"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",version:10,title:"Fixture Story",thesis:"Prior conditional thesis",asOf:"2026-11-02T00:00:00Z",status:"monitor"};
test("Story Journey exact version links and distinct dated reviews; no current thesis mutation",()=>{
 const linked={...f,priorReference:v.id},older={...linked,asOf:"2026-12-05T04:00:00Z"};
 const out=storyJourneys([v],[r([linked]),r([linked],"BRI-copy"),r([older],"BRI-older")],now);
 assert.equal(out.status,"CONNECTED_REVIEW_ONLY");assert.equal(out.linked,2);assert.equal(out.stories[0].storyId,v.storyId);
 assert.equal(out.stories[0].entries[0].baseline.id,v.id);assert.equal(out.stories[0].entries[0].reportMarkers.length,2);
 assert.equal(out.stories[0].entries[1].asOf,older.asOf);
 assert.equal(storyJourneys([v],[r([f])],now).linked,0);
 assert.equal(storyJourneys([],[r([linked])],now).unresolved,1);
 assert.equal(storyJourneys([{...v,asOf:"2026-12-06T04:20:00Z"}],[r([linked])],now).linked,0);
 assert.equal(storyJourneys([v],[r([linked]),r([{...linked,observation:"Conflict"}],"BRI-conflict")],now).conflicts,1);
 assert.equal(storyJourneys([v,{...v,thesis:"Conflicting version"}],[r([linked])],now).linked,0);
});

test("calendar preparation uses exact event and original report clocks, never invents actual reaction",()=>{
 const e={id:"us-fed-2026-12",title:"FOMC decision",scheduledAt:"2026-12-09T19:00:00.000Z",scheduleUrl:"https://example.com/fed"};
 const p={...f,eventKey:"calendar:"+e.id,priorReference:v.id,sourceLinks:[e.scheduleUrl]};
 const j=storyJourneys([v],[r([p])],now);
 const out=calendarPreparation(j,[e],now);
 assert.equal(out.length,1);assert.equal(out[0].state,"PRE_EVENT_RESEARCH");assert.equal(out[0].marker,"BRI-fixture");
 assert.equal(out[0].preparedAt,p.asOf);assert.equal(out[0].leadHours,87);assert.equal(out[0].actualReaction,"NOT_EVALUATED");
 const after=Date.parse("2026-12-10T01:00:00Z");
 assert.equal(calendarPreparation(j,[e],after)[0].state,"OUTCOME_REVIEW_REQUIRED");
 assert.equal(calendarPreparation(j,[{...e,id:"different"}],now).length,0);
 assert.equal(calendarPreparation(j,[{...e,scheduleUrl:"https://example.com/other"}],now).length,0);
 assert.equal(calendarPreparation(j,[{...e,timeMode:"date_only"}],now).length,0);
 assert.equal(calendarPreparation(j,[{...e,scheduledAt:"2026-12-05T19:00:00Z"}],after).length,0);
 assert.equal(calendarPreparation(j,[e,{...e,scheduledAt:"2026-12-10T19:00:00Z"}],now).length,0);
});
