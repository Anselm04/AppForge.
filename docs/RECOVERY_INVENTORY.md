# AppForge Recovery Inventory

This inventory defines what must be recoverable for AppForge to return to service after a severe incident. It intentionally records names, responsibilities, locations, and verification requirements — never secret values.

## Source control

System: GitHub repository `Anselm04/AppForge.`

Must be recoverable:

- Full Git history, refs, branches, and tags.
- Pull requests/issues/releases metadata backup.
- CI/security/deployment workflows.
- CODEOWNERS and review policy.
- Recovery governance policy.
- Latest known-good production SHA.

Recovery evidence:

- Verified Git bundle.
- SHA-256 checksums.
- Clean restore rehearsal.
- `git fsck --full --strict`.
- Exact restored SHA match.

## Off-site recovery storage

Must be recoverable:

- At least one independent encrypted repository backup.
- Prefer two independent providers/credential boundaries.
- Backup decryption key retained independently from GitHub.

Required non-secret configuration names:

- `OFFSITE_BACKUP_PASSPHRASE`
- `OFFSITE_1_ENDPOINT`
- `OFFSITE_1_REGION`
- `OFFSITE_1_BUCKET`
- `OFFSITE_1_ACCESS_KEY_ID`
- `OFFSITE_1_SECRET_ACCESS_KEY`
- Optional equivalent `OFFSITE_2_*` values.

Verification:

- Upload.
- Download.
- SHA-256 validation.
- HMAC validation.
- Decryption.
- Git bundle verification.
- Exact SHA recovery.

## Customer authentication and owner step-up recovery

Customer authentication uses Supabase-confirmed email accounts. A customer must **not** need a phone or Twilio SMS to recover a session, sign in, create projects, or use paid entitlements. A missing phone-verification record is not an authorization failure for ordinary customers. Maintain email verification, rate limiting, CSRF, session revocation, and account deletion controls.

Privileged owner/admin operations remain subject to server-validated owner identity and separate step-up MFA. Owner phone enrollment/SMS and its recovery channels are distinct from the customer email-signup contract; replacing owner SMS with authenticator TOTP requires its own tested, fail-closed migration and recovery procedure.

Disaster-recovery acceptance must independently prove both paths: (1) confirmed email-only customer logs in and uses authorized API resources without Twilio; (2) forged/unverified owner MFA cannot access privileged APIs. No production SMS or cloud provider call is necessary for the source-level qualification. Keep any real recovery codes and secret values outside GitHub. Do not enable Fly.io or paid provider testing as part of this repair.

## Owner identity and privileged access

Must be recoverable:

- GitHub owner access.
- Password-manager recovery.
- At least two independent MFA/passkey/hardware-key paths.
- Offline provider recovery codes.

Never store recovery codes or private keys here.

## Domain registrar and DNS

Must be recoverable:

- Registrar ownership.
- Domain lock/unlock recovery procedure.
- DNS zone/configuration inventory.
- MFA and offline recovery path.

Verification:

- Confirm owner can access registrar independently of daily device.
- Export or otherwise document DNS configuration after material DNS changes.

## Supabase

Must be recoverable:

- Database data and schema.
- Migrations.
- Auth configuration.
- RLS/policies.
- Storage object inventory and restore procedure.
- Required Edge Functions/configuration if used.
- Environment/configuration inventory without secret values.

Verification target:

- Periodic restore into an isolated recovery environment/project.
- Authentication and authorization verification.
- Critical database/RLS checks.

## Fly.io

Must be recoverable:

- App identity and configuration.
- `fly.toml`.
- Required secret-name inventory.
- Deployment/release history sufficient to identify a known-good version.
- Independent record of a known-good production image/release where feasible.
- Production `Dockerfile` and build contract used by Fly remote builds.
- Dependency manifest/lockfile parity required to reproduce the same production builder environment from a trusted SHA.

Required production secret names include:

- `DATABASE_URL`
- `REDIS_URL`
- `JWT_SECRET`
- `COOKIE_SECRET`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `OWNER_EMAIL`
- `OWNER_PHONE`
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_VERIFY_SERVICE_SID`
- `TWILIO_EMAIL_FROM` (or existing explicit `APPFORGE_EMAIL_FROM`): verified Twilio Email sender, never an implicit owner-inbox fallback.
- `SUPABASE_SEND_EMAIL_HOOK_SECRET`: signing secret for the Supabase-to-AppForge hook that delivers through Twilio.
- At least one supported LLM-provider credential used by the runtime router, such as `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `BUILT_IN_FORGE_API_KEY`, `FORGE_API_KEY`, or `OPENAI_API_KEY`.

Verification target:

- Recreate/redeploy exact trusted SHA.
- Rebuild the production Docker builder stage from the trusted SHA before deployment and require it to succeed without relying on developer-machine `node_modules` state.
- Confirm the Docker build uses the repository dependency manifest and lockfile consistently before release.
- Health/readiness/auth-boundary smoke verification.
- After a restore or redeploy, verify every private REST surface still fails closed to anonymous callers before reopening customer traffic.
- Confirm at least one supported LLM provider secret name is present before reopening generation. The built-in Forge credential is optional when another supported provider is configured.
- Confirm the Alpine builder can reproduce the release from the committed lockfile, including the Rollup musl package bootstrap without relying on a developer-machine cache.

### Alpine builder recovery note — 20 September 2026

The production Docker builder now bootstraps the Rollup musl native package with `npm pack` plus direct archive extraction after the clean locked `npm ci`. This avoids the npm Arborist second-install failure seen in release validation while preserving a reproducible clean build. Recovery drills must continue to rebuild the builder stage from a trusted SHA and must not depend on cached developer `node_modules`.

## Shared Redis two-Machine coordination

Recovery invariant reviewed 16 September 2026:

- `REDIS_URL` is a production correctness dependency for the redundant Fly fleet, not an optional performance setting.
- BullMQ jobs, Redis queue claims, build event pub/sub, distributed hard rate-limit buckets, and other cross-instance coordination must use shared Redis so a request routed to the second Machine does not receive unrelated local state.
- Production environment validation fails closed when `REDIS_URL` is missing or malformed.
- The production deployment workflow refuses a release when the Fly secret-name inventory does not include `REDIS_URL`.
- `/api/health/ready` verifies the shared Redis connection in production. Liveness remains process-only so a temporary Redis outage does not cause Fly to restart both otherwise healthy HTTP processes, while readiness correctly removes the affected release from service certification.
- In-memory build queue/rate-limit behavior remains useful for local development and test/degraded-mode coverage, but it is not a certified substitute for shared Redis in two-Machine production.

Verification target:

- Confirm both started Fly Machines use the same production `REDIS_URL` secret name/configuration.
- Confirm `/api/health/ready` returns 503 when shared Redis cannot be reached and returns 200 only after Redis and the database are ready.
- Confirm hard rate limits use Redis-backed buckets in production so alternating requests between Machines cannot double the effective limit.
- Confirm BullMQ/Redis queue claims prevent duplicate project execution across Machines.
- During recovery, restore shared Redis access before declaring the redundant fleet production-ready.

## Single-writer recurring side effects

Recovery invariant reviewed 16 September 2026:

- Both Fly Machines execute the same server bootstrap. Any recurring job that causes an external side effect must therefore be distributed-safe rather than assuming only one process exists.
- The Vanta compliance heartbeat uses a Redis `SET NX` interval-slot claim (`appforge:vanta:heartbeat:<slot>`) so exactly one Machine emits heartbeat evidence for a given interval.
- If shared Redis coordination is unavailable in production, the Vanta heartbeat fails closed and emits no uncoordinated duplicate evidence; it retries on the next scheduled interval.
- Future cron/poller/background features that can charge money, mutate customer data, deploy code, send messages, create compliance evidence, or trigger autonomous work must use BullMQ, a database/Redis lock, an idempotency ledger, or an equivalent single-writer/deduplication mechanism before they are production-critical.

Verification target:

- Start both production Machines and confirm only one Vanta heartbeat is accepted per interval slot.
- Confirm the slot claim is shared through production Redis, not process memory.
- Confirm loss of Redis does not cause both Machines to emit the same recurring side effect.
- Treat a new recurring external side effect without distributed ownership/idempotency as a two-Machine production regression.

## Production service availability invariant

Recovery invariant reviewed 9 October 2026:

- The normal steady-state fleet is exactly two started app Machines with passing health checks and the same immutable release SHA.
- Production disables auto-stop, keeps auto-start enabled, and requires two minimum running Machines. Blue/green replacement retains the healthy fleet until the replacement passes health checks.
- Deployment and scheduled verification share the non-cancelling `fly-production-runtime` concurrency group. Both use the read-only verifier; neither scales the fleet or revives historical stopped Machines.
- Transient replacement states receive a bounded convergence window. Missing capacity, failed health checks, mixed releases or missing commit labels fail verification and require explicit release recovery.
- Shared Redis, single-writer side effects, public readiness, authorization canaries and customer-route checks remain mandatory.

Verification target:

- Require exactly two started app Machines after convergence, passing health checks and identical `GH_SHA` labels. Deployment additionally requires the approved release SHA.
- Run the Fly Production Capacity Guard to verify capacity; a failed guard does not automatically repair or certify the fleet.
- Preserve `auto_stop_machines = false`, `auto_start_machines = true`, `min_machines_running = 2`, liveness checks and blue/green deployment during recovery.
- Run the Production Customer Flow Smoke; transport retries must not mask persistent failures or incorrect authorization responses.

## Production CI boot-liveness invariant

Recovery invariant reviewed 18 September 2026:

- A trusted AppForge SHA is not release-ready merely because client/server bundles were created; the built production server must actually boot and answer `/api/health/live` before the CI release gate can pass.
- The CI liveness probe starts the compiled `dist/server.js` with production settings, waits for the health endpoint, and then performs deterministic process cleanup before reporting success.
- Process cleanup must not overwrite a verified liveness success with a shell/trap exit-code artifact. Conversely, cleanup hardening must never convert a failed or unreachable server into a passing build.
- Any change to the production CI boot probe is recovery-impacting because restore/redeploy procedures depend on the same executable startup evidence before a SHA is treated as known-good.

Verification target:

- Build the production client/server artifacts from a clean dependency install.
- Start `dist/server.js` and require HTTP success from `/api/health/live`.
- Confirm the server process is terminated after the probe without changing the successful job exit status.
- Confirm an early server exit or a liveness timeout still fails the Production Build job and therefore fails the CI Release Gate.

## Production deployment freshness invariant

Recovery invariant reviewed 15 September 2026:

- A queued production deployment must never roll AppForge backward after `main` has advanced to a newer release candidate.
- Production deployment concurrency cancels an older in-progress deployment when the replacement release is ready to enter the same production deployment group.
- Both release validation and the Fly deployment job must resolve `refs/heads/main` from the remote repository and require it to equal `RELEASE_SHA`.
- The release freshness check is repeated immediately before `flyctl deploy` so a SHA that becomes stale after validation cannot be shipped.
- If the current `main` SHA cannot be resolved, the deployment fails closed rather than guessing that a queued SHA is safe.

Verification target:

- Queue a newer `main` release while an older deployment exists and confirm the obsolete deployment cannot become the final production release.
- Confirm a stale `RELEASE_SHA` fails before `flyctl deploy`.
- Confirm the deployed SHA is the same SHA that passed the current CI release gate and remains the current `main` at deployment time.

## Production authorization canary

Recovery invariant reviewed 16 September 2026:

- A production release is not considered recovered merely because `/api/health/live` and `/api/health/ready` succeed.
- Anonymous GET canaries for protected preview, build, project/app, and billing reads must receive HTTP 401.
- Anonymous state-changing POST canaries for AI extraction, agent execution, generation, and checkout must fail closed with HTTP 401 or HTTP 403. A 403 is valid when CSRF protection rejects the request before authentication; neither status permits execution or data access.
- The production deployment workflow probes these boundaries after every release so a route refactor cannot silently convert a recovered system into an exposed one.
- If any anonymous authorization canary returns a successful or otherwise unexpected status after restore or redeploy, keep the release out of service, identify the routing/authentication regression, fix it in source, rerun CI/security/build, and deploy the corrected SHA. Do not bypass the canary to complete recovery.

Verification target:

- Confirm `/api/preview-auth/1` and `/api/build/1` return 401 to anonymous callers.
- Confirm anonymous POST requests to AI extraction, agent build, generation, and checkout entry points are rejected with 401 or 403 before request execution.
- Confirm anonymous project/app and billing compatibility reads return 401.

## Build queue and customer credit recovery

Must be recoverable:

- Build reservation state recorded in the credit ledger.
- Attempt identity (`projectId` + queued `createdAt`) used by build refund idempotency keys.
- Persisted build events required to replay terminal `done`/`error` state after reconnects or worker restarts.
- BullMQ/Redis configuration needed for distributed builds, with Redis-list and in-memory degraded-mode behavior documented in source.

Recovery invariants:

