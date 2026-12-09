# Elite subscriptions

## December 9, 2026 — slider product verification deployed

App Store Connect has nine one-month products in the OOS Elite group. The eight
support options have U.S. availability, English (U.S.) localization, and exact
monthly prices of $15, $20, $25, $30, $35, $40, $45 and $50. App Store Connect
shows all nine products at level 1 after the owner saved the level changes.
The owner confirmed the slider works on their iPhone running build 261. The
group remains in Prepare for Submission. End-to-end purchase activation on
the device has yet to be verified.

AWS schema migration 004 and the updated Features verifier are live. The
verifier accepts all nine exact IDs and checks current signed Apple status
before granting the same Elite entitlement at each price. The Schema Lambda
passed synthetic activation tests in a transaction that rolled back both before
and after the migration committed. Thirteen Apple verifier and tester activation
unit tests passed. Live endpoints rejected an unauthenticated activation and a
notification without a signed payload.

The update was derived from the live Lambda bundles. Preserve the Features
artifact and tester environment variables when reconciling the stack. The
`iphone-services/elite-slider-20261209/` prefix contains `schema.zip` and
`features.zip` under the existing OOS backend asset bucket. Local originals and
verified deployment packages are in `.local/elite-slider-backend/`.

## December 9, 2026 — phone build 261 restores App Store access

At the owner’s request, installed and launched **1.0.5 (261)** only on their
iPhone. The interface uses `elite-testflight` mode with `storeDisconnected:false`;
the signed Release app is compiled with `OOS_ELITE` and without DEBUG or
`OOS_ELITE_TESTING`. Saved tester activation does not grant access in this build.
Elite requires a verified current Apple transaction and AWS entitlement sync;
purchase, Restore Purchases and subscription management use StoreKit again.
The existing speed-sharing fix and brighter off-state toggles remain included.

Paywall flow checks, release checks, archive/signature verification, installed
version and launch passed. Binary inspection confirmed the tester activation
method/keys are absent and the invitation is empty. No TestFlight upload, branch
push, backend change or change to other testers was made. A successful live
Apple purchase remains unverified. Receipts: `.local/phone-update-261/`.

## December 8, 2026 — builds 258–259 store-disconnected testing

At the owner's request, the explicit `OOS_ELITE_TESTING` build bypasses StoreKit product loading, transaction observation, purchase, restore and subscription management. The membership screen offers **Activate Elite Testing** and **Switch to Free**, with no pricing or renewal language. The selected mode persists independently of Debug preferences. Standard `OOS_ELITE` builds continue to use verified Apple purchases.

Activation creates/loads the installation's profile, then redeems the tester build's invitation through the existing AWS rider service. The service verifies App Check, the installation bearer capability, an expiring invitation hash, and the campaign deadline. It updates only that installation's Elite expiry, preserving any longer existing entitlement and all profile/privacy settings. New profiles remain hidden with speed sharing off. Switching locally to Free stops native sharing; the server grant remains available for reactivation. Test access expires March 8, 2027, matching the build's approximately 90-day testing window. No purchase or charge is created.

The live Features Lambda was patched from its downloaded bundle: one authenticated route plus the new activation module. No schema, aircraft ingestion, cleanup schedule, or other Lambda was deployed. Artifact: `iphone-services/elite-testing-258/services.zip`; code SHA-256 `FaIRQyl1ChNtjxcfd3NUFCEqMDSTNZJvEXH/YtG41Ws=`. Future infrastructure updates must preserve the test invitation hash and deadline while this campaign is active; optional parameters are in `cloud-backend/aws/stack.mjs`.

Validation: three backend activation tests, six membership tests, mobile TypeScript, WebKit purchase/testing flows, native Release archive and distribution signature checks passed. The live endpoint rejects requests without App Check. Build 258 was installed/launched on the owner’s iPhone and uploaded successfully. The owner confirmed “Elite testing is active,” verifying the live activation path. The owner then reported that Elite Settings was absent: the menu and router incorrectly depended solely on the preview flag. Build 259 corrects membership-screen availability for explicit Elite builds, and the distribution check now rejects Elite bundles missing the Elite route. WebKit checks the actual Settings menu with preview disabled and membership enabled. Build 259 was installed and launched successfully over 258; the owner then accessed Elite Settings and clarified that the toggles were dark, rather than reporting a continuing edit failure. Off switches are dark, checked switches gold, and disabled switches use reduced opacity. Visibility requires a saved username, and speed sharing requires visibility. Receipts are in `.local/elite-testing-258/` and `.local/elite-testing-259/`. This is an explicit testing build and must not be submitted as the paid production app.

Build 259 is now **Testing** in App Store Connect, assigned to the existing **Owner Phone Testing** group and all **11 existing individual testers**. What to Test notes are saved and automatic tester notification is enabled. Build 258 remains unassigned.

## December 8, 2026 — live product-availability audit

