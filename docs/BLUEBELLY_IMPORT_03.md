# Import 03 — Historical candles and full EMA scanner

Pinned source: https://github.com/clydigital/alchemy-live-market-desk/tree/6ad12c061f3b246340e74591f0760a0e3a854eb0

Extracted session helpers from bluebelly-home-etf-history.ts; imported bluebelly-equity-ema.ts unchanged and relocated its tests. Adapted the existing Yahoo secondary-chart reader to a strict fixed 25-US-ETF pilot, injected transport, 8.5s timeout, 2 MB response bound and no Next cache. Retain provider close basis as unverified, never mix providers, preserve coherent optional OHLCV, reject wrong listing/duplicate/future/invalid candles. Explicit recent six-session coverage, holiday and early close checks. Analytics wrapper suppresses noncurrent and short-warmup crossing context; all displayed results remain indicative until adjustment and chart parity checked. Historical coverage before official 2026–2028 calendar remains unverified. ETF proxies are not spot gold, DXY or nominal Treasury yields.

No live provider requests, storage writes, credential changes, schedules or production deployment. Existing source entitlements and runner access must be audited before an authorized live read. Actual market data must stay out of the public repo. Next: matched-session divergence contracts, source capability audit, then private shadow pilot.
