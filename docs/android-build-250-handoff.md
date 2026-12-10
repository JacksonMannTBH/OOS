# Android handoff — OOS features through phone build 293

Updated December 10, 2026. Continue using **`codex/android-build-250-handoff`**.
The filename and branch are retained so existing Android checkouts can pull the
update. The previous handoff ended at build 274 (`c049d37`).

Latest phone reference is **OOS 1.0.5 (293)**, installed and launched on the
owner's iPhone. It uses paid Apple Elite access. TestFlight build **259** is the
earlier store-disconnected tester reference. The owner confirmed live speed
sharing worked on their separate Android build.

This handoff carries the shared UI, rider feed and native reference source.
The checked-in Android baseline still needs the native bridges listed below.
Preserve any Android billing, sharing and backend implementation already
present in the Android checkout when merging this branch. See the
[build-234 handoff](android-build-192-handoff.md) for gauges, fonts, calibration
and pig sightings.

## Changes in builds 275–293

- **Elite Settings** puts Map icon first, Username below it, then On the map.
  A new Elite profile starts with both sharing switches on in a local setup
  draft. Riders can turn either off independently and resume the draft after
  reopening. The first username save commits the selected settings together,
  with **Save and share** when map visibility is on. Presence still requires
  an active ride. Existing profiles keep their saved choices.
- **Profile icons** add Sports car, Truck, Cheese, Motorcycle and Dog. Their
  artwork and display scales are shared across the picker, map and rider
  cards. AWS reads use `iconSet=3`. Older clients get the Eye fallback for
  icons they cannot draw. See migrations 005 and 006 for the backend allowlist.
- **Shared speed** on iPhone uses the current location fix's speed, the same
  sample the speedometer uses. Accept finite values from 0 through 150 m/s.
  Keep the stricter accuracy filter for recorded peak speed, and keep the
  independent sharing setting and persistent privacy holds. Confirm Android
  publishes the same current reading its speedometer shows.
- **Color Mode** applies the saved color at startup during native verification
  when the last verified Elite expiry is still in the future. Changing colors
  with active Elite access applies immediately. A confirmed inactive status
  restores Default and keeps the saved selection for renewal. The local expiry
  only controls appearance. Loaded map tiles pick up the current palette.
- **Home and Start Ride** include the No Eyes / loading polish and a single
  soft shimmer that moves with side tilt and forward/back pitch. Android uses
  the static highlight until the native tilt bridge is available. Reduce
  Motion suppresses the effect.
