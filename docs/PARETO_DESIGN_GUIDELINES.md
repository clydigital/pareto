# Pareto — product and design guidelines

**Version:** 0.1  
**Date:** 2026-12-01  
**Status:** design baseline for prototype; not a production implementation  
**Scope:** information architecture, interaction patterns, reusable blocks, data boundaries, research handoff and migration acceptance criteria.

## 1. Product identity and non-negotiables

Pareto is a market-data vault and monitoring terminal. Its job is to collect, store, retrieve and display trustworthy facts and deterministic calculations. GPT remains the independent research, synthesis and judgement layer. The vault can be written to by authorised researchers and jobs, but its existing contents must never be the ceiling of subsequent research.

- Preserve current prices, daily change, EMA scanning and divergence scanning as first-class functionality. Do not bury these behind research reports.
- Reduce information overload through progressive disclosure, not by discarding evidence.
- Build reusable data-bound blocks once; compose pages and reports from them.
- Integrate Power Stack as the decision and monitoring section, not a second application or an independent data pipeline.
- Keep data collection, calculation, interpretation and decisions distinguishable. A measured change is not an explanation or a recommendation.
- A dashboard is a useful reader of the vault, not a prerequisite for research execution.
- Prefer deterministic, scheduled computation and durable observations over expensive per-page-load collection.
- Preserve old systems until replacement functionality, access and data parity are tested. Do not create duplicate scheduled writers or silently switch production destinations.

### Responsibility boundary

| Function | Owner | Output |
|---|---|---|
| Observe | Authorised provider/collector | Timestamped quotes, OHLCV, filings, economic releases, source records |
| Calculate | Deterministic Pareto code | Returns, EMA bands, relative returns, valuation arithmetic, coverage statistics |
| Detect | Deterministic Pareto rules | Measured state changes, thresholds, freshness exceptions |
| Interpret | GPT, with independent live research | Dated findings, explanations, alternatives, uncertainty |
| Validate | Quant code plus GPT review | Historical samples, baselines, distributions, limitations and hypothesis tests |
| Decide | User, informed by research | Explicit decisions and monitoring criteria; no automatic trading |

GPT should retrieve relevant records, check timestamps and evidence quality, independently investigate fresh information and gaps, compare competing explanations, then write material new findings through authorised paths. Scheduled GPT research follows the same rule. It must not become an archive-summary-only workflow.

## 2. Sitemap and page ownership

Routes below are proposed logical destinations; no routing or hosting selection is implied.

| Group | Page | Primary purpose | Default view / drilldown |
|---|---|---|---|
| Monitor | Overview | Understand market state and attention priorities quickly | Price strip, latest dated interpretation, rotation, condition snapshot, technical/divergence changes, next events, decision review queue |
| Monitor | Markets | Current prices and comparative performance | Sortable table; instrument drawer; optional extra columns |
| Monitor | EMA Scanner | Detect band states and transitions | One EMA period selected across 4H/D/W/M; expandable exact levels |
| Monitor | Divergences | Detect and inspect relative performance and unusual relationships | Ranked pair list/table; normalised charts, matched windows, statistical context |
| Monitor | Market Conditions | Observe macro drivers and inspect asset implications | Conditions / Asset impact / Expectations tabs |
| Investigate | Intelligence | Find evidence and material developments | Material events first; News / Creator Intelligence / X Wire / Research archive tabs |
| Investigate | Fundamentals | Company and industry facts and changes | Company/industry list; earnings, estimates, cash flow, financing, valuations |
| Investigate | Calendar | Upcoming and released catalysts | High-impact calendar; event detail, surprise, revisions, reaction windows |
| Investigate | Quant Lab | Inspect historical studies and prospective tests | Study summaries; methodology, samples, distributions, code/evidence and limitations |
| Decide | Power Stack | Track opportunities, holdings, theses and decisions | Attention / Holdings / Watchlist / History tabs; shared instrument detail |
| System | Data Health | See coverage and pipeline exceptions | Degraded/stale/missing capabilities first; detailed receipts, retries, provenance |

Global navigation: group sidebar by Monitor, Investigate, Decide and System; compact collapse; global search by instrument, event, topic or study; persistent session/as-of status and freshness indicators; compact/comfortable density preference. On small screens keep core price and status visible and use horizontal table scroll or an accessible detail sheet.

A single shared instrument detail pattern serves Markets, EMA, Divergences, Fundamentals and Power Stack. Do not build separate duplicate company pages or data engines. Instrument details contain the price header, performance, technicals, relative strength, fundamentals where applicable, evidence, and authorised decision records; tabs or drawers expose deeper context.

