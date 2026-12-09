# Ride summary share cards

## Current behavior — build 260, December 8, 2026

The image uses the actual shared `RideSummaryContent` DOM and route map,
captured by `html2canvas`, so its layout matches the in-app summary. A larger,
centered OOS logo and name sit above the stats. The share box has no border;
there is no visible Share Ride/Ride summary heading or Story/Post selector.
The primary action says Share. Route and Top speed options remain. An optional
AI checkbox adds the full AI Generated label to the exported image; it defaults
to off each time the dialog opens. A spinner reports image generation. The current
export is a single 1080×1920 PNG. Normal route-map tile requests can occur;
image generation does not upload ride data. The same prepared PNG is previewed
and shared, with cancellation/stale-generation cleanup preserved.

The iPhone `OOSRideShare` plugin is included in installed/TestFlight build 250.
It retains validation for the older 1080×1350 format for compatibility; this
does not expose a second format in the UI. Android still needs a corresponding
native share-sheet bridge. See the
[Android handoff](android-build-250-handoff.md).

## Historical December 4 prototype

The original design and verification record below are retained for history;
the format selector, custom canvas renderer and device-verification limitations
described here are superseded by the current implementation above.

Every saved Ride summary has a Share button. The preview offers Story
(1080 × 1920) and Post (1080 × 1350) PNGs, with optional route and top-speed
content. Distance, duration, the ride's date/time, OOS branding and the chosen
Color Mode are included. Opening or cancelling this flow leaves the saved
ride unchanged. Sharing remains available for saved summaries in every tier.

`lib/ride-share-card.ts` renders the actual export once; the dialog displays
that same PNG. Changing an option invalidates the previous image before it
can be shared. Generation handles late results and revokes preview URLs when
options change or the dialog closes. Exports use the bundled Space Grotesk
font and measured GPS coordinates without requesting map tiles, geocoding,
or uploading ride data. Missing GPS stays unavailable. Route projection
preserves breaks, unwraps the date line, clamps Mercator polar extremes and
preserves aspect ratio. Rides without routes use the OOS mark.

`RideSharePlugin.swift` presents the iPhone's standard activity sheet with
the PNG. It accepts bounded PNG data in the two supported image sizes,
creates a temporary image file and removes it on completion or cancellation.
The app declares photo-add usage for a user choosing Save Image. It does not
read the photo library. The native plugin is registered in both Debug and
Release builds; no new billing or membership restriction was added.

Browsers supporting file sharing receive a PNG File. Cancellation does not
cause a download. Browsers without file sharing offer a file download;
older native apps without this bridge report that an app update is needed.
The web share call uses the already-generated file from the button gesture.

Validation on December 4, 2026: all 275 automated checks, mobile TypeScript,
normal-release and membership-preview interface builds passed. Swift parsing
and Xcode-project/Info.plist validation passed. Both PNG formats and a card
with route/speed omitted were rendered and inspected using sample data.
Evidence is in `.local/ride-share/`. Native signing, device installation and
the physical iPhone share sheet remain unverified because this session's
Xcode/device access is blocked; no new escalation was attempted. The iOS
project is prepared with the membership-enabled interface and recent fixes.
