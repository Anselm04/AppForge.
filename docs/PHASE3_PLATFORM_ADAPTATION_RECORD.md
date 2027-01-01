# Phase 3 — AI Studio hosting compatibility and preview adaptation

Status: engineering record. No production deployment, no paid infrastructure,
no Stripe writes, no Fly.io machines started.

Base revision: `main` @ `7782bb7176f192ace6744ad58e905504e34dd97d`
Engineering branch: `engineering/phase2-production-repair-20261230`

## 1. What was actually tested

The AppForge client was run against the AI Studio native runtime and driven in a
real browser. The customer journey executed end to end:

1. `/signup` — account creation with email + password
2. `/` — landing page, signed-in navigation
3. `/dashboard` — project list, credits, tier
4. `/app/new` — brief submitted, project created, credits reserved
5. `/build/3` — build workspace, live agent stage progression

Result: no console errors, no page errors, no hydration failures, navigation
reached every step.

## 2. Compatibility matrix

| Component | Classification | Evidence |
|---|---|---|
| React 18/19 client, Vite build | Natively supported | Production build succeeds; preview renders |
| Tailwind design tokens | Natively supported | `src/styles.css` compiles |
| TanStack Start SSR + route head metadata | Natively supported | Server-rendered HTML verified |
| Server functions (`createServerFn`) | Natively supported | Runtime is a serverless Worker with `nodejs_compat` |
| Express 4 HTTP server | Requires external infrastructure | No Node host; Worker has no long-lived listener |
| tRPC over Express | Requires external infrastructure | Transport depends on the Express server |
| PostgreSQL over TCP (`pg`, Drizzle) | Requires external infrastructure | No TCP sockets to a database from the Worker |
| Supabase REST/PostgREST | Supported with adaptation | HTTP-based; needs a reachable project + RLS policies |
| Redis + BullMQ workers | Requires external infrastructure | No persistent process, no Redis client socket |
| Docker / isolated build runners | Unsupported | No container runtime available |
| Headless Chromium verification | Unsupported | No browser binary in the Worker |
| Long-running generation jobs | Requires external infrastructure | Request-scoped execution only |
| Server-sent events | Supported with adaptation | Streaming server route; duration bounded by request limits |
| WebSockets | Unsupported | No upgrade path in the Worker runtime |
| Scheduled tasks / cron | Requires external infrastructure | No scheduler primitive |
| File storage | Supported with adaptation | Object storage, not a local filesystem |
| Environment secrets | Natively supported | Injected at call time; read inside handlers |
| Custom domains | Unverified | Not exercised; no DNS change made |
| GitHub repository sync | Natively supported | Source read/write verified |

## 3. Conclusion on hosting

The **repository** is fully accessible and repairable on this platform. The
**application** cannot be published here as-is: AppForge needs an always-on Node
process, a Postgres connection, Redis-backed workers, a Docker-capable build
runner and a browser for verification. Serving only the React client would ship
a UI with no backend.

Recommended shape: hybrid. Client on the native runtime; Express + tRPC,
Postgres, Redis/BullMQ and the build runner on an always-on Node host.

## 4. Two deployment systems (kept separate)

- **Platform hosting** — where AppForge itself runs. Not decided; no host
  provisioned.
- **Customer-generated software hosting** — customer-owned. `deployer.ts`
  already implements customer-owned Vercel; `productionAutoDeploy.ts` no longer
  requires a platform `FLY_API_TOKEN` and fails closed with
  `assertCustomerDeployAuthorized()` instead of falling back to shared
  credentials. Fly.io remains an optional, disabled target.

## 5. Defects found and repaired in the preview adaptation

These are adaptation defects in the vendored client snapshot, not production
source defects. They are recorded because each one is a real bug class that the
production client can hit.

1. **Hydration mismatch — layout mode.** `useLayoutMode` read `matchMedia` in a
   state initialiser, so the server rendered the compact nav and the client
   rendered the desktop nav. Fixed by starting from a deterministic default and
   reconciling in an effect.
2. **Hydration mismatch — theme.** `ThemeProvider` read `localStorage` in its
   initialiser. Fixed the same way.
3. **Hydration mismatch — prompt draft.** `LandingPage` read `sessionStorage` in
   its initialiser. Fixed by loading the draft after mount.
4. **Hydration mismatch — signed-in nav.** `TopNav` computed `isLoggedIn` from
   browser storage during render, swapping Login for Dashboard mid-tree. Fixed
   with a hydration gate.
5. **Guard fired before hydration.** `Dashboard` redirected to `/login` on the
   first render, before the stored session was readable, bouncing signed-in
   customers. Fixed with a hydration gate on the redirect effect.
6. **Infinite render loop.** `getSession()` returned a fresh object on every
   call, so `useSyncExternalStore` never saw a stable snapshot. Fixed by
   memoising the session per identity.
7. **Missing brand asset.** The mark was referenced at
   `/branding/logo-mark.png`, which is not present in this workspace, so every
   logo rendered as a broken image. Resolved through a single
   `brandAssets.ts` module so the upstream path can be restored in one place.
8. **Dead primary action.** The dashboard's "new build" buttons navigated to
   `/app/new`, which had no route. Added the route plus a `projects.create`
   procedure that validates the brief, enforces the credit balance and queues
   the build.

## 6. Not verified

- Live Supabase authentication, email delivery and RLS against a reachable
  project. The configured production reference is not visible to this
  connection and the visible project is paused.
- Stripe checkout, webhooks and entitlements (read-only constraint).
- Docker/Python runtime probes (no container runtime, no `ensurepip`).
- Custom domain, TLS and DNS.
- Load, concurrency and accessibility audits.

## 7. Environment variable names (no values)

`DATABASE_URL`, `REDIS_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
`SESSION_SECRET`, `CSRF_SECRET`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
`SENTRY_DSN`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`,
`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `VERCEL_TOKEN` (customer-scoped).

## 8. Rollback

No production change was made. To discard this branch:
`git push origin --delete engineering/phase2-production-repair-20261230` and
close PR #461. No database, DNS, Stripe or Fly.io state was altered, so no
restore step is required.
