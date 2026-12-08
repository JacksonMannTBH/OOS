# iPhone background location audit — December 7, 2026

The current iOS source has two reachable owners of continuous background GPS:
an active ride recording and an active Live Tracking session. No third owner was
found. The owner confirmed that Start Ride should continue to start Live Tracking
automatically. This audit added tests only; it did not change app behavior, install
a build, or access the phone's saved rides.

| Active ride | Active Live Tracking | Background GPS allowed |
| --- | --- | --- |
| No | No | No |
| Yes | No | Yes, for recording |
| No | Yes | Yes, for the Live Activity |
| Yes | Yes | Yes, one shared GPS stream |

## Entry points and lifetime

| Entry point | Location behavior and stop condition | Source |
| --- | --- | --- |
| Start Ride, including confirmation | Requires foreground, consent and precise location; records an active ride before subscribing as `ride-recording`. End Ride releases that subscription. Navigating away from Ride Mode does not end a recording. | `components/TakeOffButton.tsx`; `mobile/ios/App/App/RideRecorderPlugin.swift` |
| Automatic Live Tracking during Start Ride | If Live Tracking is off, Start Ride starts it and associates it with the ride. End Ride stops the associated Live Tracking session. If it was already running independently, End Ride leaves it running. The start handler attempts cleanup if starting the ride fails. | `components/TakeOffButton.tsx`; `lib/ride-recording.ts`; `lib/live-tracking.ts` |
| Start Live Tracking button | Creates a Live Activity while foregrounded before subscribing as `live-tracking`. Stop releases GPS synchronously before awaiting ActivityKit dismissal. Activity ended/dismissed events also stop the session. | `components/LiveTrackingButton.tsx`; `mobile/ios/App/App/LiveTrackingPlugin.swift` |
| Launch, return to foreground, Live Tracking status/configuration | Can reconnect to an already active/stale Live Activity. Cannot create a new session with no existing activity. A saved explicit stop wins over leftover activities. An interrupted saved ride is closed rather than automatically restarted. | `AppDelegate.swift`; `LiveTrackingPlugin.swift`; `Shared/LiveTrackingRecovery.swift`; `RideRecorderPlugin.swift`; `Shared/RideHistory.swift` under `mobile/ios/App` |
| Map, dashboard, Ride Mode screen | Foreground-only shared location subscriptions. Native scene pause and page visibility clear UI watches; the native service also independently stops UI-only GPS in background. A route or screen name alone does not start recording. | `lib/device-location.ts`; `lib/hooks/useRiderPos.ts`; `components/RadarShell.tsx`; `SharedLocationService.swift`; `SceneDelegate.swift` |
| Ride preflight and police report/confirmation | One-shot foreground location, with timeout/cleanup. On iPhone these use the same foreground-only native bridge, so they cannot acquire a background GPS session. | `lib/hooks/useRideLaunchPreflight.ts`; `lib/police-client.ts`; `lib/shared-native-location.ts` |
| Elite rider sharing | Owns no GPS manager. Receives fixes only from the active ride recorder; sharing additionally requires Elite access and visibility settings. Uploads are limited to once per 10 seconds. End Ride clears the sharing session and sends removal. Live Tracking alone cannot publish rider positions. | `mobile/ios/App/App/RiderSharingPlugin.swift`; `RideRecorderPlugin.swift` |
| Home Screen widget / widget tap | Static launcher, no scheduled timeline refresh, no location entitlement request, no GPS calls. Its URL opens the Ride Mode screen; it does not start recording. | `mobile/ios/App/LiveTrackingWidget/HomeScreenWidget.swift`; widget `Info.plist`; app `SceneDelegate.swift` |
| Takeoff push notifications, notification registration, subscription changes | No calls that start GPS, a ride, or a Live Activity. Notification registration and backend verification may use network data without collecting location. | `AppDelegate.swift`; `NotificationSetupPlugin.swift`; `ProSubscriptionPlugin.swift` |
| Motion and compass | Ride motion sampling requires an active ride and foreground app; pauses on resigning active. Compass watches are foreground-only UI watchers and do not start GPS. | `RideRecorderPlugin.swift`; `SharedLocationService.swift`; `lib/hooks/useDeviceHeading.ts` |

`SharedLocationService.swift` contains the only reachable continuous
`startUpdatingLocation()` call. Only the recorder and Live Tracking subscribe
with `background: true`; the UI bridge always uses `false`. When neither
background owner remains, it disables `allowsBackgroundLocationUpdates` and
invalidates `CLBackgroundActivitySession`. With no foreground UI demand either,
it also calls `stopUpdatingLocation()`.

No geofence/visit/significant-change tracking, Always-authorization request,
background-fetch scheduler, silent-push location handler, or other Activity
creation site was found in the app source. The stock Capacitor geolocation
fallback does not enable background GPS; normal iOS requests use OOSLocation.

An old, compiled `mobile/ios/App/Shared/HomeWidgetRefresh.swift` helper can request
one location fix, but it has **no callers**. The current widget and app widget
updater do not invoke it. It is dormant code, not a reachable background entry
point. It was left unchanged by this audit.

## Automated verification

Run from the repository root on macOS with Swift and Node installed:

```sh
node mobile/scripts/test-background-location.mjs
```

Result: passed, exit code 0. Log for this run:
`.local/background-location-audit/full-tests.log`.

- The actual production `SharedLocationService` class is compiled unchanged
  against fake UIKit/Core Location boundaries. All 16 foreground/map/ride/Live
  Tracking combinations pass. Additional checks cover both stop orders,
  duplicate registration, repeated stop, background/foreground transitions,
  permission revocation, restoring permission after stop, GPS session
  invalidation, and withholding background/late callbacks from UI/stopped clients.
- Existing shared-location policy and sample-validity checks pass.
- 11 Live Tracking recovery checks pass, including every stop reason, leftover
  notifications, missing/ended activities, cold start and corrupt persistence.
- 20 ride lifecycle/data checks pass using generated temporary rides, including
  consent, repeated Start/End, and closing an interrupted recording on relaunch.
- 21 JavaScript tests pass for native/browser visibility handling, delayed watch
  registration, one-shot cleanup, ride/Live Tracking ownership, preference/status
  synchronization without starting tracking, and notification registration.

These tests verify application decisions and cleanup calls. They do not emulate
iOS scheduling, actual ActivityKit delivery, or prove measured hardware GPS/battery
behavior on the installed phone. Activity dismissal is covered by source tracing
and recovery tests, not by a physical Lock Screen gesture in this audit.

This conclusion concerns **background location collection**. It does not mean the
app makes zero network requests while tracking is off. Push token registration,
subscription verification, and foreground aircraft requests are separate. A
request or OS callback already in flight can finish after Stop; that is not a new
background tracking session.