- Every queued build carries a typed, runtime-validated canonical product contract alongside the original prompt; Redis, BullMQ, in-memory fallback, resumed execution, repair cycles, and deployment retries must preserve that exact contract rather than reconstructing it from free text.
- Queue deserialization fails closed when the contract is missing or invalid, and worker admission rejects any job whose original prompt or selected stack disagrees with the persisted project contract before project state is mutated.
- Production must use shared Redis; Redis-list and in-memory fallbacks are not certified as a two-Machine production steady state.
- A failed or incomplete paid build refunds the original reservation with an attempt-specific idempotency key.
- Duplicate queue admission refunds only the duplicate reservation and must not affect the active build reservation.
- If a duplicate job reaches a worker while the same project is already active, the worker uses the same duplicate-refund idempotency key as queue admission before returning. This prevents queue/worker races from stranding or double-refunding credits.
- Terminal build events are persisted before publication so a reconnect can recover the final result even if Redis pub/sub delivery was missed.
- Retry/recovery must never infer billing from the user's current entitlement; it must use the reservation state of the original attempt.

Verification target:

- Exercise duplicate admission through BullMQ, Redis-list fallback, and memory fallback in test/degraded environments and confirm one active build plus exactly-once duplicate refunds.
- Exercise production BullMQ across multiple workers and confirm one logical project build is not executed twice when requests/workers are distributed across Machines.
- Exercise worker failure and timeout and confirm a persisted terminal error plus exactly-once reservation refund.
- Exercise disconnect/reconnect around terminal publication and confirm persisted terminal replay without duplicate execution or charging.

### Explicit interrupted-build recovery — 2026-10-08

The authenticated build event GET is observational: reconnecting subscribes to events and does not enqueue a paused worker. Owners must use **Retry saved build** for `retry_after_error`, `agent_timeout`, `still_building`, or a numbered `still_building_soft_ceiling` pause. The protected resume procedure retains ownership, canonical intent, plan/integration/monetization approval, reservation, and atomic build-claim checks. User cancellation, missing credentials, insufficient credits, and unapproved decisions are not retryable through this action.

A successful claim persists a `build_resume` event before queue admission. Reconnect replay begins at the latest such event, so a prior attempt's pause or terminal error cannot stop the resumed stream. Earlier events remain stored for audit and recovery; they are not deleted. Failed queue admission restores the original pause reason and the existing reservation refund behavior. The client starts a fresh stream after successful resume and stops reconnecting to a recoverable paused worker.

Recovery verification must exercise the pause allowlist and cancellation exclusions, latest-attempt replay, duplicate admission and credit recovery, then a real saved-plan retry across the production workers. Source tests alone do not certify a complete generated-product journey.

### Terminal queue-worker interruption recovery — 2026-10-12

A durable BullMQ job can fail after its worker loses the lock repeatedly without entering the application worker's exception handler. Such a failure must not leave the project indefinitely marked running. The queue failure handler checks recovery automatically; the owner can also use **Check build worker** on an existing running build. This action never starts a build or accepts new approvals.

Recovery requires a retained **failed** queue attempt with a valid canonical job contract and timestamp, matching project and owner, no locally active execution, no newer atomic build claim, and an unchanged queue attempt on recheck. Active, waiting, delayed, completed, missing, mismatched or replaced jobs cannot authorize a pause. Elapsed time alone is not evidence of a stopped worker.

Successful build claims now persist a `build_claim` event with their timestamp in the same database transaction as the running-state transition. Recovery refuses a newer claim before credit settlement, and its conditional database update independently checks owner, running status, the inspected update timestamp and absence of a newer claim. This protects a new starter racing with recovery of a retained old failure. Claim events use the existing event table; no schema migration is required.

A charged attempt uses `build-refund-<projectId>-<createdAt>`, identical to normal worker failure recovery. Failed refund settlement prevents the pause. Unlimited attempts do not create credit grants. A successful conditional transition sets `paused` / `retry_after_error`, clears its reservation/spend bookkeeping and records a terminal error; approved plan, contract, coordination, saved files and artifact version remain intact. Retrying still follows the existing owner, canonical intent, approvals, credits and queue-admission controls.

Each worker also records a monotonic `build_execution_claim` under the project row lock. The shared database adapter checks the current execution and starter claim in a short transaction before build mutations, including snapshots, evidence, refunds and status. Recovery atomically inserts a revocation claim with the pause. Same-host redelivery joins its existing attempt without refunding the active reservation. A newer retry acquires durable ownership and aborts the old execution; obsolete cleanup cannot erase the replacement’s active state or runtime events. A worker that loses ownership aborts its pipeline and skips normal failure/refund handling; deployment checks ownership immediately before provider work. Audit-only agent text avoids per-token row locking and carries its attempt identity. Live streams discard messages from older attempts, including late terminal recovery messages. Ordinary owner database actions retain their existing behavior. Artifact edits, snapshots and recovery checkpoints acquire the project row before their existing advisory lock, matching the worker fence and preventing inverted lock order during a concurrent retry.

Verification must cover terminal worker failures, original refund identity, unlimited reservations, wrong ownership, nonfailed and replaced jobs, invalid timestamps, newer claims, failed refund settlement and lost conditional-update races. Claim timestamp insertion and the guarded SQL predicate are checked through the actual persistence seam. Full release checks and a live owner build recovery/retry are required before claiming customer-flow readiness.

## Stripe

Must be recoverable:

- Product/price identifiers.
- Webhook endpoint configuration.
- Subscription/entitlement mapping logic.
- Required webhook secret recovery/rotation procedure.
- Billing reconciliation procedure.
- Shared PostgreSQL `stripe_webhook_events` replay ledger and advisory-lock behavior.

Recovery invariant:

- Stripe event processing is multi-Machine safe only when both Machines share the same PostgreSQL database. `processStripeEventOnce` takes a transaction-scoped PostgreSQL advisory lock derived from the Stripe event ID, checks the shared event ledger, runs the handler once, and records the event before releasing the transaction.
- A delayed payment-failure notification reconciles the current Stripe subscription status rather than forcing `past_due`. A failed Stripe lookup returns a retryable webhook error without changing local status.
- Subscription cancellation updates match both the user and canceled subscription ID so a late cancellation cannot revoke a replacement subscription.

Verification target:

- Deliver the same controlled test-mode webhook concurrently to both Machines and confirm only one handler execution/ledger insertion.
- Controlled test-mode checkout/webhook path.
- Deliver an old payment-failure event after a successful retry and confirm the subscription remains active; repeat with a temporary Stripe lookup failure and verify no local write until retry succeeds.
- Replace a canceled subscription, replay its cancellation, and confirm the replacement retains its status and tier.
- No production secrets stored in repository backup.

## Snapshot source-of-truth recovery

Recovery invariant reviewed 15 September 2026:

- A build snapshot selected as current and the canonical `projects.generatedFiles` copy must be synchronized in the same database transaction.
- Snapshot activation must reject a snapshot that does not belong to the target project.
- Successful snapshot activation must invalidate the live-preview cache so preview, rollback, download, and deployment reads converge on the newly active state.
- A recovery or rollback procedure must use the same snapshot activation function rather than independently changing snapshot flags and project files.

Verification target:

- Activate a prior snapshot and confirm it becomes the sole current snapshot while `projects.generatedFiles` matches its file set.
- Confirm a snapshot from another project cannot be activated.
- Confirm the next preview/read after activation observes the restored snapshot rather than stale cached output.

## Generated-product certification recovery

Recovery invariant reviewed 23 September 2026:

- Technology-stack selection is governed by explicit stack adapters. Unknown explicit stacks must fail instead of being silently converted to React.
- Structural-only adapters (mobile native, desktop native, browser extensions, and Python-native outputs where configured structural-only) must never be promoted to production-certified deployment until their native runtime/toolchain has been verified.
- Production certification must read the canonical product contract's selected stack and enforce the adapter's runtime/deployment status before deployment.
- Recovery of generated-product certification must preserve the adapter registry and stack-specific build/runtime metadata so a restored AppForge instance cannot misclassify structural output as a live deployable product.

Recovery invariant reviewed 18 September 2026:

- A production build is not recoverable or releasable unless its numbered requirement contract and linked executable behavioral tests are retained with the generated source.
- Generated code must be installed, tested, built, and booted only in a disposable Sprites or Docker environment. Recovery must never replace an unavailable isolation provider by executing customer-generated code on an AppForge production host.
- The Sprites bridge configuration consists of `SPRITES_BUILD_URL` (or the compatible `SPRITES_EXEC_URL`) and `SPRITES_API_TOKEN`. Provider ownership, endpoint recovery, credential rotation, and a controlled proof run must remain independently available to the owner.
- An isolated success response is valid only when it includes an isolation ID and explicit passing evidence for install, tests, build, and runtime. Missing or partial evidence fails closed.
- Fly deployment certification requires the live site to serve the SHA-256 identity of the exact validated generated artifact before root, asset, and real-browser checks run.
- The terminal customer `done` event must remain withheld until the remote deployment returns matching artifact identity plus successful HTTP, asset, and Chromium evidence.

Verification target:

- Restore or rotate the Sprites bridge credentials and run a controlled generated product through install, behavioral tests, build, and runtime boot in a disposable environment.
- Disable both Sprites and Docker isolation and confirm production generation fails at the isolation gate without starting generated code on the AppForge host.
- Tamper with or remove the deployed `/.well-known/appforge-build.json` identity and confirm production certification fails.
- Restore the exact validated artifact, verify the identity matches, then confirm root, same-origin assets, and the rendered browser page pass before a terminal success event is emitted.

Must be recoverable:

- Sprites bridge account ownership, endpoint configuration, and token rotation.
- Fly account ownership and deployment token rotation.
- Generated requirement manifest, executable tests, source snapshot, and artifact SHA-256 certification evidence.
- A Docker isolation runtime as an independently controlled alternative where the production architecture provides it.

## Browser authentication continuity recovery

Recovery invariant reviewed 20 September 2026:

- Supabase refresh credentials remain server-managed in Secure/HttpOnly cookies and must never be copied back into localStorage.
- The current browser-tab/session bearer token may be mirrored in sessionStorage so a normal page reload does not erase the credential required by `auth.me`, protected API calls, and server-side owner recognition.
- The durable localStorage record contains only the non-secret user identity used for UI continuity. It must not be treated as proof of authentication or owner status.
- Owner/Admin authorization remains server-derived through `auth.me.isOwner` and `ownerOnlyProcedure`; a client-stored email or user record must never grant owner access.
- When a bearer token is expired or rejected, AppForge removes the sessionStorage bearer and falls back to the server HttpOnly session/refresh-cookie path. Sign-out clears both the user continuity record and the browser-session bearer.

Verification target:

- Sign in as a confirmed user, reload the same browser tab, and confirm protected `auth.me` remains authenticated.
- Sign in as the canonical owner, reload the page, and confirm the server again reports `isOwner: true` and the Admin navigation remains visible.
- Close the browser session and confirm no refresh token exists in Web Storage.
- Expire/reject the bearer and confirm AppForge removes the stale sessionStorage token and uses the secure server cookie refresh path rather than trusting the local user record.
- Confirm a non-owner cannot obtain Admin access by editing localStorage or sessionStorage.

Must be recoverable:

- Supabase project ownership and public client configuration.
- Server-side access/refresh cookie behavior and rotation.
- The browser-session access-token continuity contract.
- Canonical owner authorization logic and owner-only server procedures.

## AI providers and automation services

Must be recoverable:

- Provider account ownership.
- Credential rotation path.
- Quota/limits/configuration required for AppForge agents.
- Safe fallback/degraded-mode expectations where applicable.

AI systems must never be the sole holder or chooser of recovery credentials or trusted restore points.

## Observability and incident evidence

Must be recoverable or independently accessible:

- Deployment logs.
- Security workflow results.
- CI status history where practical.
- Monitoring/alerting account access.
- Incident timeline records without secret values.

## Recovery dependency rule

Any new critical provider, database, deployment target, authentication mechanism, billing dependency, secret-management system, object store, shared coordination service, recurring side-effect worker, or AI execution environment must be added to this inventory in the same change that makes it production-critical.

If a critical dependency cannot be independently recovered, it must be treated as an unresolved resilience risk.

## Quarterly owner review

Confirm:

- Two independent owner recovery paths.
- Independent backup decryption-key access.
- At least one off-site backup restore succeeds.
- Latest known-good production SHA is recorded.
- Provider ownership and recovery access still work.
- Recovery documentation matches current architecture.
- Shared Redis is reachable and required by both production Machines.
- Recurring external side effects still have distributed single-writer/idempotency controls.
- Exact two-Machine Fly production recovery is still enforced by deployment, capacity guard, readiness, and customer smoke workflows.
- No discontinued provider remains an undocumented dependency.

This document contains no secret material by design.

## Live customer-shell browser recovery invariant

Recovery invariant reviewed 21 September 2026:

- A release is not fully certified by HTTP route availability alone; the deployed customer shell must remain interactable in a real mobile Chromium session.
- The post-deploy gate must prove the landing prompt accepts text and enables Generate, the compact navigation opens, the language menu exposes more than 100 choices, selecting French changes the live document locale and translated controls, and both dark/light theme controls toggle successfully.
- This browser check runs only after the exact release SHA has deployed, two-Machine reconciliation has passed, live/readiness checks are green, private API boundaries fail closed, and customer entry routes return non-empty HTTP 200 responses.
- A browser-shell failure blocks release certification even when health endpoints remain green, because a reachable service with broken primary controls is not equivalent to a recoverable customer-ready release.

