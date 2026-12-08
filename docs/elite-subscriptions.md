# Elite subscriptions

## December 7, 2026 TestFlight update — build 250

OOS **1.0.5 (250)** was uploaded, processed successfully and submitted to Beta
App Review. App Store Connect shows **Waiting for Review**. It replaces build
248 in the beta review queue; 248 now shows Ready to Submit.

All **11 previous testers** are assigned: the existing Owner Phone Testing
group has one tester, and the other ten are assigned individually. Automatic
tester notification is enabled. Availability still depends on beta approval.
The public App Store release was not changed.

This build includes the animated Active Air Support eye, rider-card Elite tag
and Duration label, Default color-mode label, Elite access for Nationwide Map,
Color Mode and Distance colors, the dismissible first-visit Elite panel, and
aligned Restore Purchases/Terms/Privacy links. All 221 packaged interface files
match the phone-installed build 250.

The exported package was verified with Apple Distribution signing, production
APNs, debugging disabled, the shared App Group, AWS-only backend configuration,
native Elite plugins, no membership preview or development override, and no
dummy rider. App and widget both report 1.0.5 (250). Updated beta review notes
and testing instructions are saved in App Store Connect. No backend deployment
or subscription product change was made for this update.

- Build ID: `9e1e3f72-2d78-4dd0-84cb-12e519f98c56`
- IPA SHA-256: `0cd0dae0319680f7a8d437e6e04d3a755f0010611f35a99fff2826204e2effc3`
- Private build, signing and upload receipts: `.local/elite-testflight-250/`

## December 7, 2026 deployment

OOS 1.0.5 (248) was uploaded successfully to App Store Connect and submitted
to Beta App Review. Its observed status is **Waiting for Review**, assigned to
the existing **Owner Phone Testing** external group (one tester). Automatic
tester notification is enabled. This does not release a new public App Store
version; 1.0.4 (234) remains the public version.

The actual TestFlight purchase/restore flow still needs testing on the phone
after Apple approves the beta. No real or sandbox purchase was performed in
this deployment session. The subscription itself has not been submitted for
public sale review; Apple's first-subscription submission accompanies a future
public app version. A subscription review screenshot remains to be supplied
for that public submission.

## Apple configuration

| Setting | Value |
| --- | --- |
| App / bundle | `6821150916` / `live.outofsight.app` |
| Group | OOS Elite (`22674878`) |
| Product | OOS Elite Monthly / `live.outofsight.elite.monthly` |
| Subscription Apple ID | `6844174749` |
| Duration / US price | One month / $9.99 |
| Trial / introductory offer | None |
| Availability for this test | United States |
| English display name | OOS Elite |
| Description | Rider profiles, custom icons and live ride sharing. |
| Family / multiseat sharing | Off / not allowed |
| Purchase channel | App Store |
| Signing key | OOS AWS Subscriptions, key ID `2GMGH425YK` |

The signing key is encrypted in AWS Secrets Manager as `oos/elite/apple-iap`
in account `267924476591`, region `us-east-2`. Its JSON fields are `privateKey`,
`keyId`, and `issuerId`. Never put its contents in source, client bundles, logs,
or documentation. `APPLE_IAP_SECRET` points the Features Lambda to its ARN.
The role's `OosEliteAppleIap` inline policy allows `GetSecretValue` only on that
secret. No new shared-secret receipt mechanism is used.

App Store Server Notification endpoints:

- Sandbox: `https://d2izaq511vfml5.cloudfront.net/api/rider-service/apple-notifications/sandbox`
- Production: `https://d2izaq511vfml5.cloudfront.net/api/rider-service/apple-notifications/production`

Both URLs were saved and verified after reloading App Store Connect. Apple's
App Store Server API test notifications returned `SUCCESS` for both environments.
These subscription callbacks are separate from phone takeoff push notifications.

## Verification and access

The native StoreKit plugin sends verified transaction JWS directly to AWS;
neither the purchase proof nor the installation capability enters JavaScript.
AWS verifies Apple signatures, bundle, product and environment using Apple's
server library and certificate roots, then requests the latest subscription
status from Apple before granting access. An old active proof cannot restore
access after a current refund. Online certificate checks are enabled.

The activation endpoint requires App Check and the installation capability.
Only the two exact Apple callback paths omit App Check, because Apple signs
their V2 payloads. Invalid signatures return HTTP 400, private responses are
`no-store`, and signed payloads/capabilities are not logged.

