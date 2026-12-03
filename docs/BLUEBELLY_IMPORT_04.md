# Import 04 — Divergence radar

Source: https://github.com/clydigital/alchemy-live-market-desk/tree/6ad12c061f3b246340e74591f0760a0e3a854eb0

Imported full numerical radar and legacy regression suite. Only type imports changed to a portable minimal contract; no Next.js runtime dependency. Covers relative return gaps, adjacent 5-session acceleration, 20-return correlation comparisons, descriptive historical percentiles, rates and breadth with distinct units. Legacy thresholds/scores are research heuristics, not significance or a trade recommendation.

Pilot ETF bridge accepts current single-source histories only, maps exact ETF identities to legacy aliases, and trims to contiguous officially scheduled session tails. No stale or duplicate pilot history, no fake macro/breadth observations, no mixed-unit subtraction. Results are indicative until provider adjustments and source parity are validated. Not all radar pairs are covered by the 25-instrument pilot; missing coverage remains explicit. Legacy rate/breadth modules are fixture-tested but not connected to providers.

No live requests, credentials, storage, deployment or scheduling changes. Next: read-only source capability and private persistence audit before a shadow collector run.
