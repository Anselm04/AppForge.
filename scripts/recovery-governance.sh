#!/usr/bin/env bash
set -euo pipefail

# Recovery review (17 December 2026): passwordless email registration and
# sign-in use the existing Supabase OTP lifecycle. AppForge does not add an
# identity store, OTP table, mail provider, or recovery secret. Password
# signup, confirmation links, password recovery, session cookies, billing and
# owner MFA stay in place. A customer email code cannot set owner or AAL
# claims. Restore still means Supabase Auth configuration, the authentication
# email transport, shared Redis abuse limits, and the existing session keys.
# Live mailbox delivery is not a recovery pass and is not claimed here.
# CI still requires Postgres 17 Alpine and Node 22 Alpine. Those pulls use the
# public ECR Docker library mirror only because anonymous Docker Hub quota was
# rejecting the same official images. The production image uses that same
# mirror. The isolation check remains fail-closed.

# Recovery review (3 November 2026): front-door authentication is restored to
# the selected provider boundary. Supabase Auth owns identity plus signup,
# confirmation, resend, recovery, reauthentication and email-change lifecycle;
# Twilio Verify owns SMS phone verification and separate owner/admin MFA. The
# accidental Supabase Send Email Hook -> AppForge -> Twilio Email auth path is
# removed, so SUPABASE_SEND_EMAIL_HOOK_SECRET and TWILIO_EMAIL_FROM are not
# production authentication recovery dependencies. REDIS_URL remains mandatory
# for the two-Machine Fly fleet and now also coordinates one-time Supabase
# refresh-token rotation across Machines using hashed lock/result keys. Recovery
# must restore Supabase public/server auth configuration, Twilio Verify SMS,
# shared Redis, database/cookie/JWT dependencies and then rerun exact-SHA CI,
# security, readiness, auth-boundary and browser checks before reopening traffic.
# Public launch still requires a suitable outbound mail transport configured in
# Supabase; that provider configuration is recovered with Supabase Auth rather
# than as an AppForge/Twilio Email runtime secret.
# Recovery review (20 October 2026): upload-artifact v7 preserves default ZIP
# archives, names, paths, retention, filtering and integrity manifests. Hosted
# Node 24 is supported; recovery encryption and API ZIP consumers stay intact.

base="${1:-}"
head="${2:-HEAD}"

if [ -z "$base" ]; then
  echo "Base revision is required."
  exit 2
fi

changed="$(git diff --name-only --diff-filter=ACMR "$base"..."$head" || true)"

if [ -z "$changed" ]; then
  echo "No changed files; recovery governance passed."
  exit 0
fi

printf '%s\n' "$changed"

# Recovery review (31 October 2026): checkout 7.0.1 uses the hosted runners'
# Node 24 runtime and keeps fork protections enabled; no unsafe-PR opt-in is
# introduced. CodeQL init/analyze move together to 4.39.1 with identical pinned
# commit IDs and retain the existing analysis scope. TruffleHog 3.99.4 retains
# history scanning and verified-result enforcement. Exact-SHA CI/security,
# release, backup, restore, and owner recovery gates remain unchanged.
# CI and deployment workflows are recovery-critical controls. In particular,
# production boot/liveness gates must remain governed so a release cannot bypass
# executable startup verification after dependency or middleware changes.
# Workflow display names used by launch-bar certification are part of the same
# recovery contract: changing one can silently orphan exact-SHA evidence unless
# the certification gate and its regression coverage remain aligned.
# Physical-evidence workflows are also fail-closed recovery controls: requesting
# an email/SMS challenge is not equivalent to completing the real auth or MFA
# lifecycle, so only successful full/fresh evidence may satisfy certification.
# Recovery review (19 October 2026): Flutter/Node qualification timeout and
# simulator-readiness hardening preserves the existing fail-closed evidence
# boundary. A hung or unhealthy Android/iOS qualification now fails within a
# bounded interval; it does not weaken restore, release, credential, backup, or
# production recovery assumptions and does not promote mobile maturity on failure.
# Recovery review (19 October 2026): the qualification-only Flutter log-reader
# backport is pinned to upstream c3ed85ef987759ee54a6bce275490cde2a238dc1,
# applied before tool bootstrap and recorded with its diff/hash in evidence.
# It synchronizes log readiness before launch; real Node ok:1, all execution
# bounds, Android, unsigned iOS release evidence, and governance stay enforced.
# Recovery review (19 October 2026): CodeQL init/analyze are upgraded together
# to immutable v4.39.0 commit 6f2ac81f5cd81fe351a197ba0b00d91d03cd2aee.
# The hosted bundle exceeds the new 2.20.7 minimum; both steps use the workspace
# checkout. Scanning scope, permissions, failure gates and recovery evidence
# requirements stay enforced. Matching versions prevent configuration rejection.
# Recovery review (20 October 2026): github-script v9 runs on hosted Node 24.
# Checklist scripts use only injected context/core; no removed require calls or
# getOctokit redeclarations. Required template checks and file gates stay intact.
# Physical-evidence workflows are also fail-closed recovery controls: requesting
# an email/SMS challenge is not equivalent to completing the real auth or MFA
# lifecycle, so only successful full/fresh evidence may satisfy certification.
# Recovery review (18 December 2026): setup-node 7.2.0, CodeQL 4.39.5 and
# TruffleHog 3.100.1 stay on Node 22, the existing analysis scope, and
# verified-secret scanning. OSV-Scanner v2.8.0 keeps the same read-only inputs.
# Exact-SHA release, backup, restore, owner MFA and the disabled Fly deployment
# job remain unchanged. See docs/RECOVERY_INVENTORY.md.
critical_regex='^(\.github/workflows/|fly\.toml$|Dockerfile|docker/|supabase/|migrations/|drizzle/|src/lib/auth\.ts$|src/services/(productionAutoDeploy|deployHealth|build-worker|stripeCheckout|stripeEventLedger)\.ts$|src/webhooks/stripe\.ts$|src/routers/(auth|projects|billing|stripe).*\.ts$)'
recovery_regex='^(docs/DISASTER_RECOVERY\.md$|docs/OFFSITE_BACKUP\.md$|docs/OWNER_BREAK_GLASS\.md$|docs/RECOVERY_INVENTORY\.md$|docs/RECOVERY_AND_ROLLBACK\.md$|docs/PLATINUM_SECURITY_PROTOCOL\.md$|\.github/workflows/repository-backup\.yml$|\.github/workflows/repository-metadata-backup\.yml$|\.github/workflows/recovery-readiness\.yml$|scripts/recovery-governance\.sh$)'

critical="$(printf '%s\n' "$changed" | grep -E "$critical_regex" || true)"

if [ -z "$critical" ]; then
  echo "No recovery-impacting infrastructure files changed."
  exit 0
fi

recovery_updates="$(printf '%s\n' "$changed" | grep -E "$recovery_regex" || true)"

if [ -z "$recovery_updates" ]; then
  echo "Recovery-impacting files changed without a recovery protocol review:" >&2
  printf '%s\n' "$critical" >&2
  echo "Update the disaster/off-site/owner/platinum recovery docs, recovery inventory, a recovery workflow, or this governance policy in the same change." >&2
  exit 1
fi

echo "Recovery-impacting change includes recovery protocol review:"
printf '%s\n' "$recovery_updates"

# Recovery review (20 October 2026): setup-node v7 retains selected Node 22,
# explicit npm caches and disabled automatic Flutter caching. Hosted Node 24 is
# supported; removed token fallback/always-auth inputs are unused. All exact-SHA
# release, MFA, auth and recovery requirements remain enforced.
