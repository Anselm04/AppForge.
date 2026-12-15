# AppForge AI Agents — Engineering Guide

AppForge uses a set of focused AI agents to turn natural-language prompts into a coherent build plan before code is generated and refined visually.

## Roles

- **Architect Agent** — understands the idea and proposes the overall system architecture.
- **Backend Agent** — designs the API surface, service layer, and backend flows.
- **Frontend Agent** — maps user journeys to React pages, components, and routes.
- **Database Agent** — proposes PostgreSQL/Drizzle schema, relationships, and indexing.
- **DevOps Agent** — defines CI/CD, Docker, monitoring, and backup strategy.
- **Security Agent** — reviews authentication, validation, rate limiting, and security headers.
- **Testing Agent** — defines testing strategy and Vitest test skeletons.

## Types

The core types live in `src/agents/types.ts`:

- `AgentRole` — union of all agent roles.
- `AgentContext` — shared context passed between agents.
- `AgentTask` and `AgentResult` — metadata and outputs for each agent.
- `BuildPlan` — aggregated build plan for the entire app.

## Planning helper

`src/services/agent-orchestrator.ts` is a standalone build-planning helper. It is
not wired to the production build endpoint. The production build path uses the
guarded `projects.create` procedure, the build queue, and the authenticated SSE
route described below.

The helper runs its planning agents in sequence:

```ts
const orchestrator = new AgentOrchestrator();
const plan = await orchestrator.runBuild(prompt);
```

The orchestrator:

1. Creates an `AgentContext` from the incoming prompt.
2. Runs each agent and collects `AgentResult` objects.
3. Stores key decisions (architecture, schema, endpoints, etc.) in `context.decisions`.
4. Returns a `BuildPlan` that summarizes the app.

## Production build route

`src/routes/agents.ts` retains the legacy endpoint only to reject it clearly:

- `POST /api/agents/build` returns HTTP 410 and directs callers to the current build flow.

The production flow is:

1. Call authenticated tRPC `projects.create`; it validates intake, CAPTCHA, moderation, tier and credits, then claims and enqueues the build.
2. Connect to authenticated `GET /api/build/:projectId` for build events.

## Lifecycle: From Prompt to App

1. **Prompt** — the user describes their app idea.
2. **Project creation** — `projects.create` validates the request, creates the project, and starts the production build queue.
3. **AI build** — the production agent pipeline researches, plans, generates, validates, and reports evidence through the build event stream.
4. **Templates** — Phase 2 templates can seed the plan with proven structures.
5. **Visual Builder** — Phase 3 lets the user refine layout, content, and styling.
6. **Deployment and aftercare** — use the existing project-specific deployment machinery and authenticated aftercare workspace. Only claim a live app when verified deployment evidence exists; finish missing adapters instead of announcing mock releases.

## Extending agents

To add a new agent:

1. Implement `Agent` in `src/agents/<name>Agent.ts`.
2. Add the agent to the `agents` array in `agent-orchestrator.ts`.
3. Optionally expose role-specific routes or UI.

## Active implementation instructions

Complete the functioning builder, approved billing, deployment and aftercare flow through the existing authoritative modules. Do not stop development because dated docs describe historical pauses or drafts. Correct failing checks and proceed with verified merges. Never silently replace incomplete code with fake success responses, disable user-owned export, force a third-party hosting subscription, or incur unapproved charges. Protect each customer's data, consent, funds, credentials and usage budget as a built-in operating requirement rather than a blanket ban on engineering.

See [README](README.md) and [source-of-truth map](docs/SOURCE_OF_TRUTH.md).

## Safety

Agents produce _plans_, not runtime code. Code generation still passes through the safety measures you've already implemented: input validation, rate limiting, security headers, and testing.

Use monitoring from Phase 2/3/5 to track agent performance, errors, and user experience.

## Owner-approved engineering execution discipline

Effective 2026-12-15. These instructions govern engineering execution, not runtime policy, and do not add product requirements or CI gates.

1. Freeze the active scope to the existing owner-approved requirements and governing documents. Only the owner can expand it. Record optional ideas separately in the existing authorized roadmap workflow; do not make them completion prerequisites or publish confidential plans.
2. Resume from the latest verified revision and existing audit checkpoint. Reconcile changes since that checkpoint; never restart completed batches merely because an agent or context window changes.
3. Trace each requirement to actual source, integration paths and relevant tests before declaring it missing. Distinguish implemented, partial, missing, unverified and complete. Absence of a keyword, documentation or test alone is not evidence of absent implementation.
4. Reuse authoritative modules and preserve existing behavior. Implement confirmed in-scope gaps and repair genuine defects. Do not duplicate components, introduce artificial blockers, add unnecessary dependencies, or make engineering completion contingent on unfinished external products. Preserve applicable security, privacy, legal and release safeguards.
5. Maintain one finite completion register using the existing authoritative tracking mechanism. Give each requirement stable identity, bounded acceptance criteria, source evidence, status and verification results. Do not silently expand acceptance criteria.
6. Work in manageable source batches, then implement, test, repair and commit verified changes through the existing workflow. Continue immediately to the next outstanding requirement; do not stop at recommendations or documentation. Coordinate concurrent changes, avoid overwriting other work and never force a merge or bypass existing checks.
7. Persist a compact checkpoint after each batch or before context exhaustion: revision, reviewed paths, findings, completed and remaining requirement IDs, test evidence, genuine limitations and exact next action. Preserve detailed or confidential evidence in authorized storage, not public documentation. Resume from that checkpoint.
8. Do not reopen completed work absent specific regression evidence, a relevant source change or an owner-approved requirement change. Limit revalidation to affected scope. If a genuine external limitation prevents one task, record it accurately, pursue safe alternatives and continue independent tasks rather than looping.
9. Engineering completion and independent production qualification are distinct. Complete all agreed engineering that can be performed now without weakening safeguards or making unsupported readiness claims. When the finite scope meets its acceptance criteria, declare that scope complete and stop expanding it.
10. Report actual commits, test outcomes and remaining requirements accurately. Do not represent screening as detailed audit, unexecuted checks as passes, or placeholders as finished implementations.

These instructions supersede conflicting execution sequencing or scope-expansion advice, not existing approved product requirements, security controls or release policies.