Migration 3 stores subscription state separately from rider profiles, applies
newer signed updates, handles expiry/refunds/billing grace, and links purchase
restores to multiple installations. Restoring a purchase restores access, not
the previous display name or profile. The client refreshes current Apple state
on activation/restore, changed transactions, and periodically while active.
There is no scheduled server reconciliation job for missed Apple callbacks yet;
the app's current-status sync repairs state when it runs. Do not describe this
as a tested end-to-end purchase until the phone sandbox purchase succeeds.

The same migration removes the unique display-name index. Duplicate and
case-variant names are accepted; internal profile IDs remain hidden in the app.
Coordinate retention is unchanged: one latest shared position, ten-second
updates, expiry within 45 seconds and minute cleanup, with no uploaded route
history. No profile recovery was added.

## Distribution build

Current source additionally requires Elite for Nationwide Map, Color Mode and
Distance colors. Free accounts use selected-state maps and default colors while
retaining saved Elite choices for renewal. Rides, stats, Live Tracking, takeoff
notifications and aircraft paths remain free. These December 7 settings changes
are included in phone and TestFlight build 250; they were absent from build 248
and phone build 249.

Build the packaged UI explicitly with `npm --prefix mobile run build:web:ios:elite-testflight`,
sync Capacitor iOS, and compile Release with `OOS_ELITE` in
`SWIFT_ACTIVE_COMPILATION_CONDITIONS`. Use build/version overrides for the archive.
Run `node mobile/scripts/check-ios-release.mjs --require-signing --elite-testflight`
and `node mobile/scripts/check-ios-backend.mjs mobile/ios/App/App/public`.
Ordinary release mode still excludes membership. Preview mode is not a
TestFlight build. The Elite distribution mode excludes dummy riders and Debug
membership overrides.

The exported IPA was verified as version 1.0.5, build 248, signed with Apple
Distribution, `get-task-allow=false`, APNs production entitlement, AWS backend,
membership enabled, membership preview disabled and test rider disabled.
Native membership/sharing plugins are included; development override selectors
and environment controls are absent from the compiled executable.

## Deployment receipt and validation

Features Lambda `OosMobileFeatureServices-Features-419yknG2pKKk` uses:

- S3 bucket `oosdev-backend-assets-267924476591-us-east-2`
- Artifact `iphone-services/cee1077cc56597edc4ab8dfad49a225b73632a7dee3ca21e28b226dd5a90b2d5.zip`
- Code SHA-256 `zuEHfMVll+3Eq4361JoiW3NjKn3uPKIeKLIm3VqQstU=`

Schema Lambda `OosMobileFeatureServices-Schema-aOCVC3HaeANg` uses the initial
subscription artifact `iphone-services/537c61dafc719d2e4bf66b3c4960ad89caa632954638c7397abcd69176a722c8.zip`
(SHA-256 `U3xh2vxxnS5L9ms8SWCticqmMpVGOMc5erzWkXanIsg=`). Its schema SQL is identical
to the later artifact; the later change corrects invalid-signature HTTP handling.
Migration 3 is committed. SQL assertions passed in rollback-only mode before
and after the commit, including duplicate names, multiple-device restore,
refund revocation, stale updates, grace and separate subscription environments.

CloudFormation change set `elite-subscriptions-build248` rolled back because
downstream Lambda calls rejected the forwarded security token. Direct Lambda
updates succeeded and both functions report `LastUpdateStatus=Successful`.
The stack's old ArtifactKey remains `iphone-services/87555729c314c14035a562187bf4c2b27d65578be4a27c58b4dd7a450d8e6e98.zip`.
Before a future stack update, reconcile the template and parameters with the
current Features artifact and `AppleIapSecretArn`; otherwise an old deployment
could remove subscription support. The current stack source includes the new
secret parameter; the narrow inline IAM policy was installed separately.
Cleanup remains on its prior unchanged code. Aircraft ingestion, ADSB.fi and
its schedules were not touched.

Validation: 275 app tests, 10 rider API tests, 8 Apple subscription tests,
TypeScript, WebKit rider behavior, AWS-only package checks and release signing
checks passed. Live callback probes reject forged payloads with HTTP 400 and
activation without App Check with HTTP 401. Official Apple sandbox and
production test notifications both succeeded. Private deployment artifacts,
receipts and build logs are in git-ignored `.local/elite-testflight-248/`.
