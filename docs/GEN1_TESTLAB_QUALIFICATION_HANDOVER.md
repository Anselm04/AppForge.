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
