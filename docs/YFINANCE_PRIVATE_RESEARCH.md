# yfinance personal research lane

This is an opt-in secondary Yahoo Finance source, not a distinct exchange feed.
Pareto already has a bounded Yahoo chart parser for pilot ETFs. This adapter
extends private collection to the registered US equity/ETF universe, including
Hotpicks and PowerStack names, without spending Twelve Data quota.

## Run locally (Python 3.11+, Node 22.13+)

```powershell
python -m pip install -r requirements-yfinance.txt
python jobs/yfinance-research.py
$env:PARETO_MARKET_VAULT = "$HOME\pareto-private"
$env:PARETO_YFINANCE_PERSONAL_APPROVED = "yes"
python jobs/yfinance-research.py --collect
```

Default mode is a network-free plan. Opt in only if permitted by Yahoo's terms
and your use is personal. No API key is needed. Select up to 20 existing
registered tickers with --symbols SPY,QQQ,SMH; --years 10 requests deeper data
than the default five years. Windows users should secure the vault ACL for their
own account; Unix collection rejects group/world-accessible output directories.

The job uses the existing US completed-session calendar and validates exact
symbol, currency, venue timezone, instrument type and OHLCV. It excludes
unfinished sessions, checks six recent sessions, bounds sequential requests,
stops on rate-limit exceptions, preserves longer/newer private files, and
returns status-only receipts. Full historical calendar continuity and adjustment
parity are NOT certified. Five/ten-year history may be shorter for recent listings.

Data stays in a separate yfinance-personal directory outside the repo, not in
etf-history.json, the hosted official cache, public preview, Actions artifacts,
or frozen Quant measurement. The existing 7 MB cap is unaffected. Do not
upload private prices, or derived data without checking applicable rights.
Do not configure scheduled GitHub collection on the public repo.

## Next integration gate

Validate a real small-batch request on an authorized personal machine; compare
overlap, splits, session gaps and price basis against licensed history. Then
adapt the private reader to surface separately labeled secondary research
signals in EMA Watch, Compass, Hotpicks and PowerStack. No automatic fallback,
production cache writes, or Quant eligibility before those checks.

Offline tests: `python jobs/yfinance-research.py --test`.
Source and restrictions: https://pypi.org/project/yfinance/

## Local validation and indicative technical review

After collecting, set `PARETO_YFINANCE_SYMBOLS=SPY,QQQ,SMH` (PowerShell:
`$env:PARETO_YFINANCE_SYMBOLS = "SPY,QQQ,SMH"`) and run:

```
node --experimental-strip-types jobs/yfinance-review.ts
```

This reads the separate personal vault and optional authorized
etf-history.json. It reuses Pareto's canonical daily/weekly/monthly EMA and
Stoch RSI kernels; recent session gaps suppress technical results. A same-date
comparison screens 20–60 contiguous overlapping sessions using provisional
0.5% close and 0.25 percentage-point return tolerances. These are diagnostics,
not a validated trading threshold or corporate-action certification.
Output is private terminal JSON; never log it in public Actions or publish it.
No public dashboard, official cache, rankings, trade decisions or Quant changes.
