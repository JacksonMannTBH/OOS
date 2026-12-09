# First-use introduction

The first Home visit presents five spotlights: map, Start Ride, Recent Rides, Start Live Tracking, and Settings. Back, Next, Skip, and Get started never activate the highlighted controls. A native modal dialog keeps the rest of the screen inert, focuses each heading, and supports Escape to dismiss.

Completion and Skip persist under `oos_app_intro_seen_v1` in Capacitor Preferences, separately from resettable display preferences. Settings → App introduction replays the tour with `/home?intro=1`. Summary deep links take priority. The automatic Elite welcome and notification opt-in wait until the introduction closes. Devices without native Live Tracking receive explanatory text on that step.

Positioning follows scrolling and rotation and respects safe areas. On compact screens where the full map and explanation cannot fit together, the map expand control is spotlighted instead. No tour animations are used.

## Validation

- `lib/app-intro.test.ts`: card geometry, completion persistence, preference reset isolation, late reads, and storage failure behavior.
- `tests/visual/scripts/home-introduction.mjs`: packaged app in WebKit at 390×844, 320×568, and 667×375; all five steps, inert targets, Back, completion, Skip, reload persistence, Settings replay, Escape, rotation, summary deep links, and unsupported Live Tracking.
- `tests/visual/scripts/elite-display-settings.mjs`: introduction defers the membership welcome until dismissal; existing membership checks also pass.
- Mobile TypeScript check passes.

Phone delivery evidence is stored in `.local/phone-update-255/`.

## Phone delivery — December 8, 2026

Installed version 1.0.5 (255) on Jackson’s iPhone and verified the installed version. Signing, app/widget versions, and all 219 packaged web files passed checks. Launch was attempted but iOS rejected it because the phone was locked; device launch remains unverified.
