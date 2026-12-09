import {createHash} from "node:crypto";
const MAX=4,HOUR=3600000;
export type BodyVisual={candidateId:string;url:string;alt:string;caption:string;observedAt:string;scope:"RSS_BODY";status:"UNVERIFIED_LINK"};
const entities=(s:string)=>s.replace(/&(?:amp|lt|gt|quot|apos|nbsp);/gi,x=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'","&nbsp;":" "})[x.toLowerCase()]??x);
const plain=(s:string)=>entities(s.replace(/<[^>]*>/g," ")).replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,200);
const attr=(tag:string,key:string)=>entities(tag.match(new RegExp("(?:^|\\s)"+key+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i"))?.slice(1).find(x=>x!==undefined)??"");
function imageUrl(raw:unknown,articleUrl:string){
 if(typeof raw!=="string"||!raw.trim()||raw.length>900)return null;
 try{
  const u=new URL(raw,articleUrl);
  if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes(".")||/^(?:\d+\.){3}\d+$/.test(u.hostname)||/[:\[\]]/.test(u.hostname)||/\.(?:localhost|local|internal|test|invalid|example)$/.test(u.hostname)||/\.(?:svg|ico)(?:$|\/)/i.test(u.pathname))return null;
  // No signed/private links or arbitrary query payloads. Metadata only, never fetched here.
  for(const k of [...u.searchParams.keys()]){if(/^utm_|^(fbclid|gclid)$/i.test(k))u.searchParams.delete(k);else if(!/^(?:w|h|width|height|quality|q|format|fit|resize|dpr|auto)$/i.test(k)||!/^[a-z0-9_,.-]{1,40}$/i.test(u.searchParams.get(k)??""))return null;}
  u.hash="";return u.toString().length<=900?u.toString():null;
 }catch{return null;}
}
const candidateId=(url:string)=>"VLINK-"+createHash("sha256").update(url).digest("hex").slice(0,32);
const decorative=/(?:^|[\s/_-])(?:logo|avatar|icon|tracking|pixel|spacer|advertisement|advert|banner|sponsor|social|subscribe|newsletter|placeholder)(?:[\s/_.-]|$)/i;
export function bodyVisualCandidates(html:string,articleUrl:string,now:Date):BodyVisual[]{
 if(!html||html.length>500000)return [];
 const cleaned=html.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style|noscript|header|footer|nav|aside)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const out:BodyVisual[]=[],seen=new Set<string>();
 const add=(tag:string,caption:string,inFigure:boolean)=>{
  const alt=plain(attr(tag,"alt")),klass=attr(tag,"class")+" "+attr(tag,"id");
  const raw=attr(tag,"data-original")||attr(tag,"data-src")||attr(tag,"src");
  const width=Number(attr(tag,"width")),height=Number(attr(tag,"height"));
  if((width>0&&width<120)||(height>0&&height<80)||decorative.test(raw+" "+alt+" "+klass)||(!inFigure&&alt.length<8))return;
  const url=imageUrl(raw,articleUrl);
  if(!url||seen.has(url)||out.length>=MAX)return;
  seen.add(url);out.push({candidateId:candidateId(url),url,alt,caption:plain(caption),observedAt:now.toISOString(),scope:"RSS_BODY",status:"UNVERIFIED_LINK"});
 };
 for(const match of cleaned.matchAll(/<figure\b[^>]*>[\s\S]*?<\/figure\s*>|<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)){
  if(out.length>=MAX)break;
  const block=match[0];
  if(/^<figure\b/i.test(block)){
   const caption=block.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption\s*>/i)?.[1]??"";
   for(const m of block.matchAll(/<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi))add(m[0],caption,true);
  }else add(block,"",false);
 }
 return out;
}
export function retainBodyVisuals(value:unknown,articleUrl:string,now:Date):BodyVisual[]{
 if(!Array.isArray(value))return [];
 const out:BodyVisual[]=[],seen=new Set<string>();
 for(const v of value.slice(0,MAX)){
  const url=imageUrl(v?.url,articleUrl),at=Date.parse(v?.observedAt);
  if(!url||url!==v.url||v.candidateId!==candidateId(url)||v.scope!=="RSS_BODY"||v.status!=="UNVERIFIED_LINK"||!Number.isFinite(at)||at>+now||+now-at>72*HOUR||seen.has(url)||typeof v.alt!=="string"||typeof v.caption!=="string")continue;
  seen.add(url);out.push({candidateId:v.candidateId,url,alt:plain(v.alt),caption:plain(v.caption),observedAt:new Date(at).toISOString(),scope:"RSS_BODY",status:"UNVERIFIED_LINK"});
 }
 return out;
}
