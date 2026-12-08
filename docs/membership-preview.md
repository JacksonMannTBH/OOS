# Membership development preview

## First-visit Elite panel — December 7, 2026

The Elite membership panel opens automatically on the first foreground visit
after membership status is ready. It includes a **Not now** button and the same
$9.99/month purchase controls and benefits as the existing membership panel.
Existing Elite members skip the automatic promotion. Manually opened membership
panels also count as already shown; later expiration does not trigger a welcome.

The separate native Preferences key `oos_elite_welcome_seen_v1` stores the first
presentation across launches, updates, web cache clearing and preference resets.
It is installation history, not an entitlement or a user profile. New installs
and existing non-Elite installations without this marker see it once. If a
marker write fails, an in-memory flag prevents repeated prompts that session.
Unavailable storage does not block opening the app.

WebKit checks cover the first visit, dismissal, repeat status refresh/relaunch,
existing members and delayed membership readiness. Unit checks cover native
persistence, preference resets, late reads and storage-write failures. Evidence
is in `.local/elite-first-visit/`. Prepared for the next build; not installed or
uploaded yet.

## Elite map and display settings — December 7, 2026

Nationwide Map, Color Mode and Distance colors now require Elite alongside the
existing rider profile and sharing features. Locked settings show an Elite badge
and open the membership dialog. The central access check, preference readers and
preference writes enforce the same rule; legacy Pro status, old saved settings
and a missing billing bridge do not grant Elite access.

Free accounts use the selected-state map, Default color mode and Classic distance
colors. Losing Elite closes open selectors, updates the applied theme and native
Live Activity configuration, and cancels nationwide polling. Saved choices remain
on the device and become effective again when Elite returns. Resetting to free
defaults remains possible without StoreKit. Rides, summaries, stats, Live Tracking,
takeoff notifications and aircraft paths remain free and work through billing
outages. The subscription price remains $9.99/month with no trial.

All 275 app tests and mobile TypeScript passed. The WebKit fixture
`tests/visual/scripts/elite-display-settings.mjs` exercises the real settings,
membership access and preference code with mocked native billing: locked-row
paywalls, Elite editing, expiration with a selector open, native color updates,
nationwide polling cleanup and renewal restoring saved choices. Evidence is in
`.local/elite-display-gates/`. This source change has not been installed or
uploaded; the phone remains on build 249 and the last TestFlight upload is 248.

This supersedes the free-customization policy in the older build notes below.

## Rider profile cards and ten-second updates — December 6, 2026

Installed and launched **1.0.4 (247)** on the owner's iPhone. Names appear
inside the rider card only; map icons have no text labels. Cards have no
close cross and dismiss by tapping the map or the same icon. They show
optional MPH, current-ride distance in miles, and riding duration. Missing
totals from older clients appear as dashes rather than zeros.

The local test rider moved southwest of the map's opening center and shows
35 MPH, 18.4 mi, and 42 min. The native sharing upload interval and AWS map
refresh interval are ten seconds. Unchanged data no longer redraws on each
expiry tick; stale markers still disappear promptly, including offline.
The existing zoom cutoff, centered artwork and zoom-dependent sizing remain.

AWS migration 2 and the rider API changes are live. Rollback-only synthetic
database checks passed before and after committing the migration, covering
trip totals, independent speed consent, stale updates, older clients and
end/hide cleanup. The deployment wrapper issue and direct update receipt are
documented in `docs/elite-backend.md`; no aircraft ingestion or CDN changes
were made.

All 275 app tests and ten rider API tests passed during this work. Mobile
TypeScript, AWS-only packaging, signed native build, WebKit card/zoom checks
with the demo on and off, and the new real-feed timing check passed.
The timing check verifies ten-second requests, no redundant redraws, updated
trip totals, offline expiry and unsubscribe cleanup. Evidence and the card
screenshot are in `.local/phone-build-247/`.

## Rider icon alignment and sizing — December 6, 2026

Installed and launched **1.0.4 (246)** on the owner's iPhone. Map rider
artwork is centered using measured SVG bounds for all 20 icons. The visible
box and artwork scale smoothly with map zoom, from 16px at zoom 6 to just
under 30px before the zoom-11 cutoff. The 44px tap target stays constant.
Marker movement no longer inherits the global button transform transition.
The local TEST rider remains enabled for evaluating the change.