Verification target:

- Run the production deployment workflow for the exact trusted SHA.
- Require the Chromium customer-shell step to pass against the public Fly production URL.
- Treat missing prompt interaction, broken compact navigation, fewer than 100 language choices, failed French locale application, or non-functional theme toggles as a production regression requiring correction before the release is considered customer-ready.

## Generated-product deployment contract

Recovery invariant reviewed 28 September 2026:

- Production deployment must pass the canonical generated-product deployment contract before any provider action. The selected stack, runtime metadata, deployment metadata, required environment/config artifacts, database migration/schema evidence when required, and requested worker/scheduled-job support must agree with the canonical product contract.
- Production destinations are fail-closed: only the trusted production destinations implemented by AppForge may be used, and the selected stack adapter must explicitly support the requested destination.
- Every packaged production artifact carries `appforge.production.json` with the deployment version, startup and health contract, domain/TLS policy, asset handling, database requirements, worker/scheduled-job policy, scaling/resource limits, bounded deploy and health timeouts, and rollback policy.
- Production identity remains SHA-256 based. The deployed build identity must match the exact validated artifact before AppForge may report success; the deployment manifest is also hashed and returned with the verified deployment result.
- A successful production certification emits a deployment audit record tied to destination, stack, artifact SHA-256, artifact version, verified URL, and verification timestamp. A missing or failed verification must never be converted into a successful deployment record.
- Recovery uses the previous verified artifact/version as the rollback target. Operators must not mark an unverified artifact current merely because generation, provider upload, or container startup succeeded.
- These invariants apply to generated customer products independently of the AppForge host deployment. They do not authorize direct execution of generated code on the AppForge host or reuse of AppForge production credentials.

## Operations and observability recovery invariants

Section 23 observability is part of production recovery evidence:

- Structured application logs must remain recursively redacted before console/Sentry emission; production diagnostics must never expose credentials or secret values.
- `/api/health/live` remains process-only liveness. `/api/health/ready` remains dependency-aware readiness. The full health endpoint may report coarse database/Redis state, while detailed operational diagnostics remain authenticated.
- `/metrics` is the Prometheus-compatible operational metric surface. It contains aggregate operational labels only and must not contain user prompts, email addresses, access tokens, cookies, API keys, or generated source.
- Build, deployment, model, and pipeline-agent telemetry must remain tied to actual execution paths. A generated file, queue admission, provider upload, or model response is not a successful build/deployment unless the existing completion and production-verification gates succeed.
- Queue diagnostics must report the actual active backend (BullMQ, Redis list, or local degraded memory queue), queue depth, worker activity, Redis configuration/connection state, and explicit capacity values.
- Owner diagnostics remain protected by `ownerOnlyProcedure`; normal authenticated users receive only coarse service diagnostics. Public health routes must not reveal integration secrets or owner-only operational traces.
- Operational alert rules cover queue backlog, database/Redis availability, repeated build/deployment failures, rate-limit pressure, HTTP error/latency pressure, and process capacity. Recovery is not complete while critical observability alerts remain active without an understood incident explanation.
- Grafana/Prometheus dashboards are derived from the same metrics emitted by the application. A dashboard panel with no live application metric is documentation only and must not be treated as recovery proof.

## Section 24 durable generated-product recovery checkpoints

Recovery invariant reviewed 28 September 2026:

- Every successfully validated final generated-product snapshot is recorded in `recovery_checkpoints` with its project ID, snapshot ID, artifact version, and the immutable snapshot SHA-256.
- A production-verified recovery point additionally records deployment contract version, deployment-manifest SHA-256, verified live URL, and source `production_verified`.
- Recovery checkpoint creation revalidates snapshot ownership, artifact version, and persisted artifact SHA-256 before storing or updating a checkpoint.
- `project_id + artifact_version + source` is unique so retrying checkpoint persistence cannot create ambiguous duplicate recovery points.
- Failed deployment, failed preview, provider outage, interrupted build, or partial generation must never replace the newest known-good checkpoint.
- The safe rollback API selects the newest known-good checkpoint and activates its exact snapshot through `markSnapshotAsCurrent`; it never copies working files or toggles snapshot state independently.
- Source-only structural products may use a `validated_artifact` checkpoint. Production rollback must prefer a `production_verified` checkpoint and rerun production verification after redeployment.
- Queue interruption, duplicate attempts, failed/incomplete builds, credit refunds, paused builds, database/migration incidents, provider failures, preview failures, and partial generation follow the procedures in `docs/RECOVERY_AND_ROLLBACK.md`.

Verification target:

- Complete a validated build and confirm a `validated_artifact` checkpoint records the exact snapshot version and SHA-256.
- Complete a production-certified build and confirm a `production_verified` checkpoint records deployment version, deployment-manifest SHA-256, and verified live URL.
- Attempt to record a checkpoint with a mismatched snapshot, version, or artifact hash and confirm it fails closed.
- Restore the newest known-good checkpoint and confirm atomic snapshot activation invalidates preview cache and preserves artifact integrity.
- Confirm failed/partial/deployment-error paths leave the prior known-good checkpoint unchanged.
- Confirm recovery governance requires the Section 24 runbook whenever recovery-critical implementation changes.

## Section 25 build-status and approval recovery invariants

Recovery invariant reviewed 29 September 2026:

- Build lifecycle stage is durable state. Recovery must preserve the distinction between researching, planning, architecture, generating, persisting, validating, repairing, previewing, browser verification, deployment, monetization, production candidate, and production certified.
- A validated artifact is not production-certified. Snapshot persistence or compile/test success may set project status to `validated`, but only verified production deployment may set `production-certified`.
- Output maturity is independently recorded as structural, runnable, verified, or certified so recovery does not infer maturity from file presence or a generic completed flag.
- `failure_stage` records the stage active when the project enters a failed state, so incident recovery identifies the failing boundary rather than only a generic failure.
- Plan, monetization, and external-integration approvals are persisted before generation. Recovery must not silently approve a plan, enable monetization, or request integration credentials.
- An approval hold preserves the canonical prompt, product contract, selected stack, validated plan, and original paid reservation. Resume reuses that exact persisted context rather than reclassifying the prompt or charging a second reservation.
- A plan revision request is persisted and fed back to Planner before generation resumes.
- AppForge workspace/preview routes are not equivalent to a deployed generated product. Recovery must never present an AppForge shell URL as the generated product's production URL.
- A post-generation file edit invalidates any prior production certification and returns the project to validated production-candidate state until production verification is repeated.

Verification target:

- Confirm a newly created build exposes durable stage transitions and exact output maturity.
- Confirm a validated snapshot is `validated` / `production-candidate`, not `completed` or `production-certified`.
- Confirm production certification occurs only after deployment identity, runtime/HTTP checks, and applicable browser verification succeed.
- Confirm plan, monetization, and integration approval holds occur before Coder generation and can be resumed from the same canonical contract without a second reservation.
- Confirm a plan revision is incorporated before generation resumes.
- Confirm failure state captures the exact failing stage.
- Confirm no fallback live-product URL points to an AppForge application route when no verified generated-product URL exists.

## Section 26 evidence and audit-trail recovery invariants

Recovery invariant reviewed 30 September 2026:

- Project evidence is append-only at both application and database layers. Direct UPDATE/DELETE of evidence rows is rejected; FK cascade cleanup is permitted only as part of deleting the owning project. Recovery must restore prior evidence rows; retries, repairs, redeployments, and self-healing add new evidence and never overwrite earlier events.
- Intake evidence preserves the original prompt, canonical product contract, resolved product intent, and selected technology stack.
- Research evidence preserves the actual queries, accepted and rejected sources, decisions, uncertainty, conflicts, and provider failures used by planning.
- Planning evidence preserves architecture, implementation tasks, requirement mappings, implementation sequence, plan revisions, and approval state.
- Generated source remains authoritative in the versioned working/final artifact stores. Evidence binds those files to project artifact versions, snapshot IDs, integrity metadata, and SHA-256 hashes rather than duplicating mutable source copies.
- Validation, repair, security, integration, monetization, deployment, and certification results are durable project evidence. Failed attempts are evidence and must survive a later successful retry.
- Production certification evidence must identify the exact verified snapshot/version/hash and the deployment verification record. A prior production checkpoint must never certify a different current snapshot after regeneration, repair, or rollback. A production candidate is not production-certified evidence.
- User evidence access remains scoped to the owning project user. Cross-project owner audit access remains protected by server-side `ownerOnlyProcedure`.
- Recovery is incomplete if project evidence, versioned snapshots, recovery checkpoints, or their artifact identities disagree.
- Unresolved validation/security risks shown as current evidence must come from the active current snapshot, not merely the highest-version snapshot. This matters after rollback, when a newer failed snapshot may remain preserved for audit.

Verification target:

- Create a project and confirm intake evidence contains the unchanged prompt, contract, product intent, and selected stack.
- Complete research/planning and confirm queries, sources, decisions, architecture, tasks, and requirement manifest are visible through the evidence bundle.
- Force a validation/repair retry and confirm both the failed validation and repair attempt remain after the later successful validation.
- Confirm versioned generated files remain recoverable from snapshots and match the artifact version/integrity/hash exposed by evidence.
- Exercise monetization/integration approval and deployment paths and confirm their outcomes append evidence without deleting earlier events.
- Confirm a failed deployment retry remains in the trail and a later verified deployment adds separate certification evidence for the exact artifact.
- Confirm an older production-verified checkpoint does not set `productionVerified` for a newer or rolled-back current snapshot unless snapshot ID, artifact version, and SHA-256 all match exactly.
- Confirm direct UPDATE/DELETE attempts against `project_evidence` are rejected while owning-project deletion can still cascade its evidence rows.
- Confirm project users can read only their own audit trail and the admin project-evidence endpoint remains owner-only.
- Exercise self-healing/redeployment and confirm repair, failure, deployment, and certification evidence remains additive across recovery cycles.

## Section 27 certification-logic recovery invariants

Recovery invariant reviewed 30 September 2026:

- Certification is a fail-closed evidence decision, not a synonym for build completion or successful deployment.
- The canonical certification ladder is: structured, generated, runnable, behaviorally verified, deployment verified, monetization verified, production candidate, production certified.
- Structural-only or compile-only stacks may be preserved and recovered as source artifacts, but recovery must never upgrade them to runnable, production candidate, deployed, or production certified without a verified native runtime/toolchain.
- Production certification is product/stack specific. Browser products require verified live HTTP identity plus real browser rendering; service products require verified runtime health endpoints; structural/native outputs require their own native verification before becoming deployable.
- Production certification requires applicable requirement resolution, linked passing behavioral tests, runtime evidence, security evidence, deployment evidence, operational evidence, and recovery evidence for the exact current artifact.
- If monetization was requested, production certification additionally requires same-artifact verified monetization/provider/entitlement evidence. Approval to generate billing code is not monetization verification.
- Missing or stale evidence must keep the project below production certified and record the missing evidence in the certification audit trail.
- Self-healing follows the same certification rules as a normal build. A repaired artifact receives fresh validated and production-verified recovery checkpoints and must be re-certified from its own evidence rather than inheriting the prior artifact's certification.
- Recovery must preserve the exact artifact version and SHA-256 associated with certification evidence. A rollback or repair invalidates certification until the restored/repaired artifact satisfies the certification decision again.

Verification target:

- Confirm a structural-only stack stops at generated/source maturity and cannot become production candidate or production certified.
- Confirm a runnable product with resolved requirements and passing linked behavioral tests can become a production candidate before live deployment evidence exists.
- Confirm browser products fail certification when browser verification is missing even if HTTP deployment succeeds.
- Confirm service products fail certification when required health verification is missing.
- Confirm a monetized product remains production candidate when billing/provider/entitlement verification is absent, even after successful application deployment.
- Confirm verified monetization evidence applies only to the same artifact version.
- Confirm a non-monetized runnable product reaches production certified only when all applicable requirement, behavioral, runtime, security, deployment, operational, and recovery evidence is present.
- Confirm self-healing cannot restore production certified status unless the repaired artifact independently satisfies the same certification rules.

## Section 27 monetization-certification recovery review

Recovery invariant reviewed 30 September 2026:

- A monetized generated product is not production certified from billing-code generation or user approval alone.
- Production monetization verification is tied to the exact current artifact version, snapshot identity, SHA-256, and verified live URL.
- The deployed product must expose its server-side billing health endpoint and report `configured=true`, `verified=true`, and `state=connected` before monetization evidence can satisfy production certification.
- A missing, unreachable, malformed, unconfigured, or provider-failing billing-health response records unverified monetization evidence and leaves the artifact below `production-certified`.
- Recovery, rollback, and self-healing must rerun the same deployed billing verification for the restored or repaired artifact; monetization evidence from an older artifact version must not be inherited.
- Billing-health verification must never accept client-side state, configuration presence alone, route existence alone, or monetization approval as proof that the provider and configured price are working.

Verification target:

- Confirm approval-only monetization evidence cannot certify an artifact.
- Confirm a monetized deployment with failed or unconfigured billing health remains a production candidate and records the failed evidence against that artifact version.
- Confirm a deployed monetized artifact can satisfy the monetization gate only when its billing health reports configured, verified, and connected.
- Confirm a new artifact version cannot reuse the prior version's monetization evidence.
- Confirm self-healing and rollback re-enter the same fail-closed monetization verification path before production certification.

## Section 29 CI and release infrastructure recovery review

Recovery invariant reviewed 1 October 2026:

- Production release evidence is commit-specific. A release may proceed only when the exact current `main` SHA has a successful CI Pipeline run and a successful Security Scanning run.
- Manual production dispatch is not a bypass. It must resolve to current `main`, prove exact-SHA CI/security evidence, and then rerun release validation before deployment.
- Failed, cancelled, missing, stale, or still-running required evidence is not success. The deployment gate must fail closed rather than infer success from branch state or an earlier commit.
- Contract, planner, research, generated-project structure, generated-code completeness/security, isolated-build behavior, and recovery guardrails are explicit CI prerequisites instead of relying only on incidental inclusion in the broad test suite.
- CI and PR-preview artifacts carry a SHA-256 manifest that is verified before the artifact is retained. Missing or mismatched hashes block the gate.
- The PR preview workflow must boot the exact built server and prove runtime liveness. It must not claim a Vercel preview deployment because automatic Vercel Git deployment is disabled in this repository.
- Production deployment must continue to verify that every started production Machine serves the exact release SHA after deployment.

Verification target:

- A failed exact-SHA Security Scanning run blocks both automatic and manual production release.
- A missing exact-SHA CI run blocks manual production release.
- A stale SHA cannot deploy after `main` advances.
- Product-factory validation failure blocks Production Build and the CI Release Gate.
- Artifact-integrity mismatch fails before upload/promotion.
- Preview build/runtime failure fails the preview deployment gate.
- Recovery checks remain mandatory and cannot be skipped by successful unrelated jobs.

## Section 30 Final Product-Factory Flow recovery review

Recovery invariant reviewed 1 October 2026:

- The final customer handoff is governed by one authoritative product-factory verdict, not by a legacy generic `completed` status or a deployment-only success.
- Production readiness requires the validated contract, resolved intent, selected stack, live research, architecture/plan, completed specialist-agent outputs, real persisted source, requirement preservation, placeholder protection, requirement-linked evidence, isolated build/runtime verification, exact-artifact preview/deployment/live verification, requested monetization/entitlement proof, operational monitoring, and recovery evidence.
- The final verdict is fail-closed: a lower-level certification decision cannot make `productionReady` true when an earlier product-factory stage is missing.
- Legacy project status `completed` is not accepted by the build worker as proof that the current attempt reached the validated/certified final flow.
- Any incomplete applicable final-flow step is emitted as an explicit limitation and is included in the project evidence bundle.
- The project may be marked `production-certified` only when the authoritative Section 30 report has `productionReady: true`; otherwise it remains validated/production-candidate.
- Structural-only outputs remain honest source deliverables and expose runtime/deployment limitations instead of being presented as production-ready.
- The final-flow report is bound to the current persisted artifact and exact deployment evidence, so stale artifacts cannot inherit readiness.

Verification target:

- Missing contract, research, plan, coordination, artifact, isolation, deployment, monitoring, monetization, or recovery evidence must keep `productionReady` false.
- The final build event must carry `productionReady`, the full final-flow report, and explicit limitations.
- Project evidence must expose the same report and limitations for customer/admin audit.
- No final-flow code path may restore `completed` as a shortcut to production readiness.

## Production readiness convergence recovery review

Recovery invariant reviewed 1 October 2026:

- AppForge intentionally binds HTTP liveness before database/schema/Redis initialization completes so a dependency outage does not create a process restart loop.
- `/api/health/live` proves only that the HTTP process is alive. It must never be treated as production readiness.
- `/api/health/ready` remains the dependency-aware release gate and may legitimately return HTTP 503 while schema migrations, the application database, or shared Redis are still converging after a blue/green rollout.
- Production verification must therefore poll readiness for a bounded startup window instead of treating the first transient 503 as a permanent release failure.
- Every non-200 readiness response is surfaced in release logs so a persistent failure identifies whether startup, database, or Redis remains unhealthy.
- The gate remains fail-closed: if readiness never reaches HTTP 200 within the bounded window, customer-flow verification, exact-SHA confirmation, and browser verification must not proceed.

Verification target:

- A newly started release may return transient readiness 503 responses without being falsely failed before its dependencies finish initialization.
- A persistent startup/database/Redis failure still fails the deployment.
- Readiness response bodies remain visible in deployment evidence for diagnosis.
- Liveness success alone can never promote a release.

## Gate 1 production authentication lifecycle recovery review

Recovery invariant reviewed 4 October 2026:

- The production authentication lifecycle gate is a manual release-certification workflow, not a recovery mechanism and not a substitute for Supabase authentication backups or configuration recovery.
- The gate intentionally uses fresh real mailboxes/aliases and real production email-confirmation URLs. It must never manufacture, bypass, or persist confirmation tokens in repository history, workflow artifacts, logs, or recovery backups.
- Authentication reliability is not accepted from a single green pass. Each confirmed test account must survive ten logout/relogin cycles, hard reload/reopen checks, ten fresh-browser-context logins, and anonymous protected-route denials.
- The production customer-journey canary additionally re-authenticates ten times while the same build remains active, then reconnects to that same project and requires it to finish without becoming a duplicate or losing ownership/state.
- A separate second fresh hCaptcha token is required to start an independent second production build after the first is certified. The first project must remain production-certified after the second build completes.
- The reusable canary password remains an Actions environment secret, and confirmation URLs are transient inputs that must not be copied into recovery documentation.
- A recovered production environment is not considered authentication/build-continuity ready for paying customers until the repeated auth and build-continuity gates pass on the recovered revision.
- Failure of any required repetition is release-blocking evidence; recovery procedures must fix the underlying production authentication, session, queue, or persistence issue rather than weaken or skip the gate.

Verification target:

- Complete signup + real Gmail confirmation for ten independent fresh aliases/accounts.
- For every confirmed account used in the browser certification, require ten logout/relogin cycles with anonymous state proven after each logout.
- Require ten fresh browser-context logins plus hard reload continuity.
- During a real production build, perform ten logout/re-authentication cycles and prove the same project ID remains accessible and continues normally.
- Reconnect to the original build stream and require production certification.
- Start a second independent build with a different fresh hCaptcha token, require a different project ID, and confirm both products remain production-certified and independently reachable.
- Confirm no confirmation URL, password, access token, refresh token, mailbox credential, or hCaptcha token is committed to Git, uploaded as an artifact, or added to recovery documentation.

## Owner admin SMS MFA recovery invariant — 4 October 2026

- Owner admin APIs are not authorized by owner email alone. A valid short-lived
  admin MFA cookie is also required.
- The browser never chooses the SMS destination. Production uses only the
  server-side `OWNER_PHONE` value, with Twilio Verify credentials retained in
  the deployment secret store.
- The admin MFA cookie is HttpOnly, Secure in production, SameSite=Strict,
  bound to the current AppForge primary access token and browser user agent,
  and expires after a short interval.
- Normal sign-out clears the dedicated admin MFA cookie. A different or newly
  issued primary access token cannot reuse an old admin MFA cookie.
- Recovery must never restore, manufacture, or copy an admin MFA cookie as a
  substitute for a real Twilio verification.
- Logs, Git history, documentation, CI artifacts, and recovery backups must not
  contain the real owner phone number, SMS code, Twilio auth token, or full
  MFA-cookie value.

Verification target:

- After recovery, an authenticated owner without SMS MFA receives no admin data.
- A non-owner cannot request or verify the owner admin challenge.
- A real Twilio Verify challenge goes only to the configured owner phone.
- Wrong, expired, missing, and reused codes do not unlock admin access.
- A successful code creates only a short-lived session-bound admin authorization.
- Logout, a new primary login token, expiry, or a changed browser fingerprint
  requires SMS verification again.
- Production deployment refuses release when any required owner-MFA secret name
  is absent.

### Production admin MFA certification workflow

The repository includes a production browser challenge gate for owner MFA.
Recovery and release certification must preserve this behavior:

- the automated challenge gate authenticates the owner, reaches the locked admin
  screen, and requests a real Twilio Verify SMS to the fixed server-side owner phone.
- the real six-digit code is never accepted as a GitHub workflow input, secret,
  artifact, log value, or repository value.
- final live verification is completed only in a secure interactive browser
  session where the owner enters the code received on the physical phone.
- that interactive proof must confirm admin data is unavailable before MFA,
  available after approval, remains available across a hard reload only within
  the short MFA lifetime, and becomes locked again after logout plus a new login.

### Durable queue and live certification recovery

Production build admission requires BullMQ. Redis-list and process-memory fallback
are development-only; a BullMQ enqueue failure must reject admission and exercise
the existing reservation rollback. A restore must retain the durable Redis queue
and database ledger, then prove accepted jobs resume without another debit.

Owner SMS challenges accept exactly six ASCII digits through the shared schema.
Restoring this validator does not replace the required real Twilio challenge,
rejected wrong/expired/reused codes, or session-bound logout checks.

Production browser gates install the locked verifier from
`scripts/browser-verifier/package-lock.json` independently of application npm
dependencies. Restore both package manifests and the installer. Delivered-email
confirmation, new browser contexts and ten return-login cycles remain mandatory.

Production builds inject Sentry debug IDs into client and server artifacts. Upload
requires SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT. The repository variable
APPFORGE_SENTRY_SOURCEMAPS_REQUIRED=true makes missing credentials block a main
build. Without it, CI emits an explicit unverified-upload warning; such a build
is not evidence of working monitoring or actionable production alerts.

### Dedicated AppForge payment recovery

Recover the dedicated APPFORGE_STRIPE_ACCOUNT_ID, STRIPE_SECRET_KEY and
STRIPE_WEBHOOK_SECRET together, plus the seven AppForge subscription and credit
price secrets. The account behind the key must match before checkout, portal or
webhook processing. Never restore website/marketing credentials into AppForge.

Recreate the webhook subscription including checkout.session.async_payment_succeeded.
Unpaid sessions grant no credits. Completed and delayed settlement share one
PaymentIntent ledger identity. Refunds use current cumulative provider state and
retry when a tagged AppForge credit purchase has not yet been recorded. Paid
subscription invoices grant once from their settled line price, while current
subscription state controls entitlements. Recover the payment ledger with the
credit ledger; replay must not mint another grant or revoke replacement plans.

A dedicated account and live checkout/webhook/database/UI certification are
required before this billing configuration is deployed. Do not treat unit tests
as real-money certification or reuse another product's catalog as a shortcut.

### Shared Stripe account product isolation — 5 October 2026

Recovery invariant:

