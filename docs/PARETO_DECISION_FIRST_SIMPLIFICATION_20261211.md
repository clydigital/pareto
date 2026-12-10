# Pareto — decision-first simplification proposal
Date: 2026-12-11 (MYT)
Status: planning record; no implementation or production changes authorized by this record alone.

## Owner direction
- Pareto is an investment/trading decision engine, not a second Bluebelly editorial terminal. Share evidence rather than duplicate research infrastructure.
- Prioritize 20/50 EMA; retain 100/200 for structural context, particularly 200D regime detection.
- **No routine 4H collection or storage.** Use external charting for intraday execution. Targeted intraday event research remains allowed, without persistent full intraday histories.
- Protect deep FOMC/rates, economic-release and company earnings analysis. Simplify monitoring breadth, not analytical depth.
- Retain X Wire as an early-warning discovery layer, not a standalone recurring research obligation. Preserve existing archives, do not delete data.
- All remaining design choices below are proposals for review, not approved numerical policy.

## Core outputs
1. Market Regime: risk-on/off, recovery, fragile rally, contraction, capitulation, expansion.
2. Market Compass: directional outlook, conviction, horizons and invalidation.
3. Changes & Catalysts: materially changed evidence and asset transmission.
4. Quant Intelligence: relevant validated historical context.
5. Power Stack: actionable research watches, portfolio risks, valuation, timing and decision considerations.
Evidence → thesis → decision; use the Logical Judgment Framework (LJF), countercases and next measurable discriminator. Preserve Conditional Recovery / credit & leadership confirmation. No auto-orders or fabricated conviction.

## Core macro/regime observation universe
Proposed ~25 underlying instruments/series (exact count depends on representation and access); ratios are derived, not separate acquisition requests.
| Dimension | Inputs |
|---|---|
| Equity trend | SPY, QQQ (exact index SPX/NDX where needed; label ETF proxies) |
| Breadth | RSP/SPY, IWM/SPY; % above 50/200 and A/D where eligible |
| AI leadership | SMH/QQQ |
| Cyclical rotation | XLY/XLP |
| Credit | HY OAS, IG OAS, HYG/LQD (proxy only, not direct spreads) |
| Volatility | VIX, VIX3M |
| Policy/financing | US02Y, US10Y, US30Y; 30Y minus 2Y |
| Real yields/inflation | US10Y real yield, US10Y breakeven |
| Dollar/carry | DXY, USDJPY |
| Monetary/defensive | XAUUSD |
| Energy | WTI, Brent |
| Growth | Copper, copper/gold |
Keep XL sector rotation and holdings/secondary watchlists outside the core regime health denominator.

Six regime dimensions: liquidity (Fed assets/TGA/RRP/reserves); growth (PMI/new orders/employment/copper); inflation (CPI/PCE momentum/breakevens/energy); financial conditions (credit/real yields/USD/stress); market structure (trends/breadth/leadership/volatility); valuation and earnings (revisions/FCF/ROIC–WACC/valuation). Use improving/mixed/deteriorating with dated evidence, disagreement and unknowns rather than an equal-weight score. Credit deterioration may override multiple weak bullish cues.

Primary relationship shortlist (14): SPY vs 200D EMA; RSP/SPY; IWM/SPY; SMH/QQQ; XLY/XLP; HYG/LQD; SPY vs HY OAS; VIX/VIX3M; gold vs real yields; DXY vs equities; USDJPY vs equities; 30Y–2Y; copper/gold; oil vs breakevens. Other relationships on demand; do not discard history. Match session/units/currency/adjustment and clarify ratio returns versus flows/causality.

## Source cadence
Daily: completed prices, yields, OAS where authorized, FX, volatility, RRP and TGA where available. Weekly: Fed balance sheet, reserves, NFCI/ANFCI/STLFSI4, COT, jobless claims. Monthly: CPI/PCE, PMI/new orders, payrolls, JOLTS, retail sales; use actual release calendars, vintages, revisions, and source-specific lags. Event-driven: policy decisions, earnings, disruptions. Do not repeatedly fetch unchanged slow-release observations.
Use existing data rights, quotas and retention restrictions. No new paid commitments or schedules.

## Technical coverage
| Universe | Daily EMA | Weekly EMA | Monthly EMA |
|---|---|---|---|
| Core macro price instruments (where technically meaningful) | 20/50/100/200 | 20/50 | 20 |
| XL sectors | 20/50/200 | 20/50 | none |
| Power Stack holdings | 20/50/100/200 | 20/50 | 20 |
| Priority watchlist | 20/50/200 | 20/50 | on demand |
| Broad opportunity universe | 20/50 | on demand | none |
Apply daily/weekly Stoch RSI wherever adequate history; preserve 20 EMA ±1 SD, 50 EMA ±1 SD, 100 EMA ±0.5 SD, 200 EMA ±0.25 SD, existing validated definitions and last respected trend logic. 20/50 primary; 200D structural. Other EMAs from already held sufficient bars are inexpensive; do not acquire deep histories merely to fill every EMA cell. Derive completed W/M bars from D only with sufficient validated coverage; no partial-period or provisional bridge masquerading as native or qualifying quant evidence. Incremental append, corporate-action reconciliation, appropriate warmup and provenance. Retain independent deep frozen Quant datasets. No routine 4H or other intraday acquisition/storage; existing archives retained. Use TradingView for 5m/15m/30m/4H execution context. Missing optional 4H/M/long-period EMA not a health failure.