Mobile TypeScript, AWS-only packaging, the signed native build, and the
MapLibre/WebKit integration check passed. The integration check verifies
all 20 artwork centers, immediate zoom sizing, constant tap targets, and
the existing privacy cutoff and subscription cleanup. Visual review covered
all icons at three sizes. Screenshots and installation/launch evidence are
in `.local/phone-build-246/`.

## Local test rider — December 6, 2026

Installed and launched **1.0.4 (245)** on the owner's iPhone with
`OOS_PLATFORM=ios OOS_TEST_RIDER=1` and the `membership-preview` web build.
Each map adds a stationary eye icon just northeast of its opening center at
an eligible zoom, labeled **TEST**, with a **Test rider** popup. It follows the
same zoom cutoff as other riders and remains available with an empty or
unavailable rider feed. It is local display data and is never uploaded.

The test point is off by default and is excluded from normal release builds.
Omit `OOS_TEST_RIDER=1` from the next build to remove it. The packaged
`release-features.json` records whether this preview is enabled.

Mobile TypeScript, the AWS-only bundle check, and the signed native build
passed. The real MapLibre/WebKit integration check passed with the test point
both enabled and disabled, including empty feeds, marker/popup hiding,
animated zoom, zoom-out restoration, and cleanup. Installation/version and
launch evidence is in `.local/phone-build-245/`.

## Rider close-zoom cutoff — December 6, 2026

Installed and launched **1.0.4 (244)** on the owner's iPhone. Other riders
appear only from map zoom 6 up to (but not including) zoom 11. Zooming closer
immediately removes their icons and open popups, stops rider subscriptions,
and rejects delayed updates. Zooming back out requests fresh rider data.
The shared rider layer applies this behavior to Home, Map, and Ride Mode;
Elite Settings now explains the wider-view behavior.

This is a display cutoff. The backend still supplies precise coordinates at
eligible wider zoom levels; it does not anonymize or blur shared locations.

All 275 JavaScript tests, mobile TypeScript, the AWS-only package check,
and the signed native build passed. The rider-layer integration check passed
in WebKit and Chromium using real MapLibre with synthetic riders. It covers
initial close zoom, immediate marker/popup removal, stopped subscriptions,
late callbacks and clicks, animated zoom, zoom-out restoration, and cleanup.
Installation/version and successful launch evidence is in
`.local/phone-build-244/`.

## Compact ride status — December 6, 2026

Installed and launched **1.0.4 (243)** on the owner's iPhone. The two-second
ride-status check now returns active-ride metrics and lifetime totals without
saved rides or route geometry. Recent Rides requests a small summary list only
while open; opening a summary loads that one ride's route. Native detail
serialization runs on a worker queue. End Ride returns summary metadata and
opens the saved detail through the same on-demand path.

All 275 JavaScript tests, 20 native ride-history tests, mobile TypeScript,
the AWS-only package check, signed native build, and WebKit/Chromium packaged
UI checks passed. The native regression test verifies that long active and
saved routes do not increase the status payload. UI checks cover idle Home
and Map polling, lazy history/detail, stable summary maps, sharing, deep links,
retry, closing during a pending load, and Start/End Ride. Installation/version
and launch evidence is in `.local/phone-build-243/`.

This fix targets recurring bridge payloads. It does not change the recorder's
archive-write strategy or the helicopter animation artwork; actual panning
smoothness remains to be assessed on the phone.

## Elite-only membership — corrected December 4, 2026

Pro is no longer offered. Its former features are free, including takeoff
notifications, Live Tracking, aircraft paths, rides, ride summaries and all-time
stats. Color Mode, Distance colors and Nationwide map also remain free. Saved
customizations stay effective when membership changes, and free features do not
need a StoreKit response. Native ride recording and Live Tracking have no
subscription gate; membership expiration no longer stops Live Tracking.

Only the original Elite features require Elite: rider profiles and usernames,
custom rider icons, map visibility controls and Speed Sharing. The membership
dialog lists these benefits at the existing $9.99/month preview price. There is
no Pro tab or Pro preview selection. Legacy Pro preview preferences now resolve
to Free, while verified legacy purchases remain recognized for restoration.

