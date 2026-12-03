# Import 01 — Offline core

Pinned source: https://github.com/clydigital/alchemy-live-market-desk/tree/6ad12c061f3b246340e74591f0760a0e3a854eb0

Four core modules copied unchanged: EMA/SD, last band exit, US equity calendar and 4H parser. Existing numerical tests relocated; the legacy 4H web/owner/provider integration assertion is intentionally excluded because those Next.js files are not imported. Two independent exit tests added. No production data or secrets included.

The 4H parser is indicative, not a validated live signal; provider/chart parity is untested. NYSE calendar is official only for 2026–2028 per original source; other years fall back to an estimate. Non-US calendars, full daily adjacency validation, current quote/return contracts and persistent storage remain separate work. No scheduled market acquisition or publishing enabled. Keep all existing Bluebelly jobs running.

Acceptance: Node 22 offline regression suite passes; source import is identical; no network or app-framework dependencies in the imported core. Next: quote/bar provenance and freshness contract, then a bounded read-only provider/source audit. Do not move private research into the public repo.
