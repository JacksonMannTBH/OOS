# Elite rider backend

## iPhone shared speed — December 8, 2026 (phone build 260)

The owner reported visible iPhone riders without a Speed row on another iPhone.
Native presence uploads required speed accuracy <= 3 m/s, while the local live
speedometer did not. Removed that extra precision cutoff for informational live
sharing. Negative/non-finite speed or accuracy and speeds over the API limit
remain excluded; visibility, the speed-sharing opt-in and local privacy hold
still apply. Recorded peak-speed filtering is unchanged. This fixes a confirmed
code-path mismatch, but the affected phones' actual GPS readings have not been
captured, so the reported incident's cause is not yet established.

Swift policy tests, native syntax parsing, ten rider API/feed tests and the
WebKit rider card check passed, including 0 MPH and removal of withheld speed.
The live AWS Features code hash matches the previously inspected bundle; no
backend change was made for this fix. At the owner’s request, build 1.0.5 (260)
was subsequently compiled, signature-checked, installed over the existing iPhone
app and launched successfully. It also includes the brighter off-state Elite
toggles and retains free Elite testing. No TestFlight upload was made. Live
phone-to-phone speed confirmation remains outstanding. Installation receipts:
`.local/phone-update-260/`.

## AWS Elite subscriptions — December 7, 2026

Build 1.0.5 (248) enables Elite in TestFlight with real StoreKit purchases and
AWS verification. The monthly product is `live.outofsight.elite.monthly`,
US $9.99 with no trial. Migration 3 removes the case-insensitive unique-name
index; display names may repeat, while installation capabilities and internal
profile IDs still establish identity. Profile IDs are never displayed in the UI.

Sharing still replaces the current position at most once every ten seconds,
expires it within 45 seconds, and cleans expired rows every minute. No ride
history is uploaded. Purchase restoration grants access to a new installation
without restoring its old profile.

See [Elite subscription setup](elite-subscriptions.md) for Apple configuration,
verification, deployment receipts, and the TestFlight review status. The AWS
section below and historical implementation notes describe earlier deployments.

## Current client and icon contract — December 10, 2026

- Build 293 preselects map visibility and speed in new Elite setup drafts.
  Saving the first username submits the selected preferences together. A named
  profile retains its saved choices. Ride presence still requires an active
  ride and verified Elite status.
- AWS icon set 3 includes Sports car, Truck, Cheese, Motorcycle and Dog.
  Migrations 005 and 006 extend the allowlist. When a client requests an older
  icon set, the API supplies Eye for icons unavailable to that client.
- The iPhone live publisher uses the current speedometer sample in m/s, within
  0–150 m/s. An omitted speed clears the receiver's previous speed. The recorded
  peak retains its separate accuracy rules.

## Scheduled simulated riders — December 9, 2026

The AWS rider feed adds these riders to map snapshots within the requested
viewport. Each runs once per day in Pacific time, moves at 45–90 mph, and
expires at the end of the route. The API marks their records as simulated.

| Rider | Route | Daily start |
| --- | --- | --- |
| RainCityR6 | Edmonds to Kent | 7 a.m. |
| NarrowsNinja | Gig Harbor to Fife | 8 a.m. |
| SoundSide600 | Ruston to Kent | 9 a.m. |
| PNWGixxer | Olympia to Tacoma | 10 a.m. |
| FerryFZ | Edmonds to Kent | 11 a.m. |
| WhatsRuston | Ruston to Kent | Noon |
| TacomaTriple | Olympia to Tacoma | 1 p.m. |
| S1KStunt | Edmonds to Kent | 2 p.m. |
| SouthSoundZ | Gig Harbor to Fife | 3 p.m. |
| 750Yana | Gig Harbor to Fife | 4 p.m. |
| SUSCBR | Olympia to Tacoma | 5 p.m. |
| CascadeCBR | Edmonds to Kent | 6 p.m. |
| Fogline750 | Gig Harbor to Fife | 7 p.m. |
| RustBeltR1 | Ruston to Kent | 8 p.m. |

