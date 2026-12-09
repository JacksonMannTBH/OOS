# iPhone notifications on AWS

On December 6, 2026, the owner confirmed that **OOS notifications are ready**
arrived on the iPhone running 1.0.4 (242). Notifications are free. Enable them
under Settings → Notifications & state → Turn on, and allow iOS notifications.

The iPhone registers directly with AWS. The AWS HTTP test sender and queued
delivery worker send through Firebase Cloud Messaging and Apple Push
Notification service. The iPhone has no Supabase connection.

## Authentication

The initial AWS FirebaseMessaging secret was a non-JSON placeholder. Google
organization policy prohibits service-account key creation. The sender now uses
Google Workload Identity Federation and short-lived AWS Lambda role credentials.
No private service-account key was generated, and no organization policy changed.

The dedicated service account is
`oos-aws-notifications@out-of-sight-d3216.iam.gserviceaccount.com`. Its messaging
role is `roles/firebasecloudmessaging.admin`. The workload pool
`oos-aws-notifications` and provider `aws-oosdev` trust only the HTTP and delivery
roles in the OOSDEV AWS account. Those two roles have service-account-level
`roles/iam.workloadIdentityUser` access. The non-secret credential configuration
is recorded in `cloud-backend/aws/notification-federation.json` and stored in the
existing AWS FirebaseMessaging secret. Authentication succeeded from both roles.

## Delivery package

On December 6, only the AWS HTTP and Delivery Lambda functions were updated. Their shared
package is `notification-setup/20261206/federated-push.zip` in the existing backend
assets bucket. SHA-256 (base64):
`uoGQghQV039z/JILL852d6CSLOdhFEG6JPumJ18iydY=`.

The sender accepts Google `external_account` credentials as well as legacy
service-account key credentials. The narrow, checked bundle transformation is
`cloud-backend/aws/enable-federated-push.mjs`. Apply the equivalent source change
when rebuilding the native backend; its original source is not in this workspace.

The functions were updated directly. CloudFormation still references the prior
code artifact; a prepared template is saved locally and has **not** been applied.
Preserve the new artifact or the credential change on future CDK/CloudFormation
releases so they do not restore the old private-key-only check. The prepared
full-stack template has not undergone local lint/compliance validation.

### Aircraft-specific titles restored December 8, 2026

The AWS queued-delivery worker had hard-coded `Aircraft airborne`, bypassing the
previous formatter. Delivery now uses the shared
`lib/aircraft-alerts/notification-copy.ts` helper: `Plane Above` or `Heli Above`,
with the existing `<tail> took flight` body. Aircraft classification matches the
older builds. Inspection of the AWS poller image confirmed that takeoff events
already include `payload.model`; no ingestion change was needed.

Only `OosMobileBackend-Delivery5F6C039D-PxJ4j0hwvNQU` received this update. Its
current artifact is `notification-copy/20261208/delivery-takeoff-copy.zip` in
`oosdev-backend-assets-267924476591-us-east-2`, SHA-256 (base64):
`+xTGOu89C1hkul5uCoL5DDw+iD3UnMyWLC7f7GIP8Ls=`.
HTTP remains on the December 6 federation artifact. No phone build is needed;
the titles apply to future AWS takeoff notifications.

`cloud-backend/aws/restore-takeoff-copy.mjs` applies the narrow change to a
downloaded, hash-verified Delivery bundle and rejects changed/already-patched
input. Tests cover plane/helicopter copy, navigation, exclusions, disabled
subscriptions, state selection, expiry, and invalid tokens. Five tests passed
against the fixture and the downloaded live bundle, and all five existing
dispatcher tests passed. The deployed Lambda reports `Active` / `Successful`
with the expected artifact hash; its existing SQS mapping remains enabled.
An empty-batch invocation of the deployed worker returned HTTP 200 with no batch
failures. Validation did not send any test notifications to users.

Deployment records and the rollback bundle are in
`.local/notification-copy-20261208/`. CloudFormation has not been updated: future
backend releases must preserve **both** workload federation and this formatter.
The shared original artifact in the old template would undo these changes.

## Existing live application

The live Firebase `sendAircraftAlert` relay remains ACTIVE on revision
`sendaircraftalert-00007-qob`, using its original compute service account and
`FCM_RELAY_SECRET` version 2. Before/after comparisons confirmed its service
configuration, build configuration, revision, and existing IAM grants did not
change. No live-app subscriptions were disabled. Apple push credentials,
ingestion workers, ADSB.fi selection, schedules, and existing delivery leases
were not modified.

## Verification

Both AWS role authentication checks passed. One test was sent to the sole enabled
AWS phone registration, and the owner confirmed receipt. The temporary private
operator Lambda and its S3 test bundle were removed afterward. Records, original
and patched code artifacts, and the prepared CloudFormation template are under
`.local/notification-setup-20261206/`. No new iPhone build was required.