- AppForge uses the same Stripe account as other independent products; account-level isolation is not required and `APPFORGE_STRIPE_ACCOUNT_ID` must not be restored or reintroduced.
- Recover `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and only the AppForge-owned subscription/credit Price IDs used by AppForge.
- AppForge checkout metadata remains namespaced with `product_line=appforge`; AppForge entitlements and credit records must only be created from AppForge-owned prices and valid settled AppForge payments.
- Stripe events for unrelated products in the shared account must never create, change, cancel, refund, or grant AppForge entitlements/credits.
- The external marketing integration is optional. The catalogue website and every other product are not AppForge runtime, billing, deployment, or recovery dependencies.
- The product-isolation repair/release gates must fail closed if obsolete account-level Stripe isolation or production-facing cross-product coupling is reintroduced.

Verification target:

- Verify all AppForge subscription and credit Price IDs resolve to the intended AppForge products before reopening paid traffic.
- Exercise AppForge checkout, delayed/replayed webhook delivery, refund, cancellation, failed-payment reconciliation, and entitlement/credit idempotency.
- Deliver representative unrelated-product Stripe events from the shared account and confirm AppForge acknowledges/ignores them without mutating AppForge billing state.
- Confirm a deliberately AppForge-marked event with a non-AppForge price fails closed and grants nothing.

## 2026-10-08 authenticated build-entry hotfix

- Signed-out visitors are blocked from the build entry routes and redirected to sign-in before the build UI mounts.
- The server-authoritative owner identity bypasses customer CAPTCHA/moderation/credit gates only for the owner; customer gates remain fail-closed.
- Recovery validation must confirm a restored release preserves both boundaries: unauthenticated build entry remains closed and the verified owner can start a build without a customer CAPTCHA token.

## Signup confirmation and verification recovery — 2026-10-08

See `docs/AUTH_RECOVERY_RELEASE.md`. Initial signup and password recovery use server-side Supabase link generation plus Twilio Email; resend, email changes and reauthentication use the signed Supabase Send Email Hook delivering through Twilio Email. Cloudflare only provides domain/DNS and support forwarding. Restore and verify both Twilio delivery paths, the Supabase public/service credentials, trusted HTTPS confirmation origin and shared Redis abuse bucket. A healthy liveness endpoint does not prove these integrations work. Use controlled mailboxes and an immutable release revision for recovery evidence; never persist confirmation links, passwords, session cookies, or private keys in the report.

## Generated artifact preservation

Generation and edit hardening must retain approved source, backend and compliance modules even when the artifact exceeds historical golden file-count limits. Explicit user edits may delete files; automatic cleanup must not silently remove them. The approved-plan code-generation gate remains mandatory and rejects missing planned files. Regression evidence: `iterateReliable.test.ts` and `productHardeningGuardrails.test.ts`.

## Live build display recovery

The build page keeps a bounded recent-activity window and coalesces consecutive streaming chunks by agent. This display policy does not modify persisted event history, Redis delivery or recovery markers. A refresh reconstructs the display from the saved current-attempt events. Regression evidence: `src/lib/__tests__/buildLogView.test.ts` exercises 20,000 chunks, immutable snapshots and newest-failure retention.

## Code generation repair recovery

A code-generation rejection is a failed validation result in the bounded surgical repair loop, not a fatal restart that skips all completed tasks. Persist the rejected artifact and failure evidence before repair. Dependency diagnostics include the current package manifest; repair patches may target existing artifact files or paths owned by the approved plan only. Keep all subsequent compile, test, security and quality gates mandatory. Regression evidence: surgicalFix and productHardeningGuardrails tests.

## Build monitoring request budget

Live updates use authenticated SSE. Poll project status every 15 seconds only while active; stop polling paused, terminal or failed-access builds. Do not retry authentication, ownership or rate-limit rejections. Convert plain middleware HTTP 429 responses into a clear client error instead of a tRPC decoding failure. Preserve every server-side limiter and its existing limits. Regression evidence: `src/lib/__tests__/buildPolling.test.ts`.

## Fly fleet verification recovery — 2026-10-09

Production deployment and scheduled capacity verification share a non-cancelling concurrency group. Neither capacity verifier scales the entire fleet or starts historical stopped machines: those operations revived an old release during a failed blue/green retirement and later raced a deleted-machine lease. Poll for exactly two started app machines with passing health checks and matching image commit labels. The deployment verifier additionally requires the approved release SHA. Missing capacity fails visibly and requires a release recovery; this guard does not claim automatic remediation. Do not use the previous guard to recover a mixed fleet. Retain public readiness, anonymous-access, exact-commit and browser checks after fleet verification. Regression evidence: scripts/verify-fly-capacity.test.mjs (seven adverse/healthy cases).

## Free AI quota recovery — 2026-10-09

Do not retry permanent provider failures, exhausted daily quotas or unavailable quota limits. Respect Retry-After and Gemini RetryInfo delays; a cooldown beyond the bounded inline wait must return the original failure for failover/pause rather than retry early. Gemini quota rejection may select gemini-3.1-flash-lite and gemini-3.5-flash-lite once each using the same configured account key when no explicit model was requested or the internal pipeline allows fallback. No new credentials, paid billing, quality-gate bypass or synthetic generation is introduced. Google rate limits are project/model scoped; confirm active quotas and run a real generated-product journey before paid approval. Regression evidence: llmRetryPolicy.test.ts and llm.test.ts.

### Live browser verifier recovery — 9 October 2026

Production release verification requires the installed stable Chrome supplied by GitHub's Ubuntu runner. The existing mobile shell assertions still run through Playwright's supported Chrome channel; a missing browser or a failed interaction fails the release. This avoids repeating Chromium downloads and system-package installation after a healthy Fly rollout. Other callers of the spec retain the default Chromium selection.

If this gate fails after deployment, distinguish healthy runtime from incomplete release evidence. Preserve the healthy fleet while repairing verifier provisioning or the failing customer interaction, then rerun the exact release checks. Never mark a release verified from an installed-browser version check alone, and do not rerun historical-machine scaling as a browser recovery action.

## Free model availability recovery — 9 October 2026

The existing Gemini key may select each configured free fallback model once after exhausted quota, request timeout or provider 5xx unavailability. Bounded backoff still respects Retry-After; explicit caller model binding remains authoritative unless the internal pipeline opts into fallback. Exhausting every available model pauses the build and preserves its plan. No paid subscription, new account or relaxed validation is a recovery substitute. Regression evidence: llm.test.ts covers successful transient failover, bound callers and all-model exhaustion.

Build workspace recovery must also recognize persisted generated files after refresh. Access to code, preview and terminal must not depend only on an in-memory streaming notification; protected server ownership and artifact integrity checks remain authoritative.

## Production image builder recovery — 9 October 2026

Production deployment builds the same reviewed Dockerfile on the existing GitHub runner using Fly's local Docker builder. Require an available Docker daemon and a bounded twenty-minute deploy step; do not silently fall back to an unavailable remote builder. The Fly registry, existing protected deploy credential, blue/green strategy, exact release SHA and all post-deploy runtime, fleet and browser gates remain mandatory.

This removes the additional Depot builder dependency observed stalled while copying production dependencies. A failed build must leave the previous healthy release serving; it is not evidence that the new revision was deployed. Rerun a trusted exact-SHA release after correcting builder availability, then require matching healthy machine image labels and successful public checks before certification. No new provider account or subscription is required by this change.

### Artifact verification order recovery

Artifact creation and verification use the same locale-independent path ordering. Existing saved hashes and per-file versions are preserved; no artifact is resealed to bypass verification. Mixed-case names such as README.md and lowercase requirement files must verify together after recovery. Working and final artifact regression cases must still reject changed contents, foreign project/version bindings and invalid paths. The live saved-workspace error identified this ordering mismatch; successful source access and the full product journey remain separate release evidence.

### Editor check and validation availability recovery — 10 October 2026

Editor file checks are bounded static parsing only: they do not write temporary customer files, spawn host tools, install packages, execute source, or certify the full product. The existing locked TypeScript parser is a production dependency so syntax checks work in the final image without downloading a tool. Unsupported file types require full isolated validation; no check claims it saved an edit.

When full validation reports missing isolation infrastructure, preserve the current working artifact and pause with `validation_unavailable` before another surgical repair or redesign. Resume remains explicit and requires the original plan, monetization, and integration approvals. Restore the existing isolated runner and rerun full validation before deploying customer products; do not substitute host execution or claim runtime success from static editor feedback.

### Build retry artifact and container ownership — 11 October 2026

Validation retries preserve non-empty sibling test artifacts instead of regenerating and overwriting saved assertions. Missing tests are generated beside their source, and model Markdown/filename wrappers are normalized before persistence. Failed behavioral assertions remain blocking and require explicit repair.

Every host validation workspace and Docker validation container has a unique UUID identity. On timeout, terminate the Docker client and forcibly remove only that invocation's named container, with a bounded cleanup wait. Cleanup failure is reported with the validation failure; never remove containers or workspaces belonging to other customer builds.

Docker Node validation requires test/build/start-or-preview scripts, runs tests once with CI mode (without Vitest-specific flags that break Node's built-in runner), and checks a real successful HTTP startup in a separate offline container. The controller disables signal-triggered debugging. Python compilation and Flutter analysis are partial evidence and must pause with isolation unavailable, never certify a complete product.

The existing Product Factory Validation CI job now runs reviewed, dependency-free fixtures through real Docker install/audit/test/build/runtime validation. It requires successful HTTP startup and rejects failed assertions or a command that exits without serving a product. A synthetic sentinel proves host environment variables are not inherited; the offline test verifies external connections are rejected. Public CI never receives customer source or credentials. This check proves the adapter, not a production runner connection or the complete customer journey.

The real Docker fixture exposed artifact ownership failures with dropped capabilities on non-root hosts. Node containers now match the host artifact UID/GID and use a disposable npm cache under /tmp, preserving capability restrictions and offline test/build/runtime phases.

The Supabase GitHub integration reported migration-history drift because applied migration 20261001213735 was absent from the repository. Its exact recorded SQL is restored under supabase/migrations for reproducible schema recovery. No production database reset, history mutation, or migration replay was performed; Supabase and the main Fly/Drizzle database remain separate.

Provider-neutral build/preview/agent/health settings use ISOLATED_* configuration. Partial settings must never fall back to a paid provider. Production explicitly sets SPRITES_DISABLED=true under the owner's cost constraint. Build proof, artifact binding, preview host restrictions, and missing-runner pauses remain required. Preview cache identities include provider and endpoint so retired provider URLs are not reused. See docs/ISOLATED_RUNTIME.md. Existing-machine qualification uses the existing deployment credential; no new token, machine, plan, or Sprites invocation is authorized.

### Runtime preflight and reservation recovery — 11 October 2026

Production creation and approval-resume requests now check that an allowed HTTPS isolated build endpoint or a working Docker daemon exists before enrichment, credit reservations, project creation or queue writes. This is configuration/availability preflight, not complete product certification. Invalid or forbidden generic configuration fails closed. Recheck dequeued jobs before changing their status or invoking agents; if execution disappeared, refund the attempt using its existing idempotent reservation key, emit validation_unavailable and preserve the recoverable paused project. The original plan/integration/monetization approvals and artifact boundaries still apply to subsequent retries. A failed refund is logged for recovery and is never represented as verified repayment. Owner retry entitlement is evaluated from server-authoritative identity independently of stored unlimited flags. Restore runtime configuration and retry through the approved queue path; never resume by executing generated code on the host or enabling a metered provider. Existing-host qualification now runs its bounded, dependency-free fixture under the non-root app user and verifies cleanup; this still does not establish a deployed customer build runner.

### Existing-host build isolation qualification

The experimental `scripts/runtime/existing-host-controller.mjs` is not integrated into the production web server or enabled for customer builds. It is qualified only with reviewed public fixtures by the protected `Qualify Existing Build Host` workflow, using the existing Fly deployment credential and production deployment concurrency. The workflow expects two existing machines and creates temporary bounded cgroups and a 64MB workspace on one; it does not provision or resize resources, create credentials, or publish customer files. No Sprites calls are used.

Controller qualification requires real public npm installation, audit, offline lifecycle setup, tests, compilation, actual HTTP runtime response and cleanup. A deliberately failing test must block compilation/runtime and leave the controller ready after cleanup. Registry access is restricted to the public npm host with public IPv4 pinning; it is revoked before lifecycle scripts and execution. Host application files, credentials, network and privileged kernel operations are unavailable inside the non-root workload. CPU, memory, process count, disk workspace, output and execution time have bounded allowances. Resource exhaustion is an isolation failure rather than fabricated build success.

Recovery procedure: keep production builds closed unless a complete qualified runner and preview/deployment route exist. Leave `EXISTING_HOST_SANDBOX_ENABLED` unset; the production image does not invoke the prototype bootstrap. A failed qualification must not trigger customer retries or AI repair calls. Inspect its cleanup result and restore the existing two-machine healthy baseline before further qualification. Stale qualification cgroups are removable only when empty; only a run's own fixed fixture processes may be killed. Production deployments and qualifications use the same concurrency group. Saved project artifacts remain the source of recovery; fixture success does not certify their editing/saving/deploy/product-use journey.

### Generated authorization identity header boundary

Generated source security scanning rejects user, tenant, organization and workspace identities assigned directly from unverified request headers, including standard Request headers and Express identity-header accessors. This extends the existing body/query/parameter prohibition. Request-controlled identity cannot establish authentication or tenant ownership. Verified session/principal identity remains supported. The gate runs before generated source execution and again before production deployment; no migration or customer retry is needed. Existing saved artifacts remain intact and must pass fresh security and behavioral checks before release.

### Mixed frontend/backend JavaScript import preservation

The generated-project reliability pass preserves explicit relative `.js` imports, including Node backend imports in React + Node artifacts. Removing these extensions breaks native Node ESM resolution even when the target file exists. TypeScript/JSX frontend import cleanup remains supported. A reviewed fixture runs the hardened backend with the real Node executable and also verifies the frontend normalization. No artifact snapshot, selected stack, dependencies or product requirements are substituted. Existing saved working sources require fresh full validation; this correction does not certify or deploy them or trigger AI retries.

## Existing-host build runtime startup integration — 11 October 2026

The production image now carries the reviewed namespace controller and startup preparation. Startup drops to UID 1001 before launching the web server. Build execution remains disabled unless EXISTING_HOST_SANDBOX_ENABLED is explicitly true and tmpfs, delegated aggregate resource limits, seccomp and Bubblewrap qualify. Preparation failure preserves the web service and refuses builds. Roll back to main release 76ef53c2299c9b397526a0da6bbd960afbae946c or disable the flag to restore the prior build pause. No new Fly machines, tokens, external runtimes or paid services are required by the integration. Customer preview and deployment remain separate qualification requirements.

### Serving-process readiness probe correction — 11 October 2026

The production readiness probe now identifies the Node executable and exact relative/absolute server entrypoint, excluding the dumb-init supervisor that retains the same server argument. The prepared public isolation flags and compiled UID-1001 adapter check remain mandatory. The existing-fleet qualification workflow runs this corrected read-only check against both serving machines before this correction is merged. It never provisions resources, changes runtime credentials or forwards the host environment.

## Offline localhost resolution — 12 October 2026

Generated Vitest execution exposed EAI_AGAIN for localhost in the isolated runtime. The controller now mounts its own static loopback hosts file and files-only name-service configuration read-only. Host resolver files, credentials and network access remain excluded. The reviewed runtime fixture requires real IPv4 localhost resolution inside isolation. Rollback removes these two mounts and their fixture check; validation must continue to fail honestly when execution fails.

## Customer destination choice — 12 October 2026

Build completion preserves the immutable validated artifact and its recovery checkpoint, then returns control to the owner without provider deployment or hosting-token requirements. Customer hosting must use the customer’s own provider account. Legacy provider dispatch is blocked centrally even if platform tokens exist, and shared-token destinations are unavailable in the selector. ZIP and authenticated per-user GitHub export remain available; provider account integrations must be implemented separately before enabling customer hosting. A validated artifact does not claim production certification or a verified live URL. Reverting this repair would restore automatic Fly deployment and must not be used without explicit customer consent. Existing source, integrity, identity, approval and manual deployment verification gates remain enforced.

Build completion also no longer exports customer product contracts to the operator’s Vanta workspace. No build-worker deployment retry helper or provider provisioning implementation remains; customer hosting cannot inherit platform secrets. Platform repair deployments and platform health monitoring are separate operations. Generation still uses its existing approved model/research providers; no new providers are enabled by this repair.

## Existing browser workspace continuity — 12 October 2026

The workspace retains its existing WebContainer terminal across Code/Preview/Terminal tabs, passes the real server-ready URL to the preview, and returns control while dev/start/preview scripts remain active. Saved file updates synchronize into the same runtime. Project exit still disposes its browser runtime; disposable server validation still enforces cleanup and bounded isolation. The terminal does not silently attempt server execution or ensure a server session on mount. No runtime vendor, permissions, credentials or hosting resources are added. Commercial WebContainer licensing remains an external readiness requirement and is not assumed or purchased by this repair. Rollback of workspace changes restores the prior browser terminal behavior; it must not re-enable shared-credential customer hosting.

## Customer GitHub export choices and history — 12 October 2026

The existing per-user encrypted GitHub connection and current validated artifact remain the source of export authorization and files. Users now select repository name and private/public visibility before export; private is the default. Existing repository visibility must match the choice and is never changed automatically. New repositories initialize their default branch. Empty repositories are initialized with an exported source file before Git-tree operations. Repeat exports use the default branch’s current commit as parent and current tree as base, preserving unrelated files and history. A concurrent branch update or provider failure rejects the export without force pushing or reporting success. No platform hosting token, new OAuth scope or automatic customer export is added. Rollback must preserve privacy selection and non-force updates; the former force-replace implementation is not a safe recovery path.

## Flutter + Node release-package qualification recovery invariant — 16 October 2026

Recovery invariant:

- Trusted Flutter + Node qualification now records hashes for the compiled backend package, Android release AAB, and unsigned iOS release application in addition to the existing runtime interaction evidence.
- These artifacts are evidence that a trusted fixture can be compiled and packaged reproducibly; they do not replace production signing identities, provisioning profiles, Play Console/App Store access, provider credentials, or store certification.
- If a release-package qualification change breaks a trusted platform lane, recovery is to revert to the last known-good qualification workflow SHA, preserve the failed evidence artifact/logs, correct the workflow or generated fixture in source, and rerun the complete qualification. Never bypass a failed package/hash step to certify a release.
- iOS recovery remains explicitly unsigned until legitimate Apple signing/provisioning credentials and agreements are supplied. Android release evidence remains compilation/package evidence until legitimate production signing and store submission are separately proven.

Verification target:

- Require non-empty backend release archive, Android release AAB, and unsigned iOS release archive plus SHA-256 evidence from the trusted fixture.
- Require the existing Ubuntu/Android and macOS/iOS runtime interaction gates to remain green in the same qualification run.
- Confirm release-scope evidence continues to state that store signing/submission and arbitrary generated-product production certification are not implied.

### Account lifecycle and production-operations migrations (2026-10-16)

- `drizzle/0007_account_lifecycle.sql` and immutable migration `20261016_008 account_lifecycle` create the account lifecycle preference/deletion state and PII-minimized lifecycle event records.
- `drizzle/0008_production_operations.sql` adds change-contract/version, support-case, credit-settlement, and incident records used by the production-completeness programme.
- Recovery requirement: restore the database using the existing verified production recovery process, verify lifecycle rows remain linked to retained user IDs, opaque lifecycle audit subjects contain no direct PII, and production-operation records retain their project/user references where those subjects still exist.
- Account deletion anonymizes the retained user row instead of cascade-deleting financial/audit records; customer projects and provider connections are removed separately.
- These migrations are additive. Once lifecycle or operations records are in use, recover forward or restore from a verified backup rather than dropping the tables.

### Production operations migration (2026-10-16)

- `20261016_009 production_operations` persists ChangeContracts, product-version records, support cases, credit settlements, and incidents.
- Change/version records tied only to a deleted customer project are removed with that project. Support, credit-settlement and incident records retain minimized operational history with user/project references set null where applicable.
- Recovery verification must preserve settlement idempotency keys, incident/support references, ChangeContract ownership and product-version uniqueness.
- Do not claim rollback if customer data evolution makes the previous data shape unsafe; restore a verified checkpoint or recover forward from the recorded version evidence.

### PR #194 qualification runner disk review

At head `348dc0d`, the API 35 emulator still required 7,372.80 MB of userdata
capacity with only 3,140.54 MB available. A 2 GiB AVD config did not reduce that
minimum and is no longer treated as a solution. Linux qualification now removes
unused preinstalled Haskell and CodeQL toolchains alongside the prior cleanup,
and fails closed unless 10 GiB is actually available immediately before boot.
The effective AVD configuration and disk availability remain evidence artifacts.
These directories belong to the disposable GitHub runner; no production data,
backup, credential, isolation limit or restore procedure changes.
Android boot/backend-interaction still needs a passing run on the new head.

The subsequent `3b06add` Linux run measured 8,640,110,592 bytes free and correctly
stopped at the 10 GiB preflight. The cleanup now also removes unused Linux Swift,
Miniconda, Azure CLI and PowerShell installations; Android/NDK/Java/Node/Flutter
remain intact for the integration build. The 10 GiB guard is retained.

### Manager infrastructure observation (27 October 2026)

`manager-infrastructure.yml` is a manual, read-only check in the existing production environment. It lists Fly application identities and checks database schema presence and the verified owner count. It never prints credentials, exports secret values, provisions infrastructure, changes database rows, or deploys AppForge. Its actions are pinned to immutable revisions. The first attempt could not start because GitHub Actions reports an exhausted Actions budget; no infrastructure verification or deployment is claimed from that run. Existing production build, security, backup and release gates remain required.

The same repair updates body-parser 1.20.8 → 1.20.9, DOMPurify 3.4.16 → 3.4.17 and undici 7.30.0 → 7.30.1. These patch updates preserve the deployment and recovery model and remove the production dependency audit findings observed on 27 October. Product source and billing data are unchanged.

The AppForge Manager integration uses a dedicated scoped bearer credential, a configured company-owner database identity, a rolling daily command limit and the existing protected project procedures. Browser CSRF and administrator MFA boundaries are unchanged. The append-only `20261027_010` migration creates `appforge_manager_commands` and `appforge_manager_repair_queue`, with RLS and no public grants; earlier migration checksums remain unchanged. Include both tables in normal application backups. Pending/uncertain commands must be reconciled against actual projects or deployment evidence before any repeat execution. No delete, account, secret-management, shell or billing-policy APIs are exposed to the service token.

CI adds an explicitly disposable local PostgreSQL service for command concurrency/RLS and emitted-product billing tests. Its fixture credentials are not production credentials. Generated billing defaults now require server-verified authentication, use correct Express module paths, respect expired billing periods and enable RLS on their billing tables. These template changes affect newly emitted defaults; they do not silently rewrite previously deployed customer products or their authentication implementations. Existing custom authentication files remain preserved and still require product-specific verification.

Senior Dev start/resume execution now uses a shared service for browser streams and Manager jobs. A transport disconnect does not cancel provider work. The Manager repair worker claims durable queue rows with expiring leases; task heartbeats prevent duplicate execution. Interrupted stale tasks fail closed and settle their credit reservations before an explicit new repair. Failed refund settlement retries settlement only, never provider work. Restore command, repair queue, task and credit transaction records together; inspect stale or uncertain results before retrying. Repair approval remains a separate command and resume never charges a second reservation.

### Authentication email configuration inspection

`Authentication Email Configuration Readiness` is a read-only operator workflow.
It checks existing Fly secret names for Twilio Email/SMS and the signed Supabase
email hook, prints presence only, and sends no messages. Sender verification,
hook activation and actual customer delivery require separate provider evidence.
Cloudflare support-address forwarding is independent and remains unchanged.

## Pricing integrity and Stripe checkout recovery review (2026-11-06)

- Checkout now retrieves each configured Stripe Price before creating a paid session. Production fails closed unless the Price is active, USD, exactly matches the published cents and monthly billing interval for a subscription, and is a live-mode Price. For credit packs it must be a one-time payment with the correct amount. An upstream Stripe outage or a malformed/mismatched Price will temporarily prevent new checkout rather than risk misleading billing.
- **Recovery:** Check Stripe API availability, the Stripe secret key environment (test/live), the relevant AppForge Price ID and the owner's approved public catalogue. Correct the Stripe configuration or the reviewed catalogue through an ordinary change; never bypass price validation or substitute another product's Stripe Price ID. Retry checkout only after a customer confirms the displayed amount.
- New lifetime/unlimited redemption issuance is disabled for customers. Previously redeemed lifetime records remain unchanged for contractual review; do not silently revoke historical rights or grant new owner-equivalent access. Owner auth is independent.
- No secret values, payment methods or customer details are in this document. Do not release until runtime checks, rollback plan, webhook ledger and financial margin audit pass.

## Provider-credit and source-export recovery review (2026-11-07)

- Recover `provider_credit_accounts`, `provider_credit_periods`, `provider_credit_events`, `provider_credit_topups`, `provider_spend_reservations`, subscriptions, Stripe webhook events and project snapshots from the same consistent database backup. Preserve migration history, invoice and payment-intent identities, balances, outstanding reservations and period boundaries; do not reconstruct balances from a partial restore or grant credits again based solely on a webhook replay.
- Reconcile pending Stripe sessions and uncertain provider charges against their authoritative records before any manual recovery. A reserved top-up continues to count against its period cap until verified expiration; an ambiguous session-creation failure requires investigation, not an automatic release. Top-up refund and chargeback reconciliation and complete provider-cost enforcement remain unfinished, so keep commercial checkout and customer compute closed.
- A ZIP download or deploy uses a validated snapshot and must reject incomplete artifacts, unsafe archive paths and saved working source that differs from that snapshot. After restore, verify project ownership and integrity, compare working and validated files, and rerun full validation before serving changed source; do not silently export an older snapshot as the latest work.
- The merged offline-test change runs deterministic tests without live research requests and retains explicit live-research CI coverage. Preserve exact-SHA security, build and test evidence. The automatic production-deployment workflow is paused operationally; restore or deploy only with separate owner approval and verified release and rollback evidence.

## Read-only full-source inventory CI recovery impact (2026-11-08)

- The new `AppForge Full Source Launch Inventory` GitHub Actions workflow checks out the exact PR or main SHA, performs a read-only static scan, writes `audit-results/launch-inventory.json` and `SUMMARY.md`, and uploads only these derived inventory outputs as a short-lived GitHub Actions artifact. It does not access runtime secrets, customer databases, provider tokens, production deployment, Stripe or backups.
- Loss of the workflow, action artifact, or its retention window does not change application state or backups. Rerun the scan from the same trusted source SHA to reconstruct its findings; compare artifact SHA and source revision to avoid confusing different candidates. Treat scans as diagnostic evidence, not as backup/restore artifacts or authorization to lift production financial gates.
- For recovery or rollback, continue using the existing immutable source, database backups, versioned artifact integrity, and exact-SHA release evidence. This workflow must not be included in production runtime or allowed to mutate release state.

## Tracked source review artifact recovery impact (2026-11-08)

- The read-only source audit additionally packages `git archive HEAD` for tracked source/configuration paths (src, api, scripts, .github) into a short-lived GitHub Actions audit artifact. It is derived from already versioned repository content, contains no runner environment variables or untracked secrets, and runs without production credentials or outbound service calls.
- The artifact can be regenerated from the identical source revision after expiry. It is **not** an application backup, deployment package, database export or permission to publish secrets. If the source is sensitive, repository access and artifact permissions must reflect that classification.
- Production build, data restoration, migrations and rollback are unaffected. Continue requiring exact-SHA release evidence and ordinary recovery procedures.

## Existing Stripe subscription Price auto-resolution recovery review (2026-11-08)

- If a configured Stripe plan Price ID exists, use and validate that exact ID. Otherwise query the existing Stripe catalogue read-only; only an active USD monthly Price on an active product with metadata `product_line=appforge` and exact `plan` matching the selected tier and approved amount may be selected. Ambiguous or missing matches reject checkout without creating charges or subscriptions.
- No Stripe product, Price, customer record or subscription is mutated by price resolution. Customer billing and webhook recovery procedures are unchanged. After recovery, reconcile the configured Price ID or exact product metadata before re-enabling any checkout path.
- Roll back by restoring the previous source SHA and configuring explicit Price IDs. This change does not override production checkout certification or provider spend enforcement.

## Provider operation helper gate recovery review (2026-11-08)

- `runReservedProviderOperation` now relies on concrete ledger and provider quote checks instead of a redundant environment-only stop. It does not authorize anonymous calls: require the authenticated execution lease, immutable source-of-truth rate catalogue, atomic reservation and idempotent settlement.
- On crash, timeout or uncertain provider charge, retain the reservation until verified reconciliation. Never auto-release after possible dispatch. Retain operation id, user, project, execution, maximum quote, provider usage and proof of settlement in audit records.
- If the operator needs to roll back, restore the previous source SHA. Any outstanding reservations remain database liabilities requiring normal reconciliation; a code rollback cannot erase them.
- The customer-build admission gate and direct AI transport are not lifted by this helper change and continue to require full end-to-end monetary enforcement before live customer generation.

## Legacy project-file editing endpoint: revision integrity and recovery (2026-11-08)

- The legacy `projects.updateFile` route now uses the same transactional, ownership-checked, path-validated working-snapshot writer as the supported code editor. Existing validated serving artifacts are **not** rewritten by a single-file edit.
- Concurrent changes are rejected instead of silently overwriting a newer saved revision. The client must reload the current working files before retrying an edit. The new working snapshot and integrity chain provide evidence to inspect and recover prior versions.
- Recovery procedure: inspect the project's latest working revision and immutable build snapshots before resuming editing; do not substitute an older validated serving snapshot for saved working source. If rollback is necessary, use the versioned snapshot recovery path and verify ownership/integrity.
- Rollback of this code change would reintroduce a destructive unversioned write path. It does not alter database schema, stored snapshots, production deployment, paid provider operations or checkout.


## Production customer admissions: scoped readiness and recovery (2026-11-09)

The previous unconditional production-only build and checkout rejection has been replaced by **current, measurable readiness at the operation**. These rules are recoverable operational checks, not a deployment or development freeze:

- Customer build admission verifies a configured AI provider/model with a valid independent price review and a positive per-call cost ceiling. The existing authenticated build request, paid credits, safe execution runtime, live execution lease and atomic provider-spend reservations remain independent requirements. Price catalogue entries expire and must be refreshed from legitimate published provider terms, never guessed.
- Paid checkout now verifies build availability and price-reviewed provider readiness before opening a payment session. Stripe's exact, owner-approved price validation, tax display, authentication, subscription identity and aftercare opt-in remain mandatory. The front-end no longer disables all plan purchase buttons through proposal mode.
- **No unreserved model dispatch:** optional product-intake enrichment uses the deterministic working contract until a project-scoped spending lease exists. All production model calls must be costed at their billable transport boundary; selection excludes unreviewed models and prevents silently falling back to an unpriced provider.
- If the real runtime or required provider configuration becomes unavailable, only the **affected attempt** must report the concrete missing prerequisite. Do not conceal errors, fake build/deploy success, issue a customer invoice for an undeliverable product, or turn a failure into a global instruction to stop engineering.
- On provider rate expiry, fix the reviewed pricing catalogue and re-run provider/attempt cost tests before returning paid attempts to normal. Do not substitute $0 for an unknown charge. On an unconfirmed transport result, retain the reservation for reconciliation; do not auto-release or duplicate the same operation ID.
- On payment/fulfilment mismatch, compare immutable Stripe session/invoice/subscription IDs and actual settled line items against the local subscription entitlements and outstanding build credit reservations. Correct through idempotent reconciliation; do not create another charge or silently migrate a legacy subscription.
- On rollback, identify the previous passing main SHA and preserve database schema, existing entitlements, paid subscriptions, customer project source, build-event claims, provider cost reservations and immutable deployment artifacts. Rollback is not permission to restore a blanket stop-work instruction, weaken authentication/cost accounting, or erase unresolved customer purchases.
- Recovery verification requires live provider readiness, a genuine account-scoped build and export, payment fulfilment reconciliation, and actual deployment evidence before claiming the complete commercial journey works. Passing source CI alone is insufficient proof of live provider settings.

## Android Flutter/Node emulator qualification runner recovery (2026-11-09)

- The real Android API 35 emulator, installed APK, integration_test assertions against the Node backend, screenshot and health evidence remain mandatory.
- The Android runner now uses Flutter's supported `flutter drive --driver=test_driver/integration_test.dart --target=integration_test/qualification_test.dart --no-dds` to avoid an unrelated optional Dart Development Service boot failure after APK installation.
- The scaffold fixture materializer writes a valid Dart integration test driver with actual newline characters. No application feature, customer project, signing key, deployment credential or production payment is changed.
- If qualification fails, inspect the interaction log for actual app, backend or emulator errors. Do not mistake the synthetic scaffold qualification for a certified customer-built product or deployed store release.
- Rollback consists of reverting the runner and fixture writer together, retaining test artifacts. Never skip assertions or fake emulator success.


## Saved working source ZIP download recovery — 2026-11-09

- The protected `projects.download` endpoint now backs up the owner's latest saved editable source, including edits newer than the immutable validated artifact. This is an export/backup only; it never certifies the source as production-ready or invokes deployment.
- Ownership verification remains mandatory before accessing the project files. The exported source is rejected if any path or file content trips the existing template credential/secret checks; ZIP path traversal protection also remains mandatory.
- Existing immutable build artifacts, snapshots, subscriptions, credentials, customer project edits, deployments and other tenants' files are not mutated.
- Recovery test: create a project with a validated baseline, save a newer editable revision, download ZIP as owner and inspect that it contains the new revision. Confirm another tenant is refused and credential-bearing paths/content are rejected without releasing an archive. Deployment must still use the validated artifact gate.
- Rollback: revert the download selection change in `src/routers/projects.ts` and its regression test. This restores the prior validated-only ZIP download, but does not discard customer edits or change previously validated artifact history; existing exported ZIP files remain customer-owned.


## Deploy-route ZIP backup recovery — 2026-11-09

- The protected `projects.deploy(destination: "zip")` action is a source-backup operation, not an application deployment. It returns the customer's latest saved working revision even when a validated artifact does not yet exist, while continuing to require authenticated project ownership.
- The ZIP path rejects empty projects, unsafe filenames and credential-bearing file content using the same sensitive-source checks as the separate `projects.download` and customer GitHub export paths. Archive path validation remains enabled.
- The ZIP result explicitly identifies `latest-saved-working-source` and `productionCertified: false`. It does not write deployment events, alter project readiness, spend credits or call provider hosting APIs.
- Actual preview/host deployment paths retain the existing status, immutable validated artifact, working-versus-artifact equality, stack compatibility and production completeness requirements. Source backup is not a release certificate.
- Recovery verification: save an edit after last validated snapshot, request a ZIP through `projects.deploy` and inspect its saved content; check empty/credential-bearing cases and foreign-owner denial. Verify a real deployment still refuses unvalidated changes.
- Rollback: revert the deploy ZIP early-return and its tests. This restores the previous validated-only export contract without touching customer saved files, validated snapshots, billing or deployment history.


## Customer-owned Vercel deployment recovery — 2026-11-09

- The `projects.deploy` Vercel branch accepts an explicitly supplied customer Vercel access token (and optional customer team ID) for that single request. AppForge platform credentials are not a fallback. This feature does not create or store a provider token, save a customer credential to project data, or use customer source to deploy to an AppForge-owned account.
- Deployments require the existing validated artifact, matching saved working files, canonical technology-stack support, product completeness and must-have requirement checks. The Vercel REST file-upload and deployment API is used for the customer's project; provider acceptance alone is not success: the deployment must reach READY and pass the existing live smoke verification before project evidence can report a completed deployment.
- A failed upload, provider build error, timeout or failed smoke test records failure evidence and does not mark production deployment successful. Provider error bodies and authorization headers are never included in thrown errors or evidence. The customer must handle their own Vercel team quota/usage charges.
- Recovery verification without provider charges: use mocked Vercel API responses to assert authenticated token use, per-file hashes, exact target, required READY status, failure handling and omission of customer credentials from request bodies. Separately verify router tenant ownership and validated-artifact gates.
- Rollback: revert the customer Vercel adapter, the optional Vercel authorization input and its tests. Other export, preview and deployment providers are unchanged. Existing Vercel deployments remain owned and managed in the customer's account.


## Preview/deployment evidence separation — 2026-11-09

- Calling `projects.deploy` with destination `preview` opens an isolated product preview, **not a customer-hosted production deployment**. Preview actions must never increment the hosted deployment counter or write `kind: deployment` evidence with a supposedly live production URL.
- Preview evidence is stored as `kind: validation` with `previewOnly: true`, its URL under `previewUrl`, and `productionVerified: false`. Customer-hosted deployment evidence remains `kind: deployment`, with real `liveUrl` and verified provider/HTTP results.
- The build UI distinguishes `Open Preview` from `View Live App` using the destination that actually returned the current URL, not the current selection in the destination dropdown.
- Verification: invoke preview and verify no `recordDeploy` call, no live deployment evidence and clear preview labeling; execute a real provider deployment and confirm only successful live smoke checks produce production deployment metrics. Existing source, billing, provider authorization, rollback and artifact gates remain unchanged.
- Rollback: revert the preview evidence classification, metrics conditional and UI label. The correction is metadata/metrics only and does not migrate or mutate customer source, subscriptions or hosted deployments.

- A preview URL is never evidence that a customer-owned host is provisioned, billed, healthy, or production-certified; only verified hosted deployment evidence can make those claims.

- Keep release audit tests aligned with the classification rule: production events are deployments, while preview events are validation and may never increment hosting totals.


## Billing route verification truthfulness — 2026-11-09

- Production deployment smoke checks must not report checkout, webhook or account billing APIs as present just because the hosting provider serves its SPA index HTML at those paths. The non-mutating probes reject HTML fallbacks, redirects, 404, 502 and 503. Real handlers can demonstrate their presence by rejecting unsigned/unauthorized requests (400/401/403/422) or returning a 2xx JSON API response.
- This is route-existence verification, **not** proof of a completed checkout, valid Stripe webhook signing, subscription entitlement or a live paid transaction. Separate live billing verification and purchase-path evidence remain necessary.
- The probes never include a real payment token, card number, API key or valid Stripe webhook signature, and do not create a paid transaction.
- Recovery qualification: run the route tests for SPA 200 HTML fallbacks, redirect-to-login, absent routes, real signature-rejection handlers and generic provider error responses. Inspect actual deployment evidence for `billingSmokeTest.ok` and do not infer billing success from an unrelated root-page health check.
- Rollback: restore the previous `runBillingRouteSmokeTest` only if required for an emergency, recognizing that it falsely accepted HTML fallbacks as working billing APIs. Neither customer data nor payment-provider state is changed by this repair.


## Live deployment redirect truthfulness — 2026-11-09

- A production app root, JavaScript asset, stylesheet or health endpoint returning HTTP 3xx no longer counts as a successful live product response. Provider-protection, SSO/login and wrong-host redirects are not evidence that the generated application is running.
- Deployment health GET requests use `redirect: "manual"` to prevent an automatic follow to unrelated login or error pages. Only HTTP 2xx qualifies as a successful runtime/asset response, and the existing non-empty root and referenced-asset checks still apply.
- Actual Vercel deployment calls, build steps, customer source, payment state and project ownership checks are unchanged. A valid Vercel provider READY state remains insufficient without a live response.
- Recovery verification: run production root tests for 200/204 success, 302 redirect rejection, missing JS/CSS, 401/403/404 and 503 rejection. A protected or redirected application must report failed live verification, not deployment success.
- Rollback: revert the status predicate, explicit redirect mode and associated tests; this restores earlier redirect acceptance, which was susceptible to false positives. No schema or customer-data migration is needed.


## Hosting versus real Stripe billing verification — 2026-11-09

- Production-hosted customer source may respond successfully before required Stripe credentials, live webhook signature verification or entitlement APIs work. A successful root-page smoke test alone is never evidence that a paid product is ready to sell.
- A Stripe-bearing deployment now independently records hosting verification, billing-route verification and `/api/billing/health` provider connection verification. A production verification flag requires all applicable checks to pass. The customer's own deployment is not undone or held when billing configuration is incomplete; it remains an accessible hosted candidate, with explicit instructions to configure and verify billing.
- This check does not charge a customer, execute a live payment, simulate a Stripe purchase or claim full end-to-end monetisation certification. Valid production purchases still require a separately authorised live test.
- Recovery: examine deployment evidence `hostingVerified`, `billingVerified`, `billingConnection`, `productionVerified` and the immutable artifact identity; distinguish a reachable website from subscription checkout. Run `productionBillingEvidence.test.ts` for live-host success, absent billing, failed billing routes, unconnected provider, and fully connected scenarios.
- Rollback: revert the verification classification and tests. Customer source, subscriptions, provider deployment identity and previous database rows are unchanged. Never reinterpret older `productionVerified` evidence without checking whether provider connection was independently confirmed.


## Real deployed JavaScript and CSS verification — 2026-11-09

- Production smoke tests verify generated page assets referenced by the deployed HTML are actual JavaScript/CSS, not HTTP-200 HTML SPA fallbacks or empty files. Source ownership, validated artifact identity and customer-selected hosting remain unchanged.
- Same-origin assets must respond directly with 2xx, appropriate JavaScript or CSS content-type and a nonempty stream. The probe reads only the first chunk of the body rather than downloading and storing full customer bundles; redirects are not followed.
- A missing bundle or fallback is recorded as failed live verification. This prevents a host whose root page loads but app scripts/styles are broken from being classified as a working deployed customer application. It does not block development or create fake deployments.
- Recovery verification: use the production health regression tests for valid MIME JS/CSS assets, missing 404 bundles, HTTP-200 HTML fallbacks, redirects and empty 200 CSS responses.
- Rollback: revert the asset-specific MIME/body probe and its tests to restore status-only asset checks. No database, customer source, payment, or hosting-provider changes are involved.


## Offline CI provider isolation and deployment probe recovery — 15 November 2026

Recovery-impact review for PR #403:

- The normal `CI Pipeline` research verification must use fixture/offline tests with `APPFORGE_LIVE_RESEARCH_TESTS=0`. Restoration of a trusted source revision must not require a paid research provider or live API credential just to prove the offline test gate passes.
- Keep live provider qualification as a separately authorized, explicitly recorded test. Never elevate a mocked research response into evidence of live provider correctness.
- A recovered deployment-verification worker must reject credential-bearing live URLs, loopback hosts, internal DNS suffixes, and IP-literal hosts before attempting HTTP identity or health probes. These restrictions apply even when the URL purports to come from the deployment provider.
- Recovery validation must run `src/__tests__/productionAutoDeploy.test.ts` and the offline research fixture tests from a clean trusted SHA before any production host is considered for reactivation.
- No host, paid infrastructure, customer data, credential inventory or backup storage location changes in this repair. Existing independent owner recovery paths are unaffected.

Verification: source and regression tests were committed; full exact-head CI remains mandatory before merge. Production activation and host selection require separate approval.


## Exact-ancestry CI formatting verification — 15 November 2026

- PR lint and formatting must compare the proposed changes against a real Git merge base. A shallow checkout that lacks a common ancestor is an **invalid verification result**, not evidence of no changed files.
- The CI lint checkout uses full fetch history and explicitly validates the base commit and merge ancestry before calculating changed TypeScript/TSX files. The diff command must return an error if Git cannot calculate the comparison.
- Never restore the previous `git diff ... || true` escape, as it falsely converts unavailable ancestry into a passing formatter gate and could admit an unformatted source repair.
- Recovery procedure: on a clean trusted clone, verify `git merge-base BASE HEAD`, list changed source files, and run Prettier check against that exact set. Missing base or failed formatting blocks promotion. This is offline and does not need Fly, live provider keys, or paid cloud infrastructure.


## Owner MFA development fallback hardening — 15 November 2026

- `ADMIN_MFA_TRIAL_FALLBACK` and `ADMIN_MFA_TRIAL_FALLBACK_UNTIL` are deprecated and **must not** enable admin verification-code disclosure in production, even when present in an old restored environment.
- The development-only SMS provider fallback is permitted solely when `ENV.isProduction` is false, for isolated offline test fixtures. It is not an owner recovery mechanism and is never an authorized production break-glass control.
- In production, a failed owner MFA provider request must remain fail-closed. Owner recovery must use the independently provisioned provider/MFA recovery routes listed above; no test code may be issued to the browser.
- Rehearse production fallback denial by setting the deprecated flags in a local test configuration with `ENV.isProduction=true` and asserting `admin.requestMfa` refuses and no admin cookie is granted. Never deploy, send real SMS, or charge a provider during this regression.
- Separate work remains to migrate owner step-up to verified Supabase authenticator TOTP; this hardening does not certify that migration or eliminate the current Twilio service dependency.


## Owner-only Supabase authenticator MFA migration — 15 November 2026

- AppForge's owner dashboard now uses Supabase Auth TOTP enrollment/challenge/verification. Ordinary customer login is unchanged and does not require SMS or an authenticator.
- The second factor belongs to the owner's existing verified Supabase identity. No TOTP seed is persisted by AppForge; enrollment secret/URI is shown solely to that authenticated owner in the setup UI. Do not log the secret, URI, one-time code, returned access token, or refresh token.
- The backend `admin.totpVerify` accepts only an existing owner-associated factor, rejects a second unverified factor when a verified factor exists, verifies the six-digit code with Supabase Auth, checks upgraded token AAL2 and the same Supabase user and session IDs, confirms user identity again with the provider, rotates the primary HttpOnly cookies, and only then signs the short-lived, session-bound owner MFA cookie.
- Recovery from a lost authenticator cannot bypass the owner-only gate. Enroll a second authenticator while the primary factor is accessible. If all factors are lost, use Supabase's authorized account-recovery process; do not enable a production test-code fallback or hard-coded bypass.
- The historical SMS endpoints and old production SMS evidence workflows remain for compatibility and are **not** required for the new authenticator UI. Their replacement and removal from launch gates must be verified before certification; do not represent legacy Twilio evidence as TOTP certification.
- Offline regression: `src/__tests__/ownerTotp.test.ts`, `src/pages/__tests__/Admin.test.tsx` and `src/lib/__tests__/adminMfaSecurityContract.test.ts`. Re-test the actual owner enrollment and sign-in after deployment is explicitly authorized. No live Supabase MFA requests are run by CI.
- No Fly activation, production deployment, new secret, billable provider call, or owner account mutation was performed as part of this source repair.


### Credit-exhaustion predicate regression — 2026-11-15

The customer-credit deduction path in `src/db.ts` retains its user-scoped database transaction/advisory lock, the unlimited/lifetime entitlement branch, and pre-debit insufficient-credit rejection. The new pure `assertSufficientCreditBalance` guard refuses zero balance overdrafts, invalid amounts, and corrupted balance state before updating user credits or recording build usage. No schema changes, pricing changes or external payments were introduced.

**Recovery and rollback:** The original pre-change SQL-based deduction flow remains recoverable by reverting `src/lib/creditDeductionPolicy.ts` and the corresponding import/call in `src/db.ts` together. Confirm a known-good balance and credit transaction ledger on a local database fixture before any rollback requiring balance reconciliation. Do **not** automatically compensate or mint credits during rollback: reconcile the existing credit transaction history by idempotency key, then unblock paused projects only after verified valid funding. Owner-only live repair requires separate authorization; no production/paid service touched.

**Evidence boundary:** Unit tests exercise the pure exhaustion gate. Actual concurrent Drizzle/Postgres transaction safety and persisted credit balances remain unverified in this PR. This is a change to the recovery-sensitive `src/db.ts` path, hence explicit inventory review rather than silently treating the guard as risk-free.


### Bounded generation deadline and uncertain provider usage (2026-11-15)

`src/_core/llm.ts` now combines its existing caller cancellation with `src/lib/llmRequestDeadline.ts` to enforce one server-controlled deadline over retries/failovers. Default is 60 seconds, optional `APPFORGE_LLM_REQUEST_TIMEOUT_MS` range 5000–120000. Secrets remain server runtime environment only, not client bundle or repository. A timeout must be surfaced as a retryable operational failure **without claiming that a dispatched model call was free**: provider spend reservations stay held pending usage reconciliation. Do not automatically refund held provider spend or restart generation with the same paid operation ID. The existing build-attempt credit refund and lease/replay protocols remain authoritative; customer credits are not certified success-only until validated generated artifact acceptance is demonstrated.

Recovery: if a provider deadline produces unexpected retry behavior, revert the `llmDeadlineSignal` import/use in `src/_core/llm.ts` and its helper/test together; do not remove the provider-spend reservation, metering, or retry accounting gates. Inspect project build lease, usage records and reserved provider spend before retry. This is an offline-only source repair, no production release.


## Autonomous self-healing with Fly.io disconnected — 15 November 2026

- The self-healing watcher may read configured Sentry incidents, but cannot start a billable autonomous Senior Dev repair or call historical Fly-specific deployment code unless **all three** conditions are explicitly present: `APPFORGE_FLY_OWNER_RECONNECTED=true`, `APPFORGE_AUTONOMOUS_PRODUCTION_DEPLOY=true`, and a nonempty `FLY_API_TOKEN`.
- Historical Fly API tokens or unrelated monitoring settings are not permission to redeploy. If the owner has disconnected Fly, neither of the two explicit permission variables may be set to `true`.
- Disconnected incidents remain unacknowledged for future retry; no source snapshot is promoted, no deployment/certification claim is emitted and no cost-bearing autonomous fix is dispatched. Normal source-level software engineering, local CI and explicitly approved customer-owned deployment remain unaffected.
- This does not reconnect or activate a Fly account. After all three products are engineered and the owner explicitly approves restoring Fly access, any new operating configuration must be reviewed, tested with safe mocks, and reconciled to the hosting cost authorization before enabling autonomous deployment.
- Regression: `src/__tests__/flyAutonomousRecoveryGate.test.ts` and the disconnected-host case in `src/__tests__/selfHealingContract.test.ts`. No provider call or production deployment is made by these tests.


## TruffleHog security action upgrade — PR #298

Both verified-secret history scanning workflows use immutable TruffleHog 3.99.8 SHA `ea68ca03c865c5f324e86e849ced20ed3cf9dbbb`. All recovery, manually disabled Fly deployment and owner approvals remain in force. No host contact or deployment occurred.


## CodeQL paired security update — PRs #296/#297

CodeQL init and analyze are both pinned to verified v4.39.3 SHA `33d7b85da1a04171e211befe2c739303b9a4c066`. Their analysis scope and recovery invariants remain intact, with the Fly production deployment job and capacity guard still disabled.

## Passwordless email codes — 17 December 2026

- Customer registration and returning sign-in can request a six-digit Supabase email code. Password signup, confirmation links and password recovery remain.
- No new AppForge secret, identity table or OTP store is introduced. Issuance, expiry, replay rejection and session creation stay with Supabase Auth.
- Abuse limiting remains the existing authentication rate limit and CSRF boundary. Owner MFA is unchanged. Client-supplied owner or role fields are rejected.
- Templates live in `docs/engineering/email-templates/`. They are not deployed by this change. SPF, DKIM and DMARC remain operator DNS work and are not recovery evidence until configured on the sending domain.
- Live delivery, latency and large-scale registration are not part of this recovery record.

## Compatible dependency pins — 18 December 2026

Reviewed with the workflow pin change on `engineering/compatible-dependency-pins`. Recovery behavior is unchanged.

- `actions/setup-node` moves from 7.1.0 `949feb2413d6458794dcd2491c4babbbce0c15c1` to 7.2.0 `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`. Workflows still select Node 22 and the existing npm cache. No token fallback was added.
- CodeQL init and analyze move together from 4.39.3 `33d7b85da1a04171e211befe2c739303b9a4c066` to 4.39.5 `915412ff23e8b7659517e607487dbeae018f2934`. Analysis scope, permissions and failure gates stay as they were.
- TruffleHog moves from 3.99.8 `ea68ca03c865c5f324e86e849ced20ed3cf9dbbb` to 3.100.1 `4ef51f69ca6347aaa76a5e64a87eac9c0c909f71`. Both jobs still scan verified secrets only, one on changed history and one on the full history for scheduled or same-SHA pushes.
- The OSV reusable workflow moves from `87a33814e525266e92b7ecaa23a9743ee5a702b8` to release v2.8.0 `a2b667c3c1f146327c5e3ec33cc24173895ae77e`. `scan-args`, `fail-on-vuln` and `upload-sarif` are unchanged. The scan stays read-only.
- npm pins on this change are execa 10.2.1, Vitest and `@vitest/coverage-v8` 5.1.2, and `@types/node` 22.20.8. React 18.3.1, Stripe 14.25.0, Vite 8.3.7 and the semver overrides stay. Node 26 types, React 19 and Stripe 23 were not taken.
- Fly production deployment, the capacity guard, owner MFA, backup workflows and break-glass access were not enabled or altered. No host was contacted and no production deploy was run.


### Ordered provider selection

Restore the API and worker with the same provider settings. When present, APPFORGE_AI_PROVIDERS is an ordered allowlist and takes precedence over APPFORGE_AI_PROVIDER. An explicit empty or wholly unavailable selection disables generation. A named Ollama entry enables the configured Ollama host or the loopback default. Use vendor-specific keys. Never copy a generic secret across vendors. Restore the last reviewed list and matching rate approvals before resuming builds. Removing both selectors restores automatic selection of all configured providers and may expand access. Reconcile outstanding spend reservations before retrying.

### Node 22 Alpine build recovery

The dependency, builder and runtime stages use the official Docker Hub Node 22 Alpine image directly. The public ECR mirror returned HTTP 429 during production image resolution. Restore every stage from the same reviewed source and record its resolved digest with the release evidence. If the image cannot be pulled, keep the release blocked. Re-run the production build, non-root startup check and missing-cgroup isolation check before promoting any restored image. No provider token, hosting permission or deployment setting changes with this registry selection.
