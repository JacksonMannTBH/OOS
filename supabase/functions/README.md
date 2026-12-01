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

The first-day measurement covers December 1 00:20:51.513 UTC through December 2
00:20:51.513 UTC, with the end excluded. For runs starting in that interval,
sum the `frames`, `unsuppressed_frames`, `skipped`, and `failed` fields in
`ingestion_runs.metadata.broadcast`. Count runs missing measurement separately.
Frame counts measure publisher sends. Supabase also meters subscriber deliveries.
The preceding 24 hours had 231,903 successful POSTs to the Realtime broadcast
endpoint; compare that count with POSTs over the same post-release duration.
An HTTP POST can contain up to four frames.

This repository and release process prevent accidental provider regressions;
an administrator can still bypass the process by deploying unrelated code.