## 3. Page maps and default content budgets

### Overview
Purpose: identify what deserves attention within 30 seconds.
1. Compact benchmark price/change strip (configurable core benchmarks; no large repeated charts).
2. Latest GPT interpretation: at most three material developments, with a date, competing evidence and drilldown.
3. Side-by-side sector rotation and asset conditions summary.
4. Highest-priority technical changes and divergences, grouped by underlying theme.
5. Upcoming catalysts and decision attention queue.

Default budgets: 4–8 quote tiles or a horizontal strip; 3 interpretation bullets; 3–5 technical/divergence exceptions; 3 upcoming events; no full research feed or complete portfolio. Expand or navigate to the owning page. If no meaningful change, show that rather than filling a quota.

### Markets
Price and 1D change are pinned on desktop and visible on mobile. Show instrument identity, currency/units, price observation time, session, live/delayed/close/stale state, 1D/3D/5D performance and selectable benchmark-relative performance. Optional columns: 1M/YTD, volume, volatility, fundamentals. Filters: All, indices, sectors, FX, metals, commodities, yields, bonds, crypto, regional equities, and an authorised portfolio/watchlist scope. Sort and search; avoid mixing incomparable returns (e.g. yield moves in bps versus equity returns in %). Show all 11 sector ETFs in the complete sector view. A click opens the shared instrument detail without losing filter or sort state.

### EMA Scanner
Preserve the existing numerical method and validate parity before promoting results: 20 EMA ±1 population SD, 50 EMA ±1 SD, 100 EMA ±0.5 SD, 200 EMA ±0.25 SD; EMA first-close seed, SD around the simple mean of the trailing period, no future data. Existing public source: https://github.com/clydigital/alchemy-live-market-desk/blob/main/lib/ema-sd-levels.ts . This kernel covers daily/weekly/monthly calculations; verify the separate 4H path and calendar semantics rather than assuming parity.

Default to one selected EMA period, with 4H/D/W/M columns, price and daily change. Provide period selector, instrument group filter, sorting and an explicit state legend. Preserve exiting up/down, approaching up/down, inside with last exit direction. Preserve above/below band position separately; do not relabel an old exit as a fresh one. A selected cell expands exact upper/mid/lower levels, boundary distance, anchor period, last exit time/direction, consecutive closes, readiness and chart. Differentiate completed-bar signals from provisional intrabar observation. No false event for insufficient or stale history. Warm-up policy: existing kernel requires 5×period for READY; distinguish shorter warm-up and unavailable. Validate exchange sessions, adjustment basis, history gaps and completed intervals.

### Divergences
Display relative performance and signed change over 1D/3D/5D and optional longer horizons. Use comparable observation windows, return basis and timestamp; explicitly show price versus total return where material. Distinguish ordinary leadership, relative-return divergence, price/breadth contradiction, and statistically unusual deviation from a historical relationship. Do not alert on every unequal return. Candidate comparisons include SPY/RSP, QQQ/SPY, IWM/SPY, SMH/QQQ, XLY/XLP, credit versus duration-matched Treasury proxy, USD versus yields, gold versus real yields, energy equities versus oil, and index price versus breadth. A proxy is not a direct measurement (e.g. HYG/IEI is not credit OAS). Drawer: both series, baseline, window, relative move, sample size and uncertainty, underlying facts and optional dated GPT interpretation. Rank by materiality and validated thresholds; keep unknown or insufficient coverage visible.

### Market Conditions
Three tabs:
- Conditions: observable rates (nominal/real), USD, curve, credit, volatility, liquidity, growth, inflation, breadth, positioning, earnings revisions and seasonality where verified. Show actual value, change, units, historical context and timestamp.
- Asset impact: conditional headwinds/tailwinds/mixed/unknown for broad and equal-weight equities, small caps, AI hardware, AI software, non-AI tech, energy, metals, other commodities and bonds. Define baskets explicitly; overlapping categories are not independent. Show top supporting and challenging factors, freshness, confidence and alternative explanations.
- Expectations: directly measurable rate-market pricing, earnings estimates and revisions, economic surprises, realised outcomes and competing market narratives. Distinguish market-implied data from analyst consensus and GPT inference.

The asset-impact assessment is a dated GPT record linked to measured factors, not an automatic causal score. Conditions may change independently; stale interpretations require review. Do not hardcode untested directional relationships or create a universal risk-on/risk-off gauge from arbitrary weights. A change in yields can be growth-driven, inflation-driven or funding-driven with different implications.