## Protected deep research
- FOMC and other central banks: pre-event expectations, implied rates, statement/vote changes, dot-plot median AND range/distribution, surprise decomposition, forward guidance, cross-asset reactions and follow-through; preserve pre-event snapshot and compare actual release using matched timestamps.
- Economic releases: inflation growth/acceleration, forward PMI components/new orders, labor, revisions, liquidity, policy implications and rival explanations.
- Earnings: revenue/guidance, margins, capex vs leases, cash conversion, FCF, ROIC–WACC, financing, valuation and market expectations. AI16 full reviews on meaningful issuer/financing changes; retain full matrix and last reviewed evidence.
- Quant: surprise-driven event studies and post-event trading windows; drawdown persistence, capitulation/recovery, credit/leadership confirmation and regime transitions. Freeze protocols, avoid lookahead, preserve controls/samples and out-of-sample qualification. External claims attributed until replicated. Prioritize 3–5 actionable studies at once; backlog retained, not deleted.

## Workflow and bloat reduction
Keep five existing scheduled lanes; no additional schedules. MacroPulse, Creator Intelligence, Material Events (including X Wire), AI16/equity fundamentals feed a common evidence store. Pareto Investigation (Matt & team) is sole synthesis owner; collect once, deduplicate by original source/event/ID, reuse verified receipts. Specialists only on demand. Distinguish editorial Motion/Story/Regime history from investment decision logic; reduce routine active thesis set to proposed 6–10 and primary relationships to 10–15. Revisit unchanged theses only at review deadline or material trigger; use one lead workflow and 2–4 key research questions; separate research admission from trade qualification. Do not weaken validation or silently qualify missing data.
X Wire: curate high-value accounts; early geopolitical/issuer news, expert insights and actionable narratives, deduplicate MacroPulse and Events, verify material claims with originals, measure contribution to thesis changes. Consolidate SentiSense/Adanos/Stocktwits/keyless social into one supporting intelligence layer, not mandatory independent sweeps. RSS and X Wire background inputs, not parallel news products. Preserve creator independent discovery, transcript processing, chronology and attributed claims; archive manual vs autonomous provenance and track new discovery → retrieval → review → delivery separately. Avoid duplicative provider requests and optional AI passes when deterministic calculation suffices.
Freeze feature expansion pending reliability. Proposed research effort: macro/rates/regimes 30%; earnings/fundamentals 25%; quant 15%; technical 15%; creator/X Wire 10%; general sentiment/discovery 5%. These are proposed priorities, not measured resource shares.

## Health redesign and repair sequence
Decision-weighted proposed health: core market data 25%; macro/liquidity/credit 20%; research freshness/Compass 20%; Power Stack evidence 15%; Quant readiness 10%; creator/material events 10%. Distinguish hard critical failures from optional gaps; no healthy aggregate that conceals critical missing inputs. Separate session closes from live quotes; quotes only decision-critical when useful, not full universe. Distinguish feed refresh vs actual source freshness, schedule identity vs successful acquisition, raw snapshot vs separately delivered approved research, weekly/monthly release cadence vs daily stale rules, rights restriction vs outage, public vs owner access, qualified vs merely measured quant. No fabricated green states.
Audit baseline from revision 78, 2026-12-10 19:55 UTC: price 39/39; analytical 12/39; quotes 0/39, Compass quotes 0/6; raw Compass 0/18 while separate edition 18 assessments, 14 not past reviewBy at audit; 116 scanner instruments, D20 15 native/98 provisional, W50 5 native/3 provisional, W200 none; 51 relationship tests, 15 eligible; 86 macro metrics, 42 stories, 28 prior theses, 95 source receipts, 72 industry RSS leads; Quant 8 measured/0 qualified, XLE stale; creator shared feed 107 records ending Nov 30, newer independent review cards exist; AI16 and Events no Dec 10 report; stress weekly observations Dec 4; schedule receipt slot null despite acquisition. Weekly slot starvation addressed in commit c7e3d696ca4f995cf25baf57b78f8c93594ce2fd, live coverage still incomplete. Baseline not a current claim.
Repair order after approval: (1) align health denominator and source-release rules; (2) stop routine 4H and unnecessary deep secondary histories, reserve core priority; (3) recover creator discovery/ingestion and publication gaps; (4) core quote/history and XLE repair within existing quota; (5) reconcile Compass/report health and schedule identity; (6) consolidate repeated research, sentiment, relationships and thesis queues; (7) test end-to-end with production readback and compare cost/coverage versus baseline. Do not alter frozen studies, remove historical data, change scheduled prompts or deploy until explicitly authorized. Verify actual authenticated rendering where possible.
Open design questions: exact priority ticker roster, frequency/weights, active thesis shortlist, source-specific budget and current automation prompt overlap; all are proposals. No direct production change from this planning document.
