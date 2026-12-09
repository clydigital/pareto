"""Opt-in personal research collector. Never writes to production cache."""
import argparse
import datetime as dt
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "yahoo-secondary-yfinance"
BASIS = "provider_close_unverified"
DEFAULT = "SPY,QQQ,SMH,TSLA,TTWO,XYL,SMR,GRAB,NUKZ,NVDA,MSFT"
MAX_SYMBOLS = 20

def registry():
    # Reuse Pareto's registered identities and completed-session calendar.
    js = """
import {HISTORY_SYMBOLS} from './collectors/us-etf-history.ts';
import {expectedHomeEtfSession} from './core/bluebelly-home-etf-history.ts';
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from './core/bluebelly-us-equity-trading-calendar.ts';
const expected=expectedHomeEtfSession(new Date()),recent=[];
if(!expected)throw Error('No completed session');
for(let t=Date.parse(expected+'T00:00:00Z');recent.length<6;t-=86400000){
 const d=new Date(t).toISOString().slice(0,10);
 if(usEquitySessionCalendarBasis(d)!=='OFFICIAL_NYSE_2026_2028')throw Error('Calendar unavailable');
 if(scheduledUsEquityCloseHourET(d)!==null)recent.push(d);
}
console.log(JSON.stringify({symbols:HISTORY_SYMBOLS,expected,recent}));
"""
    return json.loads(subprocess.check_output(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", js],
        cwd=ROOT, text=True, timeout=15))

def validate_symbols(value, allowed):
    symbols = value.split(",")
    if not 1 <= len(symbols) <= MAX_SYMBOLS or len(set(symbols)) != len(symbols) or any(s not in allowed for s in symbols):
        raise ValueError("Invalid or excessive symbol selection")
    return symbols

def validate_rows(rows, expected, recent):
    result, seen = [], set()
    for row in rows:
        day = dt.date.fromisoformat(row["date"])
        if day.isoformat() != row["date"]:
            raise ValueError("Noncanonical date")
        if row["date"] > expected:
            continue
        if day.weekday() >= 5 or row["date"] in seen:
            raise ValueError("Duplicate or weekend bar")
        o,h,l,c,v = (float(row[k]) for k in ("open","high","low","close","volume"))
        if not all(map(math.isfinite, (o,h,l,c,v))) or min(o,h,l,c) <= 0 or v < 0 or l > min(o,c) or h < max(o,c):
            raise ValueError("Invalid OHLCV")
        seen.add(row["date"])
        result.append(dict(date=row["date"],open=o,high=h,low=l,close=c,volume=v))
    result.sort(key=lambda r:r["date"])
    if not result:
        raise ValueError("No completed bars")
    missing = [d for d in recent if d not in seen]
    status = "STALE" if result[-1]["date"] != expected else "GAPPED" if missing else "RECENT_SESSIONS_PRESENT"
    return result, status, missing

def acquire(symbol, years, expected, recent):
    import yfinance as yf
    ticker = yf.Ticker(symbol)
    frame = ticker.history(period=f"{years}y", interval="1d", prepost=False,
                           auto_adjust=False, back_adjust=False, repair=False,
                           actions=False, timeout=12, raise_errors=True)
    meta = ticker.get_history_metadata()
    if meta.get("symbol") != symbol or meta.get("currency") != "USD" or meta.get("exchangeTimezoneName") != "America/New_York" or meta.get("instrumentType") not in ("EQUITY","ETF"):
        raise ValueError("Identity mismatch")
    if len(frame) > 3000 or frame.index.tz is None:
        raise ValueError("Invalid frame")
    rows = [dict(date=stamp.tz_convert("America/New_York").date().isoformat(),
                 open=row["Open"],high=row["High"],low=row["Low"],close=row["Close"],volume=row["Volume"])
            for stamp,row in frame.iterrows()]
    bars,status,missing = validate_rows(rows,expected,recent)
    return dict(symbol=symbol,source=SOURCE,basis=BASIS,sourceUrl=f"https://finance.yahoo.com/quote/{symbol}/history/",
                adjustment="auto_adjust_false_provider_basis_unverified",retrievedAt=dt.datetime.now(dt.timezone.utc).isoformat(),
                expectedSession=expected,asOf=bars[-1]["date"],status=status,missingRecentSessions=missing,
                fullCalendarVerified=False,quantEligible=False,bars=bars)

