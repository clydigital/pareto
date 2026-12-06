"""Public RSS metadata only. No captions, cookies, keys, private inputs or trades."""
import json, re, sys, unittest
from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

ROSTER = (
 ("StockedUp", "StockedUp", None),
 ("Wall Street Truth Bombs", "wstruthbombs", "UCTK_cv-y88CScoudcXnS1Ew"),
 ("FXEvolution", "fxevolutionvideo", "UCvJZEG5x-DVYZKTz--pS39w"),
 ("TraderNick", "TraderNick", "UCPCPE5MoI7DS1WiVB_-mzNw"),
 ("MeetKevin", "MeetKevin", "UCUvvj5lwue7PspotMDjk5UA"),
 ("ClearValueTax", "ClearValueTax", None),
)
ID = re.compile(r"UC[A-Za-z0-9_-]{22}\Z")
VID = re.compile(r"[A-Za-z0-9_-]{11}\Z")
NS = {"a":"http://www.w3.org/2005/Atom", "yt":"http://www.youtube.com/xml/schemas/2015"}
def get(url, limit):
    with urlopen(Request(url, headers={"User-Agent":"Pareto public feed reader/1.0", "Accept":"application/atom+xml,text/html"}), timeout=12) as r:
        if not r.geturl().startswith("https://www.youtube.com/"):
            raise ValueError("Unexpected source")
        b=r.read(limit+1)
        if len(b)>limit: raise ValueError("Response bound")
        return b
class ChannelMeta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids=set()
    def handle_starttag(self, tag, attrs):
        d=dict(attrs)
        if tag=="meta" and d.get("itemprop")=="channelId" and ID.fullmatch(d.get("content","")):
            self.ids.add(d["content"])
        if tag=="link" and d.get("rel")=="canonical":
            match=re.fullmatch(r"https://www.youtube.com/channel/(UC[A-Za-z0-9_-]{22})/?",d.get("href",""))
            if match: self.ids.add(match[1])
def resolve_channel(handle):
    p=ChannelMeta()
    p.feed(get("https://www.youtube.com/@"+handle, 4_000_000).decode("utf-8",errors="strict"))
    if len(p.ids)!=1: raise ValueError("Channel ID unavailable or ambiguous")
    return next(iter(p.ids))
def parse_stamp(s):
    t=datetime.fromisoformat(s.replace("Z","+00:00"))
    if t.tzinfo is None: raise ValueError("Undated timezone")
    return t.astimezone(timezone.utc)
def parse_feed(raw, channel, name, now):
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper(): raise ValueError("Unexpected XML declaration")
    root=ET.fromstring(raw)
    if root.tag!="{"+NS["a"]+"}feed" or root.findtext("yt:channelId",namespaces=NS)!=channel: raise ValueError("Wrong feed")
    seen={}
    for e in root.findall("a:entry",NS)[:25]:
        v=e.findtext("yt:videoId",namespaces=NS) or ""
        c=e.findtext("yt:channelId",namespaces=NS)
        title=" ".join((e.findtext("a:title",namespaces=NS) or "").split())[:200]
        p=parse_stamp(e.findtext("a:published",namespaces=NS) or "")
        if not VID.fullmatch(v) or c!=channel or not title or p>now: raise ValueError("Invalid entry identity or clock")
        if p<now-timedelta(days=7): continue
        row={"videoId":v,"channelId":channel,"publisher":name,"title":title,"publishedAt":p.isoformat(),"url":"https://www.youtube.com/watch?v="+v,"state":"METADATA_ONLY"}
        if v in seen and seen[v]!=row: raise ValueError("Conflicting duplicate")
        seen[v]=row
    return sorted(seen.values(),key=lambda x:x["publishedAt"],reverse=True)
def collect_one(item, now):
    name,handle,pinned=item
    try:
        channel=pinned or resolve_channel(handle)
        rows=parse_feed(get("https://www.youtube.com/feeds/videos.xml?channel_id="+channel,500_000),channel,name,now)
        return {"publisher":name,"channelId":channel,"state":"READABLE","videos":rows}
    except Exception as e:
        return {"publisher":name,"channelId":pinned,"state":"UNAVAILABLE","reason":type(e).__name__,"videos":[]}
def main():
    now=datetime.now(timezone.utc)
    with ThreadPoolExecutor(max_workers=3) as pool:
        channels=list(pool.map(lambda x:collect_one(x,now),ROSTER))
    # A failed read is not "no new uploads". No consumption/review claim.
    receipt={"version":1,"checkedAt":now.isoformat(),"state":"DISCOVERY_ONLY","channels":channels}
    with open("creator-discovery.json","w",encoding="utf-8") as f: json.dump(receipt,f,ensure_ascii=True,separators=(",",":"))
    print("PARETO_CREATOR_DISCOVERY_V1 "+json.dumps(receipt,ensure_ascii=True,separators=(",",":")))
    if not any(c["state"]=="READABLE" for c in channels):
        print("::warning::All creator RSS feeds unavailable; retain existing reviews and use authorized discovery fallback.")
class Tests(unittest.TestCase):
    def test_parse(self):
        cid=ROSTER[1][2];now=datetime(2026,12,7,tzinfo=timezone.utc)
        xml=f'<feed xmlns="{NS["a"]}" xmlns:yt="{NS["yt"]}"><yt:channelId>{cid}</yt:channelId><entry><yt:videoId>abcdefghijk</yt:videoId><yt:channelId>{cid}</yt:channelId><title>Test &amp; proof</title><published>2026-12-06T10:00:00Z</published></entry></feed>'.encode()
        rows=parse_feed(xml,cid,"Wall Street Truth Bombs",now)
        self.assertEqual(len(rows),1);self.assertEqual(rows[0]["state"],"METADATA_ONLY")
        self.assertEqual(rows[0]["title"],"Test & proof")
        with self.assertRaises(ValueError):parse_feed(xml,ROSTER[2][2],"FXEvolution",now)
        with self.assertRaises(ValueError):parse_feed(xml,cid,"Wall Street Truth Bombs",now-timedelta(days=2))
        with self.assertRaises(ValueError):parse_feed(b'<!DOCTYPE feed>'+xml,cid,"Wall Street Truth Bombs",now)
    def test_channel_meta(self):
        p=ChannelMeta();p.feed('<meta itemprop="channelId" content="'+ROSTER[1][2]+'">');self.assertEqual(p.ids,{ROSTER[1][2]})
if __name__=="__main__":
    if "--test" in sys.argv: unittest.main(argv=[sys.argv[0]])
    else: main()
