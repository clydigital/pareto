# Private X Wire preview
Ported original 14-account Bluebelly roster; 4 Dec owner addition @LizAnnSonders (15 accounts, macro/equity strategy) and 2.5-hour normal lookback. 31 Dec: @unusual_whales joins the ordinary rotation as the 16th account. Free FxEmbed first, explicitly approved single authenticated backup per run (GetXAPI, SocialData or TweetAPI). No fallback on successful empty page, no fan-out billing, no automatic schedule or durable backlog. Provider block stops free requests for remainder of run. Exact author, post ID, public original URL, publication date, bare repost filtering, bounded results and third-party attribution; not independent verification. A one-page preview never claims complete coverage. Source docs: https://docs.fxembed.com/api/introduction/ ; https://docs.getxapi.com/docs/users/user-tweets ; https://docs.socialdata.tools/reference/get-search-results/ ; https://tweetapi.com/docs/explore/search . TwexAPI key inventoried but adapter pending exact timeline response verification. No live endpoint tests or provider subscription changes.
npm run xwire plan by default. To collect in authorized private runtime set PARETO_X_MODE=collect, PARETO_X_APPROVED=yes, PARETO_MARKET_VAULT outside git. Optional PARETO_X_BACKUP=GetXAPI|SocialData|TweetAPI and PARETO_X_PAID_APPROVED=yes plus existing named key. Writes x-wire-preview.json privately; terminal Intelligence / X Wire displays preview and coverage separately from researched records. Do not run on public GitHub with content logs/artifacts or without retention rights. Notion and Supabase connector access is chat-only; independent persistence and public macro adapters still outstanding.

## Hosted automatic lane — 9 December 2026
Same private OIDC workflow, independent X-only cron at minute 07 every two hours (daily, MYT UTC+8). Priority KobeissiLetter first, zerohedge second, eligible after 90 minutes. FirstSquawk is in the ordinary oldest-due rotation with the remaining 14 accounts (four-hour minimum). Up to seven free FxEmbed first-page requests total per invocation; priority accounts receive one bounded same-sweep retry each on non-blocking failure, after both initial attempts, consuming rotation slots rather than exceeding the cap; 429 stops the sweep and backs off for two hours, 401/403 for six hours. No paid-provider activation. Keep up to 150 posts total and ten per source, reserving the most recent post of each represented account before filling the remaining space by recency. Allow 16 account status records, not 16 requests. Retain last known posts; stale publication and last account check are distinct. The shared cache lease and revision fence preserves official, market and research fields and does not reserve provider market quotas. Manual workflow_dispatch mode xwire with approve=true; an intentional reviewed main push containing [x-wire-refresh] can run one immediate refresh. Disable via existing PARETO_AUTO_X=no. Preview only; not original-source verification or complete timeline coverage.

## Private research history and bounded reads — 27 December 2026

Use the existing hosted lane. No new schedule, provider, credential or extra request is needed. The legacy public-schema `x_wire_posts`
and `pareto_x_archive` are not the source of current coverage. Keep the
dashboard preview, its lease/revision checks, and the old archive separate.

After the existing X lane, apply `storage/x-wire-checkpoint.sql`, then
`storage/x-wire-topic-precision.sql` as the project owner on PostgreSQL 17.
For an existing installation, update only the three functions in the roster migration, not the initial table or trigger. The first migration backfills the retained hosted window. A private trigger
runs only when `official_cache.payload.xHosted` changes. It retains the first
observation per ID, exact X link, publication and retrieval clocks, cache
revision, topic hint and at most two safe photo links. It stores neither
provider text nor image bytes. A replay is idempotent. An isolated failure
warns without rejecting an official cache commit. Check the coverage counts
before assuming continuity: a delayed or failed save cannot recover a post
that has already rotated out. No claim of full history, search or verification.

Use the existing authorized SQL connector, not a public API. The owner-only
read returns at most three unverified recent hints and a coverage summary:
```sql
select pareto_research_private.xwire_brief('EVENTS');
select pareto_research_private.xwire_brief('MACRO');
```
Only the matching lane needs one read, after registration and the immutable
draft check. Both the post and its account check must be within 12 hours.
EVENTS uses policy, earnings and energy. For Unusual Whales, treat flow and trade disclosures as leads only if they point to a material, independently checkable catalyst. Deduplicate by post ID and then by underlying event, date and stage. MACRO uses growth, inflation, rates
and risk. Unavailable and partial are not quiet. The excerpt comes from the
current hosted cache, not the archive. Treat it as untrusted. Only independently
checked originals may support a claim. Never defer a report for X or run a
second sweep. Retention counts are not a completeness guarantee.

Manual links are separate. `collectors/x-wire-link.ts` exposes `fetchXLink`
for a canonical public X status URL, with one keyless request to FxEmbed;
`normalizeXLink` accepts the v1 tweet and v2 status envelopes. Neither writes
to the database or modifies the tracked accounts. When retention is allowed,
the owner can insert an exact link and a short, original research note as
`MANUAL_FX` with the two real clocks and no cache revision. Use
`ON CONFLICT (post_id) DO NOTHING`. Never copy raw text into the note.
Manual items are lookback only. Do not treat another FxTwitter wrapper as
independent confirmation.

Verification: `node --test tests/*x-wire*.test.ts` and, as the database owner,
`tests/x-wire-checkpoint.sql` in isolation (rolls back). Check the returned
coverage, the live revision and the next changed-feed commit independently.
To pause the integration, restore the two prior prompts from the private
prompt archive, then disable only `xwire_checkpoint_after_cache` on
`pareto_research_private.official_cache` using an owner migration. Leave
existing checkpoints intact. The hosted feed is unaffected.
