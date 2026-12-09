# Marketstack EOD fallback — gated

9 December 2026: one-shot AAPL/XNAS V2 EOD probe received HTTP 401 (run 48323439511). The secret was nonempty; the provider rejected authentication. No retry, price retention, publication, or paid activation. Check the account's issued key, subscription state and documented base URL before manually re-running the probe.

Official docs: https://docs.apilayer.com/marketstack/docs/api-documentation ; https://marketstack.com/pricing . Assume free-tier 100 requests/month, one year EOD, non-commercial use until account entitlement and retention/display rights are verified.

## Admission contract for future collector

- Existing persistent-official collection and shared cache lease; no new recurring workflow. Disabled until successful auth and explicit private retention/display eligibility.
- Twelve Data native deep histories and Massive completed close fallback remain unchanged. Marketstack is a last-resort completed US equity/ETF source, not a real-time quote or cash index source.
- Separate provenance and provider-close/adjusted-close basis. Require exact symbol and MIC, expected completed session, finite positive OHLC, consistent OHLC bounds, unique dates and recent-session coverage. No mixing or appending different provider histories into Twelve Data history. Do not replace long history with a shorter series, falsely mark EMA warm-up ready, or admit a short series to frozen Quant.
- One symbol per request; at most one missing-symbol request per existing collection invocation; reserve before network in the shared durable cache under lease, count failures, enforce maximum 90 requests per UTC calendar month and 3 per day locally (including retries; external/manual usage not covered). Account-wide quota needs verification. No automatic retry on 401/403/429; manual recovery only after resolving access. Never log token-bearing URL or response payload.
- If admitted, source-dated private observations may supplement missing short-window returns and price validation, never silently overwrite healthy native technicals. Health distinguishes authentication, quota, stale data, missing coverage and entitlement. No public raw prices or derived display without verified redistribution rights.
- Activation requires fixture tests, one authorized private live sample, budget/lease verification, cache readback, and regression tests for long histories and source isolation. Not implemented or activated by this document.