The Debug StoreKit bridge targets `live.outofsight.elite.monthly`. No Apple
subscription product was created or repriced, and paid billing/server
enforcement remain separate work. Normal release builds retain the existing
membership exclusions. The iPhone backend remains AWS-only.

Installed and launched **1.0.4 (242)** on the owner's iPhone. All 275 automated
tests, mobile TypeScript, the AWS-only bundle scan, signed native build and
Chromium/WebKit checks passed. The packaged UI checks exercised Free-plan
stats, customizations, notifications, aircraft paths, Home and ride/Live Tracking
startup during a simulated StoreKit failure, plus the original Elite paywall.
Evidence is in `.local/phone-build-242/`.

The earlier build notes below record the previous two-tier preview.

## Current development preview prepared — December 3, 2026

The owner requested restoring memberships in the newest iPhone source and
installing the development build. The current shared interface was built with
`membership-preview` mode and copied into the iOS project. This restores the
Pro/Elite dialogs, tier access, Elite Settings and rider-profile interface,
using the existing Debug-only native membership bridge. It includes the recent
Home map limits/region fix, removal of the full-screen speed warning, and the
Distance bands copy edit. No archived source was restored over newer changes.

All 268 automated interface tests, the mobile TypeScript check and the
membership-preview interface build passed. `release-features.json` and
`bundle-info.json` both report `membershipPreview: true` in the prepared iOS
assets. Normal release builds still exclude the preview through their existing
release adapters.

Native build **1.0.4 (235)** was attempted but is **not signed or installed**.
This session's macOS sandbox blocked SwiftPM cache access and the Apple device
service. The automatic approval system rejected the requested Xcode escalation
because sandbox approval is disabled. Unlocking the phone did not resolve the
service access failure. Continue with the prepared iOS project in an environment
that permits Xcode and connected-device access, then verify the installed
version and launch. Logs and interface verification are in
`.local/membership-235/`. No App Store upload, billing configuration or backend
deployment was performed.

## Settings membership news — November 16, 2026

At the owner's request, the existing subscription news banner is retained as
the first item on Settings in the shared interface, including normal mobile
release builds. It stays available after opening and can be reopened later.
Closing the informational notice returns keyboard focus to its banner. The
existing one-time Home announcement still records when the news has been read.
Purchase dialogs, tier badges, Elite Settings, native billing and rider sharing
remain excluded from normal mobile releases.

This source update was made after App Store build 193 was submitted. At the
owner's request it was installed and launched as **1.0.3 (194)** on Jackson's
iPhone, preserving all ten saved rides, lifetime statistics and preferences.
The owner subsequently requested App Store replacement with build 194. It was
uploaded and submitted with manual release retained; Apple confirmed Waiting
for Review. The exact phone-reviewed source and 213 interface files match the
signed distribution package. Mobile type checking and
the production interface build passed. Six Chromium/WebKit
checks verified top placement, persistence after reading and reload, dialog
closing, focus restoration, portrait/landscape sizing and purchase exclusions.
Local UI evidence is in `.local/settings-membership-news/`; signed-package,
installation and saved-data checks are in `.local/release-phone-194/`.

## Held from build 192 — November 16, 2026

The owner requested that the next App Store build exclude membership pop-ups,
Pro/Elite tier labels, Elite Settings, and rider sharing. The source remains
available in this repository. A verified snapshot of all 470 relevant source
files from before these release exclusions is saved in
`references/membership-preview-2026-11-16/source-before-build-192.tar.gz`.
Its README explains restoration and its manifest records each file's SHA-256.

Normal mobile builds now use release adapters: existing Ride Mode, statistics,
Live Tracking, takeoff alerts, aircraft paths, and nationwide maps remain
available. Elite routes redirect to Settings. The preview dialogs, settings,
rider profile service, and rider layers are omitted from the generated interface;
native billing and sharing code are excluded from iPhone Release builds. Help
and Legal omit the held sharing feature, and the release checker rejects a
preview bundle for App Store upload.

