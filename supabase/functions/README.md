# Aircraft backend

The versioned `oos-ingest`, `oos-app`, `oos-api`, and `mobile-api` bundles are the
canonical source for their deployed functions in project `ohhixakjamjocgmatbha`.
They preserve production behavior absent from the older Netlify application.
Do not regenerate these bundles from an older checkout or a cached chat artifact.

Ingestion queries adsb.fi `/api/v2/icao/` in batches of up to 1,000 unique aircraft,
with at least 1,100 ms between request starts and a 15-second scheduled cycle. Stored observations and the
active flight trail remain available during feed gaps. `source_ok` continues to
report freshness separately. The parser still rejects stale upstream samples.

Before deployment, fetch the latest main branch, reconcile any newer live
function changes, commit the change, and run:

```sh
node scripts/prepare-aircraft-deploy.mjs oos-ingest /tmp/aircraft-deploy.json
```

Submit exactly the generated payload using the Supabase deployment tool with
the connected OOS account. The preparation command checks provider URLs, runs
tracking/provider regressions, rejects stale checkouts, and requires committed
backend files. The same checks run in GitHub Actions on pushes and PRs.

The scheduler calls `public.queue_aircraft_poll()` through `oos-aircraft-30s`.
Authentication uses the `aircraft_ingest_token_hash` setting and Vault secret
`oos_aircraft_ingest_token`. The worker lease is `aircraft-ingestion`.
Previous credential-setting names have been removed: stale bundles cannot
authenticate to ingestion using the old configuration.

Release on November 4, 2026: ingestion v14, app v12, API v10, mobile API v6.
The previous provider's ingestion/health logs were deleted at the owner's
request. Flight coordinates were retained with neutral historical source tags.
Provider attribution links to https://adsb.fi/ and its published terms.

On November 30, 2026, ingestion v19 shipped from commit `f6f0b69`.
The deployed source matched the prepared payload. The scheduled poll at
23:46:46 UTC succeeded with source `adsbfi`, checked 1,111 aircraft in two
provider batches (1,000 and 111), and stored 19 positions. The scheduler
remained active at 15 seconds.

On November 30, 2026 at 4:20:51 p.m. Pacific, ingestion v20 shipped from
`6839c64`. Its deployed source matched the prepared payload. It sends a v2
state update immediately when the aircraft snapshot, feed health, or trail
changes. On the typical 15-second schedule a quiet state gets the third tick
as a keepalive. Each sent frame uses the existing receiver format.
The publisher retains each state's last delivered cursor in the service-only
runtime cache, and bridges skipped cycles only when it has examined all of them.

Jackson ended the comparison at 01:26:59 UTC on December 1 after 66 minutes.
Across 263 successful adsb.fi polls, OOS sent 8,552 frames versus 17,621
for unconditional broadcasts of the same data. It skipped 7,622 state updates
and recorded zero state-delivery failures. These counters cover publisher
sends. Supabase meters subscriber deliveries separately. Ingestion v21 from
`dfc9899` retired the comparison counters and retained quiet-state suppression.

On November 30 at 7:46 p.m. Pacific, ingestion v22 shipped from `c097da2`
with migration `20261201034512_aircraft_ingestion_reads.sql`. Ingestion reads
the fleet's current state in one service-only RPC. Workers check a transactional
catalog revision each poll and reuse their cached rows on a match. Changes to
aircraft or performance profiles invalidate the revision in the same transaction.
A parity check matched all 1,111 catalog and current-state rows, and a rollback
test verified invalidation by both tables. The deployed bundle matched the
prepared payload. The 03:46:21 UTC scheduled adsb.fi poll on December 1
succeeded for 1,111 aircraft and stored 16 positions.

The shipped receiver rejects frames above 24,000 UTF-16 code units. A captured
California snapshot decoded at 24,000 and failed at 48,000. A larger wire
format requires explicit receiver support and a compatible rollout.

This repository and release process prevent accidental provider regressions;
an administrator can still bypass the process by deploying unrelated code.
