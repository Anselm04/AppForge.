# Phase 2 — Engineering Record (2026-12-30)

Branch: `engineering/phase2-production-repair-20261230`
Base: `main` @ `7782bb7176f192ace6744ad58e905504e34dd97d`
Pull request: #461 (draft)

This record captures what was repaired, what was verified, and what remains
blocked on infrastructure the repository cannot supply itself. It is evidence,
not a claim of production readiness.

---

## 1. Repairs delivered

### 1.1 Mandatory Fly.io destination removed from the generic deploy path

`src/services/productionAutoDeploy.ts` hardcoded `destination: "fly"` and
required a platform `FLY_API_TOKEN`, so every customer production deployment
depended on Fly.io even though `src/services/deployer.ts` already implements
customer-owned Vercel deployment.

- Destination is now resolved from the caller (`opts.destination`, default
  customer-owned `vercel`).
- New `assertCustomerDeployAuthorized()` fails closed with an actionable error
  when the customer has not authorised their own provider, instead of falling
  back to shared platform credentials.
- `destination` and `vercelAuthorization` are passed through to `deployProject`.
- The real destination is recorded in `appforge.production.json`,
  `ProductionCertification.destination` and the deployment audit payload.
- The "Fly production deployment did not return a live URL" error no longer
  names a provider the code does not use.

`src/agents/selfHealing.ts` recorded the literal `"fly"` in requirement
deployment evidence after a successful repair; it now records the destination
the deployment actually certified.

### 1.2 Regression coverage

- New `src/__tests__/productionDeployDestination.test.ts` (4 tests): no
  platform Fly token in the failure path, customer Vercel authorization
  accepted and blank rejected, unknown destinations fail closed, manifest
  records the real destination.
- `section26EvidenceAuditTrail`, `section30FinalProductFactoryFlow` and
  `selfHealingContract` updated where they pinned the old Fly literal or
  omitted the destination the certification now requires.

### 1.3 Verification

- Targeted: `productionDeployDestination`, `section26EvidenceAuditTrail`,
  `section30FinalProductFactoryFlow`, `selfHealingContract` → **29 passed**.
- Full suite: **401 files passed, 2 failed, 2 skipped**. Both failures are
  environmental probes, not source defects:
  - `dockerRuntimeProbe` — no Docker daemon in the runner.
  - `pythonRuntimeProbe` — `python3 -m venv` unavailable (no `ensurepip`).
- Every pushed file was verified byte-identical to the locally tested file by
  blob SHA.

---

## 2. Hosting qualification (Phase B)

### 2.1 What AppForge actually requires

| Capability | Where it is required | Evidence |
| --- | --- | --- |
| Always-on Node.js HTTP server | `express` 4.22 + `@trpc/server` 11, `src/server.ts`, `Dockerfile` | `package.json`, `fly.toml` |
| PostgreSQL over TCP | `pg` 8 + `drizzle-orm` 0.45, 42-table `ensureSchema` chain | `src/db.ts`, `src/db/ensureSchema.ts` |
| Redis + BullMQ workers | `ioredis` 5, `bullmq` 6, `start:build-worker` script | `package.json`, `src/services/build-worker.ts` |
| Docker for isolated build runners | `src/lib/dockerValidator.ts`, `src/lib/dockerRuntimeProbe.ts`, `src/services/projectSandbox.ts` | `child_process` usage |
| Process spawning | `execa` 10, `child_process` in 15+ modules | `rg child_process src` |
| Chromium browser verification | `src/services/browserVerification.ts` | Playwright image in stack adapters |
| Long-running generation jobs | agent pipeline, build queue, leases | `src/agents/.pipeline_parts/*` |
| Sentry Node profiling | `@sentry/profiling-node` | `src/lib/sentry.ts` |
| Inbound webhooks | Stripe, GitHub, Composio | `src/routes/api/*` |

### 2.2 What the native hosting runtime provides

The application runtime for this workspace is a **serverless Worker with
`nodejs_compat`**: no Node host, no Docker, no Redis, no long-running
processes, and no runtime module resolution (all packages must be bundled at
build time). The workspace project itself is a TanStack Start + Vite app.

### 2.3 Verdict