- **AWS feed reference** includes the existing scheduled simulated riders.
  This is independent of the local development-only dummy marker. See the
  [backend notes](elite-backend.md#scheduled-simulated-riders--december-9-2026).
  The handoff does not deploy a backend.

## Builds 261–274 (historical)

- **Rider map pins:** riders are visible at zoom **5 ≤ zoom < 11**. The feed splits
  wide views into bounded snapshots and preserves the existing expiry and stale
  callback rules. Nearby overlapping riders share a pin that displays two
  individually outlined icons and the total count above them. Each grouped pin has
  a 44 × 44 CSS-pixel tap target. Zooming in separates the riders when their
  projected positions allow it.
- **Rider cards:** the 224 CSS-pixel card scales down on compact maps, stays
  centered above the pin, and pans the map into view when opened near an edge.
  Large groups scroll through individual rider profiles. Speed, Distance and
  Duration have separate label/value columns. A duration such as `1 hr 42 min`
  stays together when its column moves to a new row. The Elite tag opens
  Membership when memberships are enabled.
- **Elite styling:** the Settings membership banner, membership dialog, Home
  Become Elite action and rider tags use holographic accents and white text.
  Become Elite sits beside Start Live Tracking once the membership status is
  ready for a Free user and native Live Tracking is available.
- **Pricing:** the paid slider omits the two printed endpoints and displays the
  selected localized monthly amount. The nine U.S. Apple options are $9.99, $15,
  $20, $25, $30, $35, $40, $45 and $50. Each grants the same Elite entitlement.
  The Android purchase implementation needs Google Play products and
  store-aware AWS verification. See [Elite subscriptions](elite-subscriptions.md)
  for the Apple configuration and migration 004 deployment record.
- **Start Ride:** the button is solid gold with a pale shimmer. The iPhone moves
  the shimmer with foreground-only Core Motion tilt, in rendered screen
  coordinates. Android currently displays a static highlight. Reduce Motion
  suppresses it. The iPhone bridge in `ScreenAwakePlugin.swift` and
  `lib/hooks/useRideButtonTilt.ts` are the reference for an Android sensor port.

## Builds 251–260 (historical)

- **Live shared speed:** the iPhone sender no longer requires GPS speed accuracy
  <= 3 m/s to publish otherwise valid current speed. That stricter cutoff stays
  in recorded peak-speed filtering. `SharedLocationPolicy.sharedSpeed` rejects
  negative/non-finite speed or accuracy and values above 150 m/s. Keep Android's
  native validity checks, explicit speed opt-in and persistent privacy hold;
  do not copy the iPhone numeric accuracy cutoff into Android live sharing.
  `speedMps: 0` must display **0 MPH**; an omitted speed removes the previous
  value immediately. The receiver still converts m/s to MPH. Swift and WebKit
  regressions cover these cases; no backend contract change is required.
- **Off-state toggles:** Elite sharing switches use a brighter neutral gray track,
  light border and white knob when off. On uses the selected accent; genuinely
  disabled controls retain reduced opacity. This is shared CSS.
- **Elite testing:** `OOS_ELITE_TESTING` is an explicit iPhone-only tester build.
  Activate Elite Testing redeems an expiring invitation through authenticated
  AWS `POST /rider-service/testing-membership`; it enables real rider profiles
  and sharing. The private invitation is supplied via an ignored local xcconfig,
  never Git. Campaign deadline: March 8, 2027. Standard paid builds retain their
  store verification. The JS `storeDisconnected` flag alone cannot grant access.
  Android still needs its native identity/App Check/entitlement bridges; this
  handoff does not enable free testing or Google billing on Android.
- **Elite Settings availability:** explicit membership-enabled builds include the
  menu and route even when membership preview is false. The native release check
  rejects an Elite bundle missing the route. At the time, sharing had to be configured after saving a username.
- **Purchase panel:** store-connected mode offers a monthly support-price slider
  using only available verified products, with no silent price substitution.
  Purchase remains tappable when cached product lookup is empty, and explicit
  action errors allow retry. Quiet background lookup does not add retry/error
  controls. Disconnected testing replaces pricing/renewal/restore UI with free
  activation. By build 260 the owner was still using the tester activation path.
- **Other shared updates:** first-run Home introduction, compact Recent Rides
  control, existing Start Ride shine, optional AI label on share images, share
  generation feedback, route endpoint sizing and membership banner shimmer.
  Introduction persistence and behavior are in
  `docs/app-introduction.md`.
- **Takeoff notification copy:** shared copy and AWS patch reference restore
  Plane Above / Heli Above with the tail in the body. Keep existing delivery,
  exclusion and expiry behavior; see `docs/aws-notifications.md`.

The source includes references for AWS tester activation and support-price
migration 004. Future AWS stack updates
must preserve the live tester invitation hash/deadline and directly patched
artifacts. **ADSB.fi remains the selected aircraft supplier**; preserve the live
schedule and legacy resource names, including names containing `adsblol`.

## Start on the Android machine

Keep local Android changes committed on their current branch before switching.
Do not discard them or overwrite local signing/Firebase configuration.

```sh
git fetch origin
git switch --track origin/codex/android-build-250-handoff
npm ci
cd mobile
npm ci
npm run typecheck
npm run sync
npm run open
```

If the branch is already checked out, use `git pull --ff-only` instead of
`git switch --track`. If Android native implementation exists on another
branch, merge this handoff into that branch and preserve its native work.

Use **`mobile/android`** (Capacitor), not the older root `android/` TWA project.
Retain the Android machine's `google-services.json`, SDK configuration and Play
upload key. Checked-in Android versioning remains `versionCode 7` /
`versionName 1.1.5`. Use the highest uploaded Android version code in Play
Console to select the next Android version.

The commands above validate the current **baseline**, not Elite parity. Normal
`build:web`/`sync` still strip membership screens and native billing, while the
new shared paid settings fail closed. Do not ship this combination: Nationwide
Map, Color Mode and Distance colors would be locked without a working purchase
flow. Add an explicit Android distribution mode after implementing billing and
AWS access; do not use iOS `elite-testflight` or developer `membership-preview`
as a substitute. Preview mode does not implement Android billing or GPS.

## Feature contract to reproduce

| Area | Required behavior and source |
| --- | --- |
| Home eye | Active Air Support uses `public/icons/active-air-support-eye.gif`, unchanged including its blink animation and transparency. No-aircraft Home keeps the closed-eye/no-aircraft mark. `components/DashShell.tsx`. |
| Ride sharing | Share image matches the app's ride summary via `RideSummaryContent.tsx`. Borderless share box; no Story/Post selector; no visible Share Ride or Ride summary heading; button says Share. Large centered OOS logo/name above the stats. Route and Top speed remain optional. Current export is one 1080×1920 PNG; `RideShareDialog.tsx`, `lib/ride-share-card.ts`, `app/globals.css`. |
| Membership | Free and Elite only; do not recreate a paid Pro tier. Retain internal `pro` compatibility fields where required by existing bridge contracts. Core recording, history, stats, Live Tracking, takeoff notifications, sharing a saved ride, and aircraft paths stay free. |
| Elite features | Elite rider profile/icons/visibility plus Nationwide Map, Color Mode and Distance colors. `lib/membership-features.ts` is the shared access definition. The default color-mode label is Default (stored ID remains `color`). Free uses selected-state aircraft and default palettes. Saved paid choices survive expiry and become effective again on renewal. |
| Purchase panel | Elite starts at US $9.99/month with no trial. Use localized verified store pricing and grant the same access at each configured amount. Restore Purchases, Terms and Privacy align on one row where space permits. The first-visit panel waits for ready membership, shows once for Free users, and closes with Not now. Preserve `oos_elite_welcome_seen_v1` across upgrades, cache clearing and Reset preferences. |
| Rider map markers | Other riders appear at zoom **5 ≤ zoom < 11**. Individual icons scale down on zoom-out. Overlapping riders use two individually outlined icons with a total count. Rider names appear in the card. Crossing a cutoff immediately clears markers, cards and the feed, including late callbacks. |
| Rider cards | Open centered above the pin. Grouped cards scroll through each rider. Show the visible name and tappable Elite tag, optional speed, current-ride distance and duration. Keep units with values. Tap the map or the same pin to dismiss. `components/RiderLayer.tsx`. |
| Rider data | Send and read current rider data every **10 seconds** while applicable; preserve expiry checks between reads. Distances/durations come directly from the active recorder, not saved history. First-time Elite setup preselects visibility and speed in a local draft. Save and share commits the chosen settings with the username. Existing profiles retain both saved settings, and each switch can be changed independently. |
| Rider identity | Duplicate display names, including case variants, are allowed. Existing validation still permits 1–20 letters, digits or underscores. Internal IDs/capabilities identify installations. No profile recovery/account system is requested. Restoring a subscription restores access, not the old profile. |
| Retention | One latest position per rider, replaced on accepted updates; 45-second lease and minute cleanup. End Ride/hide/revocation removes presence. No route history upload. Private rider reads use `no-store`; do not put positions in a public CDN cache. |
| Privacy cutoff | Zoom hiding is a display rule. Coordinates returned to eligible wider map views are still precise; do not describe this as anonymized/blurred location. |
| Map performance | Preserve aircraft glide/independent rotor animation from build 234. Status polling must not serialize/transfer saved routes every two seconds. Recorder `status()` returns an active summary; `history()` returns summary rows; `ride({id})` loads the full route on demand. History/serialization runs away from the main UI thread. `RideRecorderPlugin.swift`, `Shared/RideHistory.swift`, `lib/ride-recording.ts`, `components/RideHistory.tsx`. |
| Other retained behavior | Preserve map opening/return behavior, direction cones, saved preferences, share branding, fonts, gauges, calibration, pig sightings/sound/credits and ten recent summaries/lifetime stats from the earlier handoff. The old speed-warning overlay/admin flag and membership NEWS announcement are removed. |

The dummy rider is excluded from distribution. `membershipPreview` and
`testRider` must both be false, and native developer entitlement overrides must
be absent. All membership levels can view eligible visible riders once the
real rider layer is included; publishing one's own position requires Elite.

## Native Android work, in implementation order

### 1. AWS access and native installation identity

The iPhone uses `https://d2izaq511vfml5.cloudfront.net/api`. Android currently
still uses `mobile/backend.json`, the legacy transport and Realtime. AWS
selection in `lib/apple-backend.ts`, `mobile/frontend/network.ts`,
`lib/live-data-client.ts`, `lib/rider-feed.ts` and `mobile/vite.config.ts` is
iOS-specific. Changing the endpoint alone is insufficient.

Implement the `OOSBackend` bridge for Android: App Check token refresh plus
installation identity/capability in appropriate native secure storage. Register
the Android Firebase app/Play Integrity configuration and allow its verified
app ID on the AWS endpoints. Generalize the platform gates and build aliases,
remove Android's legacy client transport from the new AWS bundle, and add an
Android equivalent of `mobile/scripts/check-ios-backend.mjs`. Keep capabilities
out of UI/logs and purchase proofs in native/backend flows. Existing push uses
`X-Firebase-AppCheck` and `X-Installation-Token`; private rider operations use
the native installation capability. Read `Shared/AppBackend.swift` and
`RiderSharingPlugin.swift` for the actual contracts.

Verify aircraft feeds/trails/catalog, state and nationwide maps, police
sightings, notifications and rider endpoints against AWS. Public CDN delivery
of aircraft data does not authorize caching rider profiles or positions.
Maintain the ADSB.fi-only ingestion supplier and existing schedules/lease names.
This source handoff deploys no ingestion workers or backend migrations.

Firebase setup reference:
[App Check with Play Integrity](https://firebase.google.com/docs/app-check/android/play-integrity-provider).

### 2. Google Play subscriptions and AWS entitlement verification

There is no Android `OOSPro` plugin or Play verification endpoint in this
snapshot. The included verifier in `cloud-backend/aws/apple-subscriptions.mjs`
accepts **Apple** transactions; it cannot verify Google purchase tokens.

Configure the Google Play monthly Elite product/base plan with the same
US $9.99/no-trial offer. Implement native `status`, `purchase`, `restore` and
`manage` behavior matching `lib/pro-access.ts`, with Google-specific customer
copy and subscription-management destinations. Report pending/cancelled
purchases correctly. Add server verification of Play purchase tokens, purchase
acknowledgment, and Real-time developer notifications with authenticated,
idempotent processing. Map Google state into a store-aware entitlement model;
handle expiry, grace, cancellation, refund/revocation and restoration. Keep
Apple purchases/callbacks working. Never grant Elite from a JavaScript flag,
client-provided tier, display name or unverified purchase token.

Use Play license testers/internal testing for purchase/restore validation.
TestFlight testers and Apple's sandbox are not Google Play test setup.
[Google's backend integration guide](https://developer.android.com/google/play/billing/backend)
is the starting reference for purchase verification and RTDN.

After these bridges work, add an explicit Android Elite build configuration
with membership enabled, preview/test rider disabled, and valid Google billing.
Review Apple/iPhone-specific paywall and error strings, including
`lib/ride-image-share.ts` and `lib/ride-recording.ts`, before Android release.

### 3. Recorder, background location and ongoing notification

`MainActivity.java` is still a plain Capacitor activity; the custom native
plugins below do not yet exist on Android. `hasRideRecorder()` and
`hasNativeLiveTracking()` still require iOS. Implement/register the bridges
before widening those platform checks.

| Bridge | Contract/reference |
| --- | --- |
| `OOSRideRecorder` | Summary-only `status()` and `history()`, on-demand `ride({id})`, explicit start/finish/delete, ten saved summaries/routes and lifetime stats. Match current TypeScript types and Swift history migrations. Keep parsing/route serialization off the main thread. |
| Motion methods | `gForceStatus`, `leanStatus`, calibration, independent peak resets and configuration. Normalize Android sensor axes; retain 200 ms peak confirmation, fresh-reading limits and the `lateralReference: "load"` migration where applicable. Previous handoff and `docs/ride-motion.md` define gauges/calibration. |
| Start Ride shimmer | The iPhone's `watchButtonTilt`/`clearButtonTilt` bridge reports screen-relative `horizontal` tilt and `depth` from pitch on Home. Android shows the static CSS highlight until it has a sensor bridge. Normalize both landscape orientations and respect foreground visibility and Reduce Motion. |
| `OOSLiveTracking` | Android ongoing aircraft notification with current distance/status, update time, exclusions and effective colors. Preserve stale observation timestamps, landing/expiry handling and unavailable-data behavior. ActivityKit/Dynamic Island/CarPlay are iPhone references, not Android functionality. |
| Location/UI support | Equivalent shared location ownership, foreground-only map/preflight/police fixes, orientation/wake and permission handling. Wire native implementations before claiming support. |

Background location is allowed only while **an active ride OR explicit Live
Tracking** is running. Start Ride automatically starts Live Tracking if off;
End Ride stops only the Live Tracking session that ride started. A manually
pre-existing Live Tracking session survives End Ride. With neither active,
background GPS must stop. Map navigation, launch, push delivery, purchases,
profile edits, widgets and preferences must not start background GPS. Rider
sharing consumes ride fixes and must never own a third GPS session. Live
Tracking alone must not publish the rider's position. Motion pauses in background.

Port the policy matrix and late-callback/stop-order cases from
`docs/background-location-audit.md`, `SharedLocationServiceTests.swift`,
`LiveTrackingRecoveryTests.swift` and `lib/ride-live-tracking.test.ts`.
Account for Android lifecycle/permissions using a user-started location
foreground service; do not revive tracking from boot/push without user intent.
Consult [foreground service restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)
and [required service types](https://developer.android.com/about/versions/14/changes/fgs-types-required)
when implementing target-SDK behavior. Do not copy iOS permission declarations.

### 4. Rider sharing, PNG sharing and notifications

Implement `OOSRiderSharing` with native capability storage, ordered session
requests, persistent privacy holds, ten-second presence updates and immediate
stop/removal. Require an active ride, verified Elite entitlement and explicit
visibility saved by the rider. Keep first-setup switches local until the
username and selected sharing preferences are saved together. Hide/speed-off
must take effect locally before network completion
and stay off through offline/relaunch/retry. Route history must stay local.

Implement `OOSRideShare.shareImage({base64})` using Android's share sheet,
bounded PNG input, a temporary content URI and cleanup. Current web output is
1080×1920; the iPhone bridge also accepts the older 1080×1350 format for
compatibility, which is not a reason to restore the removed Story/Post UI.
Test cancellation/retry and file access; do not rely on a WebView download as
the native share implementation. Image rendering uses the same summary DOM
and route map, including normal map tile requests; it does not upload the ride.

For takeoff notifications, complete Android FCM registration/refresh,
permission/channel behavior and AWS registration, settings, test delivery and
notification-tap routing. Android currently has Capacitor Push Notifications
dependencies, but that is not proof of AWS end-to-end delivery. The iPhone AWS
push path and federation setup are described in `docs/aws-notifications.md`.
Keep existing live clients' registrations and delivery working during rollout.

**Notification recall after landing was researched only. It is not implemented
in build 250 and is not a completed feature in this handoff.**

## Backend deployment cautions from the existing release

`cloud-backend/aws/` includes feature-service, subscription and schema source
and public Apple root certificates, not private Apple/Google credentials.
The base AWS aircraft/HTTP/delivery source is not fully present in this repo.
The notification federation patch operates on an existing bundle; reconstruct
or obtain the actual source before a new full backend deployment.

Read `docs/elite-subscriptions.md` and `docs/aws-notifications.md` before any
future stack update: deployed Lambda artifacts were updated directly, while
CloudFormation still references older artifacts. Reconcile those references
and the Apple secret/IAM configuration before deploying Android additions, or
an old template could remove current subscription/push support. Historical
Supabase rider notes/initial migrations describe unique names, five-second
updates and admin-granted Elite; the newer AWS migrations and this contract
supersede those behaviors. Do not reapply historical migrations to live data.

## Validation and Android release checklist

### Build 293 handoff validation

Mobile TypeScript, 285 shared unit tests, 13 rider API and simulated-feed
tests, and 18 AWS reference tests passed. The WebKit checks passed for
first-time sharing and saved opt-outs, Elite display settings, the two-axis
shimmer and rider markers. The rider-map checks also passed in Chromium.
The AWS service reference bundles successfully with the existing CommonJS
warning for the fallback path used outside Lambda.

The normal Android web build and Capacitor sync passed. All 216 generated
web files match their packaged copies, with 218 Android assets including
Capacitor files. The package uses legacy transport and has membership,
preview, the local dummy rider and tester activation disabled. Native Gradle
and physical Android verification remain open. Build and test receipts are
in `.local/android-handoff-293/` on the release Mac.

### Previous build-274 validation (historical)

Mobile TypeScript, 284 shared unit tests, 10 rider API tests, rider feed timing,
WebKit and Chromium rider map checks, and the Apple paywall regression passed.
The visual checks cover pin grouping and separation, the count and tap area, the
card attachment point, zoom cutoffs, and expiry. The shared UI preview also
builds with the real membership and rider components available for development.

The standard Android web build and Capacitor sync passed. All 216 generated
files match their Android copies, with 218 total packaged files. The standard
package uses the legacy transport and its release flags exclude membership,
the rider layer, preview, the dummy rider and tester activation. The shared UI
preview is separate from that package. A native Gradle build and physical
Android testing remain release steps. Validation receipts are in
`.local/android-handoff-274/` on the release Mac.

### Previous build-260 validation (historical)

Checked the updated branch in the isolated handoff worktree: **284 shared tests**,
**10 rider API/feed tests**, **18 AWS reference tests** (Apple subscriptions,
tester activation and notification copy), mobile TypeScript, Android web build
and Capacitor Android sync passed. All **216 generated web files** match
their packaged Android copies. The AWS feature-service reference bundle builds;
its existing CommonJS `import.meta` fallback warning remains, with Lambda's
`LAMBDA_TASK_ROOT` supplying the deployed path. No backend was deployed.

Normal Android flags remain membership/preview/test-rider/store-disconnected
**false** and the existing legacy transport remains; the release blockers below
still apply. The speed policy and WebKit speed-card regressions passed during
the phone fix. No native Android Gradle build, Android device testing or Play
upload was performed. Private receipts: `.local/android-handoff-260/`. Generated
worktree-specific Gradle paths and private tester/signing credentials are excluded.

### Previous build-250 validation (historical)

Handoff validation uses an isolated checkout of this branch with the existing
installed dependency trees. All **276 shared tests**, **10 rider API tests**,
**8 Apple subscription reference tests**, mobile TypeScript, the Android web
build and Capacitor Android sync passed. The included AWS feature-service
source also bundles successfully; it was not deployed. All **216 generated
web files** match their Android copies, with two Capacitor compatibility files
bringing the package to **218 files**. The blinking GIF matches the original
asset exactly. The checked baseline reports membership/preview/test-rider
disabled and still uses the legacy Android backend, confirming the release
blockers above. Worktree-specific generated Gradle paths were excluded from
the commit; run sync locally to regenerate paths for the Android machine.

Private validation logs are in `.local/android-handoff-250/` on the release Mac.
The iPhone distribution package was separately verified with 221 interface
files matching the installed build, AWS-only transport, production APNs,
native Elite enabled, preview/override/test-rider disabled. Those iPhone
checks do not establish Android native support.

Before releasing the Android update:

- Run shared unit/type checks and relevant rider/share/membership visual tests;
  build and inspect the explicit Android Elite release assets and flags.
- Confirm no legacy Supabase connections in the new AWS Android bundle,
  proper App Check/installation authorization, and all feature endpoints work.
- Exercise Free/Elite/expiry/renewal and saved-setting restoration, first-open
  panel/no-repeat/reset/cache clearing, purchase cancellation/pending, restore,
  refund/revocation and offline recovery on Play test installations.
- Test first-time sharing defaults, saving both switches independently, and
  preserving existing off settings across upgrades. Test duplicate names,
  no development dummy marker, centered icons, older icon fallback, zoom
  cutoffs, stale request rejection, ten-second updates, shared MPH parity,
  speed opt-out and position removal/expiry.
- Trace background GPS for all four ride/Live Tracking combinations, both
  stopping orders, app background/lock, permission loss, process recreation,
  notification/widget taps and offline stop. No third GPS owner is allowed.
- Pan/zoom with long saved routes while aircraft/rotors animate. Ensure the
  two-second status loop carries no route/history payload and causes no UI stall.
- Test the exact share-image appearance and native sharing/cancellation on
  physical Android, plus motion/sensor calibration, audio and notifications.
- Preserve upgrade data/preferences, use the existing Play signing identity,
  choose the next Android version code and complete Play internal testing
  before a production rollout. Android AAB/device tests remain outstanding.