Verified in the live Apple UI: Elite availability is United States only, the current US price is $9.99, duration is one month, English (U.S.) localization is present, and product ID is `live.outofsight.elite.monthly`. Paid Apps Agreement, banking, and W-9 are Active. Apple Developer identifier `MQX8CLS6DC` is the explicit `live.outofsight.app` under team `C6S63TAR8C`, with In-App Purchase checked/enabled. The exported distribution profile matches that explicit app ID and is unexpired. The connected phone reports version 1.0.5 (257).

No configuration change was made. The app's error occurs in the product lookup before backend profile or subscription verification. Its empty-result error combines two cases: StoreKit returned no products, or all returned products failed the exact ID/auto-renewable/one-month filter. Build 257 does not expose the raw response or current storefront, so the error alone cannot establish account region or propagation as the cause. Direct debugger inspection was denied by the installed build. After the owner authorized Console and reproduced the failure, StoreKit logs at 13:29:05 PST confirmed the TestFlight client `live.outofsight.app` requested the correct base product from `https://amp-api.sandbox.apple.com/v1/catalog/us/in-app-purchasables`, then logged `Ignoring empty product response`. The request therefore used the US sandbox catalog. This establishes a product-lookup failure before checkout; the inspected logs do not establish why Apple returned an empty response or prove a propagation/account restriction. No source change or additional upload was made during this audit. Investigation receipts: `.local/elite-availability-investigation/`.

## December 8, 2026 — build 257 TestFlight purchase gate fix

Uploaded **1.0.5 (257)** to TestFlight with the membership purchase action always visible for nonmembers. When cached pricing is missing it says **Subscribe to Elite**; tapping passes the selected product ID directly to the native purchase method. The JavaScript ready/product-availability conditions no longer disable or hide the action, and the client no longer rejects a purchase merely because that product is absent from cached pricing. Only an in-progress action temporarily disables the button.

The native bridge still fetches current StoreKit products, requires the exact allowed monthly subscription, presents Apple checkout, and verifies the entitlement. Background lookup failures remain quiet; an explicitly requested purchase reports its error and restores the enabled button. There is no entitlement bypass or substitute-price purchase.

Mobile TypeScript, nine focused membership tests, and the WebKit paywall regression checks passed. The WebKit checks now verify that unready and unavailable pricing still reaches the native purchase method, failed attempts can be retried, and a disappearing selected amount is never replaced by another product. Distribution receipts: `.local/elite-testflight-257/`. Apple accepted and processed the upload. App Store Connect shows **Testing** for build 257, assigned to the existing **Owner Phone Testing** group (one tester), with test notes saved and automatic notification enabled. All 11 existing individual testers are now assigned as well. The owner reported the native product-unavailable message after tapping purchase: no returned product survived the ID, auto-renewable type, and one-month period filters. That message is app-authored and does not prove the account/storefront is the cause. A successful sandbox purchase remains unverified.

## December 8, 2026 — quiet App Store availability

Installed **1.0.5 (257)** on the owner’s iPhone; installed version and launch verified.

Removed the automatic “Retry App Store” button, “Prices unavailable” placeholder, and product-lookup error message from the membership screen. Benefits and support links remain visible while StoreKit is unavailable. The slider and purchase action appear only when the selected Apple price is available; existing background refresh restores them without a retry step. Errors from an explicitly requested purchase or restore still report that action’s outcome.

WebKit checks cover unavailable and unready prices, connection failure, background recovery, pending/cancelled/successful purchase, and exact selected-product purchase protection. Mobile TypeScript passes. This display change does not resolve Apple account configuration or publish additional subscription prices.

## December 8, 2026 — phone build 254

Installed and launched **OOS 1.0.5 (254)** on the owner's iPhone; version verified.
The Settings membership banner now has a subtle six-second shimmer cycle behind
its text. The effect cannot intercept taps and is disabled with Reduce Motion.
Banner rendering, click-through and reduced-motion checks passed in WebKit.
Interface/native builds, signing, AWS-only checks and all 219 packaged-file
comparisons passed. No backend deployment or TestFlight upload.
Private receipts: `.local/phone-update-254/`.

## December 8, 2026 — phone build 253

Installed and launched **OOS 1.0.5 (253)** on the owner's iPhone; installed
version verified. Elite uses simple gold bullet points in the membership dialog
and Settings promotion, retaining the original feature wording. WebKit membership
checks, interface and native Release builds, signing, AWS-only configuration and
all 219 packaged-file comparisons passed. No TestFlight upload or backend changes.
Private receipts: `.local/phone-update-253/`.

## December 8, 2026 — phone build 252

Installed **OOS 1.0.5 (252)** over the previous app and verified the installed
version and successful launch on the owner's iPhone 15. The ride-image checkbox
now says **AI** beside **Top speed**. The exported image retains the full
**AI Generated** text in a small gold-outlined badge below the statistics.
The option remains off whenever the share dialog opens.

