import {expectedCompletedUsWeekdaySessionDay} from "./bluebelly-daily-report-session.ts";
export function expectedHomeEtfSession(now:Date):string|null{
 // Allow 15 minutes after the scheduled close for daily-history publication.
 return expectedCompletedUsWeekdaySessionDay(new Date(now.getTime()-15*60000));
}
/** Ask through the next calendar date to accommodate an exclusive provider
 * end boundary; the admission ceiling stays the completed session. */
export function nasdaqCompletedHistoryBounds(now:Date,historyDays:number){
 const expected=expectedHomeEtfSession(now);
 if(!expected)throw Error("US session unavailable");
 const through=Date.parse(expected+"T00:00:00Z")/1000;
 return {start:new Date((through-historyDays*86400)*1000),end:new Date((through+86400)*1000),through};
}
