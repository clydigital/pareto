# Pareto Stocktwits sentiment watchlist — 2026-12-09
Owner-requested universe from six watchlist screenshots: 62 original symbols, 8 additional sector ETFs, 1 retired original (BZG23), 1 explicit substitute (BNO), 70 active candidates. Additive to existing discovery, not a replacement for existing watchlists or technical universe.

| Research cluster | Symbols |
|---|---|
| Mega-cap / platforms | AAPL AMZN META MSFT TSLA |
| Semiconductors / AI / cloud | AMD AVGO CRWV MRVL MU NBIS NVDA ORCL SMCI SMH |
| Cybersecurity | CRWD FTNT NET PANW |
| Nuclear / power | BWXT CCJ CEG GEV NUKZ SMR VST |
| Energy / materials | CF CRAK CVX WTI XOM BNO |
| Cooling / water / industrials | MOD MWA PNR XYL |
| Financials / healthcare | C CI CVS BIS |
| Real estate | INVH MAA O |
| Consumer / transport / space / robotics | F SPCX TTWO UBER UBTRF |
| Cross-asset / benchmarks | GLD IWM QQQ SGOV SPY TLT UUP VGIT NIKKEI USDJPY XAUUSD |
| All 11 US sector ETFs | XLB XLC XLE XLF XLI XLK XLP XLRE XLU XLV XLY |

Identity: BZG23 is an expired Brent futures contract; retain as retired reference only; BNO is a Brent ETF proxy, not spot/futures parity. WTI is W&T Offshore equity, BIS is inverse leveraged biotech, SPCX is SpaceX per connector metadata, UBTRF is OTC robotics and may have no sentiment. NIKKEI, USDJPY and XAUUSD are index/FX/metal reference symbols, not US equity tape. Verify unusual identities before use; no silent proxy substitution. Metadata availability does not establish sentiment coverage.

## Scheduled execution
Existing Pareto Research Investigation only; no extra schedule, paid API, scraping, new browser polling or dependency on Bluebelly. First eligible MYT daily run: all 11 sector ETFs plus SPY QQQ IWM (14 candidates); later existing slots: up to 12 other candidates each, oldest attempted first from private dated report coverage, prioritize material catalyst/divergence without starving coverage. When prior coverage is absent use stable listed group order. Manual review uses same daily dedup and budget. Absolute max 38 symbol attempts per MYT date, 14 per run, including failures; lower immediately for quota, unavailable connector or delivery pressure. Preserve existing source caps for all other sources. At most one current sentiment lookup per symbol; no history/message/post fanout. No repeat same-day failures; resume uncovered later without blocking report delivery. This explicitly defines the bounded sentiment lookup allowance for this universe, superseding earlier singular-lookup language only for this owner-requested watchlist, subject to connector rights/limits. Other discovery caps unchanged.

## Interpretation and delivery
Use official Stocktwits connector get_sentiment. Canonical score/label is distinct from legacy tagged bullish_pct; never infer one from the other. A missing score is unavailable, not neutral. Retrieval time is not source observation time; mark source time unknown if absent. Compare with qualified matched-window tape, EMA D/W/M, relative sector performance and breadth only when clocks support it; otherwise describe as unaligned attention lead. No message-volume claims without a distinct volume source. Track material sentiment changes only against actual comparable prior permitted receipts. Distinguish bullish crowd/weak tape (possible complacency), bearish crowd/strong tape (possible skepticism), agreement and uncertainty; neither divergence alone nor sentiment is a buy/sell signal or rank boost. Use qualitative attributed findings as inputs to chat-first recap, Hotpicks, Divergences and Compass context where evidence permits. No automatic decision/weight/rank changes.

In existing owner-private report, subject to rights, record coverage by symbol (attempted/available/unavailable/not due), retrieval time, source time if supplied, missing reason, next due order, and qualitative sector/cross-asset observations. Do not retain or redistribute raw scores, tagged percentages, posts or restricted data unless documented rights allow; shared report gets only permitted qualitative findings and original source links. Existing primary delivery and all publication gates unchanged. No fabricated values or freshness. First run should report actual sector coverage and outstanding rotation; do not claim all 70 refreshed daily. No new UI or numeric-feed authorization implied by this contract.