### Intelligence
Default to material developments, ordered by relevance and novelty with clear distinction between original evidence, attributed claims and interpretation. Group related headlines and deduplicate. Tabs for news/material events, creators, X Wire and archive; keep complete source trail accessible. Retain transcript versus summary distinction, exact video identity/date, time-coded evidence when available, and retrieval failures. Never infer a full transcript from a title, description or summary.

### Fundamentals
Default to material changes in earnings, guidance, revisions, valuation or financing. Shared company details: current price, latest fiscal-period metrics, historical/peer comparisons, scenario assumptions, cash conversion, debt, capex, credit and catalysts. Separate actual, consensus, guidance and GPT estimates, period, currency and source. Industry/AI theme lenses are filters or views, not duplicated data pipelines. Missing data must not be fabricated.

### Calendar
Default high-impact upcoming releases and earnings in a configurable timezone. Event identity, date, time/timezone, reference period, consensus, previous, revisions, actual and release state. Freeze pre-event expectations; compare actual and reaction windows only when available. Provide primary source and explicit unknowns. Never rewrite an old expectation using hindsight.

### Quant Lab
Study catalogue, concise takeaway, cohort/period, N, baseline, return/downside distribution, uncertainty, costs, limitations and next review. Preserve reproducible definitions, source lineage, as-of date, data adjustment basis, point-in-time inputs, next executable entry, and out-of-sample/prospective status. Distinguish exploratory correlations from validated predictive relationships. Allow linked evidence in other pages, not automatic trade rules.

### Power Stack
Power Stack is a private decision and monitoring section, not an independent scanner or second platform. Default Attention tab shows changed conditions that warrant review. Holdings and Watchlist retain all instruments, even unchanged ones; History preserves earlier decisions and reasons. Show compact price, daily change, decision, last review, entry/exit conditions, scenario upside/downside and the next review trigger. Proposed decision statuses: Buy candidate, Wait, Hold, Reduce/Exit review, Archived. These are review labels, not execution orders. Final user decisions must be explicitly distinguishable from GPT recommendations.

Each investment record links to one instrument and existing evidence: thesis, counterthesis, valuation assumptions (bear/base/bull), time horizon, catalysts, monitored conditions, invalidation criteria, supporting/challenging evidence, latest assessment and decision history. Recompute scenario return using the latest quote without changing the frozen valuation assumptions; preserve the historical scenario at decision time. Alerts prompt reassessment; they do not automatically change a decision. Avoid a compulsory technical gate or arbitrary conviction score. Portfolio exposure, performance and quantities require authorised data and privacy controls; never invent missing holdings.

### Data Health
Show acquisition, calculation, retrieval and persistence as separate stages; a successful job does not prove fresh data or completed coverage. Default exception list: stale observations, missing expected instruments/periods, insufficient EMA history, quota/credential/capability failures, incomplete transcripts, failed persistence and overdue interpretation. Details expose source, observed time, fetched time, coverage, expected session, failure class, fallback and retry owner. Preserve the semantics of the existing provider health contract: https://github.com/clydigital/alchemy-live-market-desk/blob/main/docs/PROVIDER_HEALTH_RECEIPT_V1.md . No secret values, raw token-bearing URLs or sensitive payloads in health displays.

## 4. Progressive disclosure and compactness

Three levels everywhere:
- Glance: price, change, status, direction, one material development. Default.
- Inspect: inline expansion or drawer for supporting figures, exact levels, short chart, drivers and sources.
- Investigate: full research, historical data, source receipts and methodology on dedicated detail routes.

Use tables for comparisons of many instruments and cards for a small number of distinct summaries. Avoid full-width decorative panels, large repeated headers, oversized KPI cards, duplicate charts, vertically stacked multi-section research on home, and endless sidebar entries. Collapse advanced controls and long narrative blocks by default. Group alerts by common event/driver and deduplicate using stable keys. Keep important exceptions and unknowns discoverable even in compact mode. Clear empty states distinguish no material change, loading, missing coverage and stale data.

Persist user preferences where appropriate: density, chosen EMA, watch filters, comparison period, sort, optional columns. Do not automatically cycle panels or hide price/freshness when compacting. Support keyboard focus, readable typography, meaningful text/icons rather than colour alone, responsive layouts, and accessible contrast. Use off-white/editorial visual direction and subtle accent colours; no visual style is final until mockup review.

## 5. Reusable block library (derived from page maps)

