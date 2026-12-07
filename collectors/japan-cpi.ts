import {boundedText,type Observation} from "./official-sources.ts";
export const JAPAN_CPI_URL="https://www.stat.go.jp/data/cpi/sokuhou/tsuki/index-z.html";
// The nationwide headline release has an explicit reference month, release
// date, index base and year-on-year headline before separate core measures.
// Do not infer inflation from the index or mix Tokyo and national data.
export function parseJapanCpi(html:string,now:Date):Observation[]{
 if(typeof html!=="string"||html.length>500000||!Number.isFinite(+now))throw Error("Invalid Japan CPI response");
 const t=html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;|&#xA0;/gi," ").normalize("NFKC").replace(/\s+/g," ").trim();
 const headers=[...t.matchAll(/2025年基準\s*消費者物価指数\s*全国\s*(\d{4})年\s*(?:\(令和\d+年\)\s*)?(\d{1,2})月分\s*\((\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日公表\)/g)];
 if(headers.length!==1)throw Error("Expected one dated national 2025-base CPI release");
 const h=headers[0],iso=(y:string,m:string,d:string)=>y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0");
 const period=iso(h[1],h[2],"1"),release=iso(h[3],h[4],h[5]);
 const valid=(d:string)=>Number.isFinite(Date.parse(d))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
 const firstNext=new Date(Date.UTC(Number(h[1]),Number(h[2]),1)).toISOString().slice(0,10);
 const jstDate=new Date(+now+9*3600000).toISOString().slice(0,10);
 if(!valid(period)||!valid(release)||release<firstNext||release>jstDate||Date.parse(release)-Date.parse(firstNext)>62*86400000)throw Error("Invalid CPI reference/release dates");
 const block=t.slice(h.index!+h[0].length,h.index!+h[0].length+1200);
 const m=block.match(/\(1\)\s*総合指数は2025年を100として\s*(\d+(?:\.\d+)?)\s*前年同月比は\s*(\d+(?:\.\d+)?)\s*%\s*の\s*(上昇|下落)/);
 if(!m)throw Error("Headline national CPI YoY not found");
 const index=Number(m[1]),value=Number(m[2])*(m[3]==="下落"?-1:1);
 if(!Number.isFinite(value)||Math.abs(value)>30||index<=0||index>1000)throw Error("Invalid headline CPI value");
 return [{id:"JP_CPI_YOY",date:period,value,unit:"percent",source:"Statistics Bureau of Japan nationwide all-items CPI (2025 base; released "+release+")",url:JAPAN_CPI_URL,publishedAt:now.toISOString(),timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"}];
}
export async function fetchJapanCpi(transport:typeof fetch,now:Date){
 return parseJapanCpi(await boundedText(new URL(JAPAN_CPI_URL),transport,{accept:"text/html"},500000),now);
}