| Capability | Supported | Notes |
| --- | --- | --- |
| React/Vite static client | **Yes** | A Vite SPA build can be served. |
| Node.js + Express server | **No** | No Node host; Worker runtime only. |
| TypeScript + tRPC | **No** | tRPC server needs the Express host. |
| PostgreSQL | **No** | No TCP Postgres client in the Worker runtime. |
| Redis + BullMQ | **No** | No Redis, no background worker process. |
| Docker / isolated build runners | **No** | No Docker daemon. |
| Long-running generation jobs | **No** | Request-scoped execution only. |
| External APIs / webhooks | **Partial** | Fetch works; the handlers that own them do not run. |
| Custom domains | **Yes** | Hosting-level, independent of the app. |
| Secure env vars | **Yes** | Server-side secrets supported. |
| Production scaling | **Unknown** | Not exercised; the app cannot run here to measure it. |

**Conclusion:** the AppForge *repository* can be read, reviewed and repaired
from this environment, and its React/Vite client could be served statically.
The AppForge *application* cannot be published here: its server, database,
queue, workers and Docker runners have no counterpart in a serverless Worker
runtime. Publishing the client alone would ship a UI with no backend.

**Cost:** no hosting cost is incurred by this conclusion — nothing was
provisioned, and no paid provider was contacted. AppForge's own runtime
requirements (always-on Node host, Postgres, Redis, Docker) are the cost
drivers, and they belong to the owner's provider decision, not to this
workspace.

---

## 3. Remaining blockers

| # | Blocker | Why it is not fixed here |
| --- | --- | --- |
| 1 | **Sentry SDK v7 → v11 migration (#247)** | `startTransaction` (`src/lib/sentry.ts:121`, `src/middleware/sentryHandler.ts:120`, `src/utils/errorReporting.ts:132`) and `configureScope` (`sentryHandler.ts:79`) do not exist in v8+. The rewrite must land together with the dependency bump and a regenerated lockfile, which cannot be produced reliably offline. Changing the calls without the bump breaks v7 typecheck. |
| 2 | **Owner MFA is hybrid** | `src/routers/admin.ts` still uses Twilio Verify for owner SMS (`requestTwilioVerification`, `checkTwilioVerification`) alongside `src/services/ownerTotp.ts`. Consolidating onto TOTP changes a live owner security factor and needs an owner decision plus a real device enrolment test. |
| 3 | **Supabase production reference** | The connected account exposes only `frqhtntzwwzcrcyewtxi` (status `INACTIVE`). The repository pins `yihcwxmcvmcquvsulqkv` in `fly.toml` and `docs/AUTH_PROVIDERS.md`, which this connection cannot see. Reconciling means choosing which project is production — an owner decision. No database was paused, restored or migrated. |
| 4 | **No production host** | Fly.io is torn down and must not be reactivated; Vercel Git deploys are disabled in `vercel.json`; the native runtime cannot run the server. |
| 5 | **Self-healing redeploy authorization** | After 1.1, an autonomous repair needs the customer's own Vercel token. Until one is persisted per project, a cycle records the repair and keeps the Sentry issue retryable rather than redeploying. |
| 6 | **End-to-end customer journey** | Requires a running server, Postgres and Redis. Not executable in this environment. |
| 7 | **Flutter/Node generated-app qualification, tenant-scoped integrations, aftercare delivery** | Each needs a live runtime to execute the generated artifact. |

---

## 4. Safeguards honoured

- No pricing, entitlement, credit, Stripe, auth, RLS or schema change.
- Stripe read-only; no transaction initiated.
- Fly.io not reactivated; no infrastructure provisioned; no charge incurred.
- No credential, secret or environment value read, logged or committed.
- Nothing deployed or published; no DNS change.
- TrillionAI Identity not integrated.

## Customer recovery authorization boundary

A server-owned authority must approve the tenant and project before starting billable repair work. Immediately before deployment it must authorize the immutable snapshot, return a short-lived customer credential for the same project and user, and attest to its exact digest. Both checks fail closed. No token is included in the task or failure record. The historical owner switch is still necessary and never sufficient.

No resolver is wired at startup. Recovery remains off until the customer authorization store, ownership verification, paid repair reservation, revocation and rollback paths are independently approved and tested. A denied or expired authorization leaves the original incident retryable. This change does not deploy a service or enable Fly.