| Block | Context / inputs | Output | Ownership |
|---|---|---|---|
| Quote | Instrument, venue, quote observation | Price, currency/unit, 1D change, session, freshness | Data |
| Performance | Instrument, return window, history | Matched period returns, optional sparkline | Calculated |
| Sector/rotation | Defined universe, benchmark, window | Ranked relative moves and participation | Calculated |
| EMA state | Instrument, EMA period, timeframe | State, side, last exit, exact bands, readiness | Calculated |
| Divergence | Two series, matching window, basis | Relative return/change and historical context | Calculated |
| Macro condition | Metric/series, window | Level, change, unit, date, source | Data/calculated |
| Expectation | Market/issuer/event, horizon | Direct implied pricing or consensus, basis and timestamp | Data |
| Asset impact | Exposure, conditions, evidence links | Dated headwind/tailwind/mixed/unknown assessment | GPT |
| Event | Event ID, release window | Forecast/actual/previous/revisions, calendar and reaction | Data/hybrid |
| Earnings | Issuer and fiscal period | Results, consensus, surprise, guidance | Data/calculated |
| Valuation | Instrument, quote, financial metric | Multiple, growth, comparison, assumptions | Hybrid |
| Cash/credit | Issuer or benchmark | Cash flow, debt, spreads and coverage | Data/calculated |
| Scenario | Frozen assumptions, valuation model, quote | Bear/base/bull value and current implied returns | Hybrid |
| Evidence | Hypothesis and source IDs | Supports/challenges/rejected/inconclusive/alternative explanation | Hybrid |
| Research assessment | Topic, as-of, evidence | Findings, reasoning, alternatives, limitations | GPT |
| Quant result | Versioned study ID and sample | Outcome distributions, baseline, N, limitations | Hybrid |
| Thesis/counterthesis | Investment record, evidence | Investment rationale and invalidation criteria | GPT/user |
| Monitoring trigger | Explicit condition, metric, threshold | State change and review event | Data/hybrid |
| Decision | Investment record, review date | Recommendation vs user decision, reason, next review | GPT/user |
| Provenance/freshness | Observation or research record | Source, time, coverage, quality | Shared |

Every block has a stable type/version and context binding, e.g. instrument ID, pair IDs, metric ID, event ID or study ID; a compact view and an inspect view; units, observation date, source/provenance, freshness/readiness and missing/error states. Context is inherited from the page; replacing an instrument should select its canonical records, not create a duplicate calculation. Blocks refer to read models rather than issuing separate provider calls. No secrets or private account data in public client bundles.

Support latest mode (current canonical observation) and frozen mode (immutable observation/assessment IDs at report as-of). Historical reports must not silently incorporate newer prices, consensus, assumptions or research. Distinguish observation timestamp, retrieval timestamp, calculation timestamp, publication timestamp and interpretation timestamp. A later retrieval does not make an earlier observation fresh.

### Page composition templates
- Instrument: Quote + Performance + EMA + Divergence + Earnings/Valuation (when applicable) + Evidence/Research + authorised decision and monitors.
- Macro: Condition blocks + Expectations + Asset impact + Event + Supporting/challenging evidence.
- Investment review: Quote + Scenario + EMA + Valuation + Thesis/counterthesis + Monitoring trigger + Decision history.
- Quant study: Hypothesis + Definition + Data coverage + Sample/baseline + Outcomes + Limitations + Review state.
- Research report: Dated assessment + relevant evidence/market blocks + catalysts + uncertainty + source links. Choose latest or frozen mode explicitly.

## 6. Data and workflow architecture

Retain existing authorised durable storage initially; GitHub is version control and a possible bounded deterministic job runner, not a public database for private intelligence. Website hosting is separate from acquisition. Existing sources/adapters are candidates, not verified entitlements: market quotes and OHLCV providers; official economic agencies and central banks; issuer filings and financial providers; live web/news and transcript retrieval. Keep quote timestamps distinct from completed-session OHLCV, avoid silently splicing provider histories, and validate corporate actions and calendars. Use licensed/authorised sources, respect quotas and redistribution restrictions, incremental acquisition, bounded fallback and backfill, and explicit provider health receipts. Avoid new paid services without approval.

Existing five scheduled research lanes should be reused and mapped, not duplicated: MacroPulse (macro/news/expectations); Creator Market Intelligence (transcript evidence); AI Bubble Regime (issuer/financing evidence); Material Events (event ledger); Research Investigation (gaps, quant work, thesis research). Manual GPT uses the same vault read/write principles. Preserve source rights, cadence and existing private write contracts until tested migration. No schedule changes in the mockup phase.