To revisit the existing development preview, run `npm run
build:web:membership-preview` or `npm run sync:ios:membership-preview` from
`mobile/`, then use an iPhone Debug build. Merge future changes rather than
restoring archived shared files over newer fixes.

Twenty release screen checks passed across Chromium and WebKit, including
direct links, forced upgrade events, and an available native bridge returning
a Free plan. Nine focused access/preview checks and the mobile type check passed.
Evidence is in `.local/appstore-1.0.2-192/`. The owner requested phone review
before any App Store upload, then authorized upload after review. Version
1.0.3 (192) was uploaded and submitted on November 16 with all these
exclusions retained; Apple confirmed Waiting for Review. Signed-package and
submission evidence is in `.local/appstore-1.0.3-192/`. Manual release remains
selected.

## Earlier preview history

Build 36's membership work has been integrated into the current app, retaining
newer ride recording, G-force, calibration, sightings, aircraft updates and
rider preferences. Build history is in docs/app-store-submission.md.

Settings has a centered single-line Out Of Sight Membership feature banner.
It opens a dialog with Pro/Elite tabs and clean plan-selection actions.
Pro retains the one-week trial and $4.99/month presentation, with the trial
larger on the left and the price smaller on the right. Elite lists the Pro
features plus rider profile, username, custom icon, visibility and speed-sharing
controls, at $9.99/month. Only the Pro tab shows the Free Trial Week pill.

Choosing Elite persists the native tier and includes Pro access. All plans
show Elite Settings. Free/Pro taps and direct links open the Elite membership
dialog; only Elite opens the settings themselves.
Choosing a different plan preserves saved Elite preferences; the Use Free UI
control has been removed. Existing rides remain
resumable and finishable, and saved history remains accessible. Recent Rides has
no Pro badge and shows five rows at a time, with scrolling to the remaining
saved rides. Stats requires Pro or Elite; Free members opening its menu entry
or direct route see the Pro membership dialog.

The local native membership bridge is Debug-only and supports Free, Pro, Elite
and StoreKit states. Builds without it retain existing Pro-feature access and
no Elite access. Native subscription signing and backend entitlement work remain
separate from this UI task; no backend deployment or App Store submission was
performed. Selecting plans in this build changes the local native membership.

Evidence, source backup and installation verification are in
.local/membership-156/. Focused membership tests, app/mobile type checks and the signed
build passed. The app check excludes the existing unrelated Play Store
simulation error. Chromium and WebKit checks cover four layouts, plan access,
Elite route guards and persisted username, icon and speed settings.

Build 158 removes the Elite Settings shortcut from the membership dialog while
retaining its Settings menu entry. The banner feature reads Rider profiles.
Current visual and installation evidence is in `.local/membership-158/`.

Build 159 removes the separate offer row. Free Trial Week labels the Pro action,
and $9.99/month labels the Elite action. Selected-plan buttons retain their
label while disabled. Current evidence: `.local/membership-159/`.

Build 160 makes Free Trial Week conditional on confirmed native StoreKit
eligibility. Used or unknown eligibility and active memberships show the
monthly price. Development mode does not bypass this check. Seven focused
tests and both browser engines cover these scenarios. Current evidence:
`.local/membership-160/`.

Aircraft name tags keep fixed positions on the full map and Home preview.
Overlapping tags render as complete units in a stable order, with the selected
aircraft's tag on top. Selecting an aircraft cannot mount or show flight
paths for Free members, and downgrading removes existing path layers. Free
members do not see Wake mode, Speedometer, or Lean and Pitch settings. The
G-force information card and individual distance-band descriptions are removed.
Time defaults to 12-hour while explicit saved 24-hour choices remain supported.
The About text uses connected prose without dash punctuation. Verification and
phone installation evidence are in `.local/display-map-166/`.

The membership dialog closes when users tap outside the box and has no Done
button. Inside taps and scrolling keep it open, and Escape still dismisses it.
This backdrop behavior applies to the membership dialog. Build 168 evidence is
in `.local/membership-dialog-168/`.

Build 169 adds fixed-position tag stacking and a flat yellow End Ride button
with a stop icon, pressed feedback and a saving indicator. The button text and
tap behavior are unchanged. Verification is in `.local/tag-stack-end-ride-169/`.