The fixed road paths were generated with [OSRM](https://map.project-osrm.org/about.html)
from [OpenStreetMap data](https://www.openstreetmap.org/copyright).
The Features Lambda was updated from its verified live bundle on OOSDEV with
artifact `iphone-services/scheduled-riders/8c30bcbf57bbd62c2b8b126c9aa2b4846ee19ab2161053cda1431a229011e910.zip`
in `oosdev-backend-assets-267924476591-us-east-2`. No schema migration is needed.

## AWS current-ride totals — December 6, 2026

The iPhone uses the AWS `rider-service` API. Optional `distanceMeters` and
`durationSeconds` travel with ten-second presence updates,
directly from the active native recorder's accumulated distance and elapsed
time. No saved rides or route points are read or uploaded for these fields.
Visibility controls these totals; speed retains its separate opt-in.
The iPhone also reads the feed every ten seconds while a rider layer is visible.
Expiry checks remove stale markers promptly without re-rendering unchanged data.

AWS migration 2 adds the fields to the expiring presence row and the rider
card response. Ending/hiding a ride, revocation, or lease expiry removes the
totals with the position. Session ordering still rejects old updates. Older
clients can omit both fields; cards show a dash for unavailable totals.
Settings consent and Help describe the additional shared details.

The map icon has no name label. Tapping it opens the name, optional speed,
current-ride distance in miles, and riding duration. There is no close cross;
tap the map or the same icon to close the card. Zoom limits and icon sizing
remain unchanged. The local demo now sits southwest of the opening center
and displays 35 MPH, 18.4 mi, and 42 min; it is never published to the feed.

`schema.migrate({verifyOnly:true})` applies pending migrations and runs the
packaged synthetic SQL assertions inside a rollback-only transaction. Normal
invocation commits pending versions. Migration 2 was committed after the
rollback-only assertions passed; the assertions also passed after commit.

Deployment receipt: the companion CloudFormation update rolled back because
its downstream Lambda calls rejected the forwarded security token. Direct
Lambda code updates succeeded for the Features and Schema functions only.
Both now use `iphone-services/c370fc964afc4140884de1f6f15faff510c1ec34344325534e061f408aa0102d.zip`
in `oosdev-backend-assets-267924476591-us-east-2`, with code SHA-256
`w3D8lkr8QUCITeH28V+v9RDB7DQ0QyVTTgYfQIqgEC0=`.
The stack's ArtifactKey still points to the older bundle. A future stack
deployment must adopt this artifact or a newer compatible one before updating
code. The cleanup function remains on its unchanged prior bundle. Aircraft
ingestion and its schedules were not changed.

The older backend implementation and deployment notes follow for reference.

Elite profiles belong to one installation. There are no logins, email addresses,
recoverable accounts, account linking, profile transfers or recovery endpoints.
On iOS the 256-bit capability stays in the native Keychain with
`AfterFirstUnlockThisDeviceOnly` protection. An unbacked installation marker
rotates the capability after reinstall or device migration. Web views never
receive the capability. Browser-only profiles use local browser storage.

## Profile and access

The isolated `oos-riders` Edge Function uses the existing OOS project and public
client configuration. Private operations require both the publishable app key
and an installation bearer capability. The database stores only its SHA-256
hash. Neither a public profile ID nor a locally selected membership tier grants
ownership or Elite access.

Profiles have a case-insensitive unique username (1–20 letters, digits or
underscores), a bundled icon, visibility and speed preferences, and a
server-controlled `elite_until`. New profiles start hidden with speed sharing
off. An explicit confirmation enables visibility. The previous local preview's
name and icon can be imported after activation, without importing its
default-on visibility or speed switches.

Paid billing remains disabled. Approved test installations can be activated by
an administrator setting `elite_until` on the exact installation profile.
The native Debug membership selection additionally controls whether that phone
attempts sharing; it cannot grant backend access. Administrators can revoke
access by setting `elite_until=null`, which removes the active position.
Downgrades retain the saved profile and preferences.

## Sharing

The native ride recorder sends accepted GPS fixes while an active ride,
the locally enabled Elite tier, backend Elite access and visibility all permit
sharing. It reuses the shared background location service and uploads at most
once every five seconds. Samples older than 15 seconds, inaccurate samples,
invalid coordinates and invalid speeds are rejected. An unavailable GPS speed
is omitted; it is never represented as zero.

Only the latest shared position is stored. It expires within 45 seconds, capped
by the subscription access expiry. Clients remove expired markers even offline;
a separate minute cleanup removes expired rows. Ride routes and ride summaries
continue to stay on the device. Ending a ride or hiding the rider deletes the
current position. Sequence numbers, session identifiers, ended-session
tombstones, and serialized native requests protect against delayed updates.
End Ride saves locally even when networking fails, and the sharing lease still
expires. A successful server privacy change stays successful if caching or
Realtime delivery fails.

Native privacy holds take effect before a disable request is sent, persist
across launches, and clear only after an explicit successful enable. Thus a
failed offline save cannot restart visibility or speed sharing on reconnect.
Reset preferences stops rider sharing before clearing local settings and retains
the server profile's username and icon. Help and the in-app privacy text describe
the optional sharing behavior.

Disabling speed sharing clears the stored speed and excludes it from subsequent
snapshots and broadcasts, including delayed requests containing an old speed.
Enabling speed again waits for a new valid location sample.

## Maps and authorization

Home, main and Ride Mode maps show other visible Elite riders from zoom 5 up
to (but not including) zoom 11. Crossing the close-zoom cutoff immediately
removes rider icons and open popups, stops the rider subscription, and aborts
pending reads. Zooming back out fetches fresh riders; stale callbacks cannot
restore old markers.
This is a display restriction, not coordinate anonymization: the backend still
returns precise locations to eligible wider map views.
All membership levels can view these riders, matching the settings copy.
Nearby riders whose icons overlap share two individually outlined icons with
a count above them. The attached card scrolls through the individual riders.
It displays MPH when the rider shares speed. Icon artwork uses bundled paths,
and the map excludes the current installation's own marker.

Wide views use several bounded snapshot requests, each at most eight degrees
per axis and 200 riders. Single-area views can use private receive-only Realtime
rooms covering two-degree cells, up to 25 rooms. Coordinates are
broadcast from the server through ephemeral REST broadcasts and never through
stored database broadcasts or aircraft channels. Database broadcasts contain
only removal tombstones. A bounded 15-second snapshot reconciliation repairs
missed events. Hidden/backgrounded maps unsubscribe.

Both tables have RLS and deny direct anon/authenticated access. All rider RPCs
are invoker functions restricted to the service role. The Edge Function checks
ownership before invoking them. Registration has hourly per-bucket/global
limits; buckets are salted hashes and never store IP addresses.

## API

| Method and path | Result |
| --- | --- |
| POST /profile | Create or load this installation's private profile |
| GET /profile | Load this installation's private profile |
| PATCH /profile | Update username, icon or sharing preferences |
| DELETE /profile | Delete this installation's profile and position |
| POST /presence/start | Start a new sharing session |
| POST /presence | Accept a fresh, ordered location sample |
| DELETE /presence | Stop a specific sharing session |
| GET /riders?west=…&east=…&south=…&north=… | Bounded public map snapshot |

Client-supplied membership, owner IDs or credential hashes are never writable
profile fields. Profile deletion is an authenticated capability operation and
does not permit reclaiming a lost installation.

## Build and verification

`npm run build:riders-backend` builds `.local/cloud-functions/riders.js`.
Deploy that bundle as `oos-riders`, with gateway JWT verification off because
the handler implements its own app-key and installation authentication. Existing
project secrets provide the server credentials; no new secret ships to clients.
The additive migration is in `cloud-backend/supabase/migrations/`.

`npm run test:riders` checks authorization, validation, privacy responses, two
rider merging, stale updates and marker expiry. `cloud-backend/tests/riders.sql`
runs rollback-only PostgreSQL assertions against the actual database functions.
`npm run check:riders-backend` creates and deletes only its own temporary
installation; it never grants access, reserves a username or publishes a location.

The frontend also needs the new native plugin and a rebuilt packaged interface.
Existing installed builds do not start sharing as a result of backend deployment.
The aircraft supplier, ingestion worker and existing schedules are not modified.

## November 15, 2026 verification

The additive schema is applied to the existing OOS project and `oos-riders`
version 1 is active. The rollback-only database assertions pass in both a
disposable PostgreSQL instance and the live project. The live HTTP smoke check
passes and deletes its temporary installation. Live private-channel reception
was verified with a coordinate-free removal event, and anonymous client
broadcast injection was rejected. No test positions were published and no
approved installations remain from verification. Security advisors show no new
findings; the existing notification receipt table's informational notice remains.

All 261 app/backend tests pass. Chromium and WebKit checks run the actual rider
handler and database functions against two isolated native-bridge fixtures,
covering explicit consent, names, icons, optional speed, live hiding and name
conflicts. App and mobile type checks pass when excluding the existing unrelated
Play Store screenshot simulation type error. The packaged iOS simulator Debug
build passes. Physical-device GPS, locked-screen delivery and paid purchases
were not exercised. The frontend changes require installing the updated app;
there was no App Store upload or public website deployment.
