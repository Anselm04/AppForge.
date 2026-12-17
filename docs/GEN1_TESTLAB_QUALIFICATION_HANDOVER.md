# Generation 1.0 — TestLab qualification handover

AppForge source engineering for the locked Generation 1.0 acceptance scope is frozen. This document is the handover. It is not a TestLab result and not a production-ready claim.

## Product and revision

- Repository: `Anselm04/AppForge.` (trailing period).
- Security repository name: `TrillionOS-Security`. Do not integrate TrillionAI Identity into AppForge.
- Base revision reviewed: `7ad6520db87c06abfa86fdd239ef5669f7aa0bf5`. The earlier pin `6fc40d528b95457f3670e1d0a694b8ec2ac352fd` stays historical. CI on the restored pin: [run 49900881118](https://github.com/Anselm04/AppForge./actions/runs/49900881118).
- Acceptance authority: `docs/GEN1_GENERATED_PRODUCT_ASSURANCE.md` (AF-SA-01–08) and `docs/SOURCE_OF_TRUTH.md`.
- Prior functional checklist, still `NOT_EXECUTED` until TestLab runs it: AF-001–AF-019 in TrillionAI-TestLab `backend/src/appforge-qualification.js`.

## What source engineering already contains

Use the existing modules. Do not rebuild them inside TestLab.

| Area                                   | Authoritative source                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intake and applicability               | `src/lib/assuranceApplicability.ts`, `src/lib/requirementManifest.ts`                                                                                 |
| Generation safeguards and notices      | `src/lib/stackNativeSafeguards.ts`, `src/lib/runtimeBehaviorNotice.ts`, `src/lib/vulnerabilityNotification.ts`, `src/services/compliance-template.ts` |
| Final artifact gate                    | `src/agents/.pipeline_parts/part3.txt`, `src/agents/.pipeline_parts/part4.txt`, `src/agents/buildValidator.ts`                                        |
| Component inventory                    | `src/lib/componentImpact.ts`                                                                                                                          |
| Customer evidence                      | `src/db.ts`, `src/routers/projects.ts`, `src/pages/Build.tsx`                                                                                         |
| Preview, export, customer-owned Vercel | `src/services/deployer.ts`, `src/services/customerVercelDeploy.ts`                                                                                    |
| Billing and spend guards               | `src/services/stripeCheckout.ts`, `src/services/customerComputeLaunchGate.ts`                                                                         |
| Aftercare                              | `src/routers/aftercare.ts`, `src/lib/aftercarePlanning.ts`                                                                                            |

## Qualify independently — do not treat AppForge CI as this evidence

- Mathematical / formal verification.
- Multi-tenant capacity and fairness under concurrent load. No scale claim without measurement.
- Full production qualification: real email confirmation, payments, store submission, assistive technology, and qualified legal review.
- Execute AF-001–AF-019 against an immutable manifest of the frozen revision. Missing mappings stay `NOT_TESTED`.
- Revalidate release authorization only when independent evidence is bound to the exact artifact digest and policy version `gen1-2026-12-14`. AppForge does not invent that evidence.

## Out of scope for this handover

- No paid infrastructure, production deployment, or live provider mutation.
- Owner-locked issue #439 stays deferred.
- Sentry major migration (issue #247) is not part of this freeze.
- Netlify, Fly, and GitHub Pages stay unavailable until the customer supplies their own account. Platform tokens must not be used.

## Passwordless email qualification record

Recorded for TrillionAI-TestLab. This is not a TestLab pass and not a production claim.

| Check | Status | What was actually run |
| --- | --- | --- |
| Live transactional email delivery | NOT_EXECUTED | No mailbox, SMTP provider or production send was used. Templates are source files only. |
| Delivery latency | NOT_EXECUTED | No live samples were collected, so no latency figure is reported. |
| Large-scale concurrent registration | NOT_EXECUTED | No capacity run was executed. Offline tests cover only the local rate limit, duplicate-account response, invalid/expired/reused codes and one overlapping verification. |

Do not promote these rows to qualified without independent TestLab evidence bound to the exact AppForge revision.


## Unresolved operational failures — 17 December 2026

These rows are not passwordless source defects. GitHub source CI on the freeze revision succeeded. The failures below were read from workflow logs or reproduced directly. They stay unresolved because repairing them requires production infrastructure that is not authorized. The customer-flow smoke was not retargeted and was not skipped.

| Check | Status | Evidence |
| --- | --- | --- |
| Production customer entry | FAILED, unresolved | [Run 49922814605](https://github.com/Anselm04/AppForge./actions/runs/49922814605) on `5bd6a6ec48cc8ee9591ea47313300eb1d145bd81`. Job `Verify live customer entry flow` ran `curl` against `https://appforge-unfurling-moon-9058.fly.dev/api/health/live`. Result: `curl: (6) Could not resolve host`, exit 1 after six retries. The same hostname did not resolve in an independent check on 17 December 2026. The same class of failure already occurred on earlier main `90267ce057b7b817e354455df9b3586592c3495b` (runs 49825424578, 49712369516, 49492869559). |
| Production database recovery | FAILED, unresolved | [Run 49817119672](https://github.com/Anselm04/AppForge./actions/runs/49817119672) on `90267ce057b7b817e354455df9b3586592c3495b`, before the passwordless merge. The job exits 1 when `DATABASE_URL` or `OFFSITE_BACKUP_PASSPHRASE` is unset. Those secrets were not created here. |
| Grok Build notification at 10:10 NZDT | UNRESOLVED | The notification text was `Build failed`. No original command, repository or revision log for that notification is in this repository. A later workspace log starting `2026-12-17T00:28:28Z` contains no build command. Passing GitHub CI is not evidence that this notification was a source pass. |
| Local AppForge regression on the same main revision | PASSED | `npx vitest run` on `5bd6a6ec48cc8ee9591ea47313300eb1d145bd81`: 404 files (402 passed, 2 skipped), 2207 tests (2190 passed, 17 skipped), exit 0. `npm audit` reported 0 vulnerabilities across 738 dependencies. This is local source evidence, not a production qualification. |

Do not describe the Fly hostname as restored, and do not invent a delivery latency or a capacity result.
