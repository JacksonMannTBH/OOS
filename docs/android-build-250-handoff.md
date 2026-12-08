# Android handoff — OOS features through build 250

Prepared December 7, 2026. Branch: **`codex/android-build-250-handoff`**.
Base: `android/build-145` at `8c400d1` (the previous build-234 handoff).
This branch contains the current shared app, iPhone implementation references,
AWS feature-service source, tests and assets through **OOS 1.0.5 (250)**.
That iPhone build is installed and launches; the matching TestFlight build was
uploaded and submitted for beta review with all 11 previous testers assigned.

This is an implementation handoff, **not a release-ready Android build**.
No Android native features, Play products, Android version numbers or live
backend settings were changed in preparing it. No APK/AAB was signed or uploaded.
The previous [build-234 handoff](android-build-192-handoff.md) remains useful
for gauges, fonts, calibration and pig sightings, but its membership exclusions
and backend guidance are superseded by this document.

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
`versionName 1.1.5`; choose the next code using Play Console's actual highest
uploaded code. iPhone build 250 does not determine the Android version code.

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
| Purchase panel | Monthly Elite is US $9.99 with no free trial. Use localized store pricing. Restore Purchases, Terms and Privacy align on one row where space permits. One-time first-visit panel waits for a ready membership result; existing Elite users skip it. Not now dismisses it. Native Preferences key `oos_elite_welcome_seen_v1` survives updates/cache clearing and is not cleared by Reset preferences. |
| Rider map markers | Center icons in their boxes and scale down as zoom decreases. No names beneath map icons. Other riders appear only at zoom **6 ≤ zoom < 11**. Crossing the upper cutoff removes icons and open cards immediately and stops the feed; stale callbacks must not restore them. |
| Rider cards | Name inside the card, Elite tag in the upper-right, optional speed, current-ride distance and Duration. No X close button; tapping map/same icon dismisses. Do not display internal profile IDs. `components/RiderLayer.tsx`. |
| Rider data | Send and read current rider data every **10 seconds** while applicable; preserve expiry checks between reads. Distances/durations come directly from the active recorder, not saved history. Visibility and speed are separate opt-ins; defaults are off. |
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
visibility. Hide/speed-off must take effect locally before network completion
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
- Test duplicate names, hidden IDs, no dummy rider, no map name labels,
  centered/scaled icons, both zoom boundaries, stale request rejection,
  ten-second reads/uploads, speed opt-out and position removal/expiry.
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