GitHub Actions in the legacy repository includes a production workflow that invokes a Vercel HTTP endpoint; merely running it in GitHub does not remove that dependency. Extract/test portable calculation and collection entry points, then run them independently with authorised secrets and existing durable claims/idempotency. Audit actual runtime access, provider capacity and single-writer ownership. Do not copy all legacy crons, introduce competing canonical publishers, or rely on GitHub Pages to execute server-side Next.js. If hosting a static reader, publish only explicitly approved public/licensed projections. Private research and decision records remain behind authenticated access controls; verify row-level security and server-side privilege boundaries. No credentials, private records, portfolio details or raw restricted data in public repositories or build artefacts.

## 7. Prototype, implementation gates and acceptance

Prototype first, using a self-contained HTML/CSS/JS mockup with clearly labelled synthetic data. No live provider calls, credentials, database writes, backend jobs, financial recommendations presented as real, or deployments. Prototype sequence: Overview; Markets and EMA; Divergences and Market Conditions; Power Stack; supporting pages. Demonstrate navigation, compact/comfortable mode, real interactive sorting/filtering/timeframe selection with consistent mock data, shared instrument drawers, collapsed/expanded blocks, tabs, freshness/unknown/error states, and mobile/desktop behaviour. Evaluate information density and scan speed before selecting the final visual direction.

After prototype review:
1. Inventory and pin reusable legacy code, contracts, tests and actual data stores. Assess portability, security, provider availability, licensing and costs.
2. Define a minimal canonical schema and read contracts; migrate/test deterministic collectors and calculations with no frontend dependency.
3. Verify current price, daily change, EMA states and divergence calculations against independent source checks; validate calendar, adjustments, stale/partial status and parity for 4H/D/W/M.
4. Wire approved research lanes to authorised vault retrieval and write paths, retaining independent live investigation and immutable evidence/assessment history.
5. Implement shared blocks and page composition; test responsive and accessible behaviour, compactness, private/public segregation and stale/failure states.
6. Bring Power Stack into the same interface without changing prior decisions or duplicating data. Preserve history and verify authorised records.
7. Demonstrate end-to-end freshness, persistence, source lineage, quota/compute bounds, idempotency, rollback and no dependency on the old web host for core research. Cut over only after review.

Acceptance criteria: price and 1D change visible at a glance; EMA period/timeframe selectors with exact numerical parity and no false signals from stale/missing data; matched divergence comparisons; dated fact vs interpretation distinction; one canonical data source per block; historical frozen reports reproduce their evidence; priority queues show only genuine changes with full records still retrievable; privacy enforced; no duplicate writers or schedule fan-out; all prototype numbers labelled synthetic. If a capability is missing or unverified, expose its actual status rather than report readiness.

## 8. Decisions still open

Final public/private hosting arrangement, provider coverage and quotas, detailed storage schema and authenticated read/write access, exact quote refresh cadence by instrument and session, basket definitions and divergence materiality thresholds, data-health service objectives, block layout variants and navigation polish. These require validation and review before production cutover. The present document is a design baseline, not proof that any route, provider, collector, security boundary or deployment has been implemented or verified.

## Client-facing editorial standard — 7 December 2026
All research-facing pages and report summaries must read as a client-ready market briefing. Lead with a descriptive market headline, what changed (with actual observation/release dates), why it matters, affected markets/issuers, conditional outlook or competing case, and next catalyst. Use concise natural prose; evidence first, workflow last. No run IDs, lane counts, connector/provider diagnostics, acquisition retries, receipt hashes, readback states, rejected rows, archive/write receipts or raw machine handoff blocks in the client narrative. Preserve them in the original immutable report and Data Health / expressly operational detail only. Do not strip evidence limitations or stale dates: express material uncertainty, absence of a newer assessment, missing observations, unverified or attributed claims and conditional tests in plain English. A missing report is not a quiet market. Existing client summaries must be rendered faithfully rather than heuristically rewritten or fabricated; historical log-style summaries may require a separately authorized, source-grounded editorial revision, never mutate frozen records. Future report titles/summaries must be descriptive and market-first; keep all machine schemas, evidence and original archive identities unchanged. No additional model calls, acquisition, schedule, entitlement, rights, publication or hosting change. Regression: overview and other research pages lead with findings; operational counts retained on Data Health; prior usable dated research survives a failed newer attempt; no new confidence/price/approval inferred.