WebKit checks passed at 390px and 320px widths, including checkbox placement,
PNG regeneration, hiding Top speed, and resetting the AI option on reopening.
Exported PNGs were visually inspected. Mobile TypeScript, the interface and
native Release builds, signing, app/widget version matching, AWS-only backend
checks and comparison of all 219 packaged interface files passed. No TestFlight
upload or backend deployment. Private receipts: `.local/phone-update-252/`.

## December 8, 2026 — phone build 251

Installed **OOS 1.0.5 (251)** over the existing app on the owner's iPhone 15 and
verified the installed version. Includes the compact Recent Rides route icon,
wider Start Ride button with reduced-motion-aware shine, smaller route start/finish
markers, optional AI Generated image tag (off on each opening), image-generation
spinner, Elite price selection support and App Store retry UI.

Release compilation, signing verification, app/widget version matching, AWS-only
backend checks and byte comparison of all 219 packaged interface files passed.
The initial launch attempt was blocked by iOS because the phone was locked;
launch verification awaits unlock. No TestFlight upload or backend deployment.
Private installation/build/launch receipts: `.local/phone-update-251/`.

## December 8, 2026 — choose-your-price source update

The Elite paywall now has a monthly amount slider. Development preview offers
$9.99 (default), $15, $20, $25, $30, $35, $40, $45 and $50. Every amount grants
the same Elite features. Live prices and currency formatting come from StoreKit;
only returned, monthly auto-renewable products are offered. An older native build
can still offer its original $9.99 product. No unavailable amount is silently
replaced with the base product at checkout. Moving the slider alone never buys.

The existing product remains `live.outofsight.elite.monthly`. Additional IDs are
`live.outofsight.elite.monthly.support15`, `.support20`, `.support25`, `.support30`,
`.support35`, `.support40`, `.support45` and `.support50` (each suffix uses the same
full prefix). Configure these as one-month subscriptions in the existing OOS Elite
group, at the **same subscription level** with identical benefits, using the
corresponding US prices. Verify the exact price points in App Store Connect before
publishing. Existing members use Manage Subscription to change their amount;
Apple controls the effective date and confirmation.

The native/client changes are installed on the owner's phone in **1.0.5 (252)**.
The additional App Store products have not been created, and backend migration
004 and verifier changes have not been deployed. No TestFlight upload was made
for build 251. The live slider only offers products returned by Apple, so higher
amounts still require the backend and App Store rollout below.
The previously observed Paid Apps Agreement blocker noted below must also be
rechecked before sandbox validation.

Rollout order: apply/verify migration 004, deploy the updated Apple verifier,
configure the additional products at the same level in the existing group, then
release the updated native app. Test a sandbox purchase, amount change, renewal,
refund and restore before public availability. The verifier and database both
allow only the nine exact product IDs; the native bridge keeps signed proofs out
of JavaScript. Aircraft ingestion and schedules are unaffected.

Validation: 278 app tests and 10 Apple verifier tests pass. The native iOS simulator
build, mobile TypeScript, backend packaging, and WebKit paywall checks pass, including slider endpoints,
selected product forwarding, retry/cancellation/pending behavior, and refusing to
buy a substitute when the selected price disappears. The SQL verification script
covers the new product constraint but has not been run against a database here.
The repository-wide TypeScript check remains blocked by an unrelated optional
coordinate error in `play-store-assets/concepts/ride-summary-v2/simulation/summary.tsx:33`.

Apple references: [subscription groups and levels](https://developer.apple.com/app-store/subscriptions/),
[subscription price configuration](https://developer.apple.com/help/app-store-connect/manage-subscriptions/manage-pricing-for-auto-renewable-subscriptions/).

## December 8, 2026 activation investigation

Build 250 now shows **Testing** in App Store Connect. The owner reports that
the monthly membership button is dim and does nothing. Build 250 disables that
button when membership status is not ready or StoreKit returns no product;
product lookup errors were discarded without an explanation.

Live App Store Connect inspection confirmed that the Elite product identifier
and English localization match the app, pricing is configured, and availability
remains limited to one territory. The QWIKWRK LLC **Paid Apps Agreement is New**,
with **View and Agree to Terms**, while the Free Apps Agreement is Active.
This is an Apple-documented blocker for sandbox product availability. The owner
must review/accept the agreement and complete any required tax/banking setup;
verify Active status before retrying the TestFlight purchase. No agreement was
accepted and no subscription configuration was changed in this investigation.

Source now preserves the StoreKit product error and offers **Retry App Store**
instead of silently disabling activation. Retry only reloads product information;
the user then explicitly taps the price to purchase. This source change is not
included in build 250 and has not been uploaded to TestFlight. The real sandbox
purchase/activation remains unverified pending the account setup above.

Apple reference: [TN3186: sandbox purchase availability](https://developer.apple.com/documentation/technotes/tn3186-troubleshooting-in-app-purchases-availability-in-the-sandbox).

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