def private_dir(raw):
    if not raw or not Path(raw).is_absolute():
        raise ValueError("Absolute private vault required")
    path=Path(raw).resolve()
    if path == ROOT or ROOT in path.parents or path == Path(path.anchor):
        raise ValueError("Vault must be outside the repository")
    path.mkdir(mode=0o700,parents=True,exist_ok=True)
    target=path/"yfinance-personal"
    if target.is_symlink():
        raise ValueError("Symlink rejected")
    target.mkdir(mode=0o700,exist_ok=True)
    if os.name != "nt" and target.stat().st_mode & 0o077:
        raise ValueError("Private directory permissions required")
    return target

def save(path,record):
    if path.is_symlink():
        raise ValueError("Symlink rejected")
    if path.exists():
        if not path.is_file() or path.stat().st_size > 2_000_000:
            raise ValueError("Invalid prior record")
        old=json.loads(path.read_text(encoding="utf-8"))
        if old["source"] != SOURCE or old["symbol"] != record["symbol"]:
            raise ValueError("Prior identity mismatch")
        if old["asOf"] > record["asOf"] or len(old["bars"]) > len(record["bars"]):
            return False
    fd,tmp=tempfile.mkstemp(dir=path.parent,prefix=".history-")
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as stream:
            json.dump(record,stream,allow_nan=False,separators=(",",":"))
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)
    return True

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--symbols",default=DEFAULT)
    p.add_argument("--years",type=int,choices=(5,10),default=5)
    p.add_argument("--collect",action="store_true")
    p.add_argument("--test",action="store_true")
    args=p.parse_args()
    if args.test:
        unittest.main(argv=["self-test"])
        return
    config=registry()
    symbols=validate_symbols(args.symbols,config["symbols"])
    if not args.collect:
        print(json.dumps(dict(mode="plan",symbols=symbols,years=args.years,expectedSession=config["expected"],network=False,writes=False)))
        return
    if os.environ.get("PARETO_YFINANCE_PERSONAL_APPROVED") != "yes":
        raise SystemExit("Explicit personal-use approval required")
    target=private_dir(os.environ.get("PARETO_MARKET_VAULT"))
    lock=target/".collection-lock"
    fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    os.close(fd)
    receipt=[]
    try:
        for symbol in symbols:
            try:
                record=acquire(symbol,args.years,config["expected"],config["recent"])
                status=record["status"]
                if status=="RECENT_SESSIONS_PRESENT":
                    status=status if save(target/(symbol+".json"),record) else "RETAINED_LONGER_OR_NEWER"
                receipt.append(dict(symbol=symbol,status=status,bars=len(record["bars"]),asOf=record["asOf"]))
            except Exception as exc:
                receipt.append(dict(symbol=symbol,status="UNAVAILABLE",errorType=type(exc).__name__))
                if "RateLimit" in type(exc).__name__:
                    break
            time.sleep(1)
    finally:
        lock.unlink()
    print(json.dumps(dict(source=SOURCE,requested=len(symbols),results=receipt,productionWrites=False,quantEligible=False)))
    if len(receipt)!=len(symbols) or any(r["status"] not in ("RECENT_SESSIONS_PRESENT","RETAINED_LONGER_OR_NEWER") for r in receipt):
        raise SystemExit(1)

class Tests(unittest.TestCase):
    def test_validation(self):
        row=dict(date="2026-12-08",open=10,high=12,low=9,close=11,volume=100)
        future=dict(row,date="2026-12-09")
        bars,status,_=validate_rows([row,future],"2026-12-08",["2026-12-08"])
        self.assertEqual(len(bars),1)
        self.assertEqual(status,"RECENT_SESSIONS_PRESENT")
        self.assertEqual(validate_rows([row],"2026-12-09",["2026-12-09"])[1],"STALE")
        self.assertEqual(validate_rows([row],"2026-12-08",["2026-12-08","2026-12-07"])[1],"GAPPED")
        for invalid in ([row,row],[dict(row,close=float("nan"))],[dict(row,low=20)]):
            with self.assertRaises(ValueError):
                validate_rows(invalid,"2026-12-08",[])
    def test_allowlist(self):
        self.assertEqual(validate_symbols("SPY,QQQ",["SPY","QQQ"]),["SPY","QQQ"])
        for raw in ("SPY,SPY","../SPY","UNKNOWN"):
            with self.assertRaises(ValueError):
                validate_symbols(raw,["SPY","QQQ"])
    def test_private_path(self):
        with self.assertRaises(ValueError):
            private_dir(str(ROOT/"private-input"))
    def test_retention(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"SPY.json"
            record=dict(symbol="SPY",source=SOURCE,asOf="2026-12-08",bars=[1,2])
            self.assertTrue(save(p,record))
            self.assertFalse(save(p,dict(record,bars=[1])))
            self.assertFalse(save(p,dict(record,asOf="2026-12-07")))
            self.assertEqual(json.loads(p.read_text()),record)

if __name__=="__main__":
    main()
