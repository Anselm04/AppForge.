import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import {
  countBuildsThisMonth,
  createProject,
  getAgentLogsByProject,
  getEditableProjectFiles,
  getProjectById,
  getProjectsByUserId,
  getProjectEvidenceBundle,
  recordProjectEvidence,
  isUserPro,
  getUserTier,
  getTierBuildLimit,
  updateProjectStatus,
  updateProjectFiles,
  updateProjectCreditsReserved,
  ensureUserCredits,
} from "../db.js";
import {
  filterDeployOptionsForStack,
  projectReadinessForApi,
} from "../lib/stackPresentation.js";
import { BUILD_CREDIT_COST, SENIOR_DEV_CREDIT_COST } from "../lib/credits.js";
import {
  canRetryPlanning,
  isRecoverableBuildPause,
} from "../lib/buildRecovery.js";
import { appendBuildEvent } from "../services/build-event-store.js";
import { PROMPT_MAX_CHARS } from "../lib/prompt.js";
import { isOwnerEmail } from "../lib/owner.js";
import {
  BUILD_CAPABILITY_IDS,
  type BuildCapabilityId,
} from "../lib/buildCapabilities.js";
import {
  PRODUCT_TYPES,
  resolveIntakeContract,
  validateProductContract,
} from "../lib/productContract.js";
import { protectedProcedure, router } from "../_core/trpc.js";
import * as schema from "../db/schema.js";
import { db } from "../db.js";
import {
  createSeniorDevTask,
  getSeniorDevTaskById,
  updateSeniorDevTask,
} from "../db.js";

import { assertBuildExecutionReady } from "../services/buildExecutionReadiness.js";
import { assertCustomerComputeLaunchCertified } from "../services/customerComputeLaunchGate.js";

const FREE_TIER_LIMIT = 0;

const recoveryFailureKindEnum = z.enum([
  "application_failure",
  "artifact_failure",
  "database_failure",
  "migration_failure",
  "queue_interruption",
  "build_interrupted",
  "provider_failure",
  "deployment_failure",
  "preview_failure",
  "credit_refund_failure",
  "duplicate_build",
  "partial_generation",
  "paused_build",
]);

// ── Validated tech stack options ──
export const projectTechStackSchema = z.enum([
  // Web apps
  "react-node",
  "react-python",
  "vue-node",
  "svelte-node",
  "next-node",
  "angular-node",
  "vanilla-node",
  "react-django",
  "react-supabase",
  "remix-node",
  "astro-node",
  // Games
  "phaser-html5",
  "three-js-3d",
  "babylon-js-3d",
  "unity-webgl",
  "godot-html5",
  "react-native-game",
  "flutter-game",
  // AI / Agents
  "ai-agent-python",
  "ai-agent-node",
  "openai-tool",
  "langchain-tool",
  "crewai-agent",
  "autogen-agent",
  // Desktop / Mobile
  "electron-react",
  "tauri-rust",
  "react-native-expo",
  "flutter-firebase",
  "capacitor-ionic",
  // Specialized
  "chrome-extension",
  "vscode-extension",
  "discord-bot",
  "telegram-bot",
  "slack-bot",
  "browser-automation",
  "web-scraper",
  "data-visualization",
  "api-service",
  "serverless-aws",
  "serverless-vercel",
]);

// ── Input sanitization helpers ──
function sanitizeTitle(input: string): string {
  return input.trim().replace(/[<>]/g, "").slice(0, 255);
}

const projectCreateSchema = z.object({
  description: z
    .string()
    .max(
      PROMPT_MAX_CHARS,
      `Description must be at most ${PROMPT_MAX_CHARS} characters`,
    )
    .refine(
      (value) => value.trim().length >= 10,
      "Description must be at least 10 characters",
    ),
  // Optional: when omitted, the canonical product contract selects the stack
  // from the classified product intent (never a hard-coded web default).
  techStack: projectTechStackSchema.optional(),
  // Set when the user answers a clarification question (or otherwise picks
  // the product type explicitly). The prompt itself is never rewritten.
  productType: z.enum(PRODUCT_TYPES).optional(),
  title: z
    .string()
    .min(1, "Title is required")
    .max(255, "Title must be at most 255 characters")
    .transform(sanitizeTitle),
  hcaptchaToken: z.string().optional(),
  locale: z.string().max(10).optional(),
  buildCapabilities: z
    .array(z.enum(BUILD_CAPABILITY_IDS as unknown as [string, ...string[]]))
    .max(10)
    .optional(),
});

export const projectsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return (await getProjectsByUserId(ctx.user.id)).map(projectReadinessForApi);
  }),

  get: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Project not found",
        });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      return projectReadinessForApi(project);
    }),

  getLogs: protectedProcedure
    .input(z.object({ projectId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Project not found",
        });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      return getAgentLogsByProject(input.projectId);
    }),

  create: protectedProcedure
    .input(projectCreateSchema)
    .mutation(async ({ ctx, input }) => {
      const intake = resolveIntakeContract(input.description, input.techStack, {
        productType: input.productType,
      });
      if (!intake.ok && intake.reason === "clarification_required") {
        // Structured, non-error response: nothing is created or charged; the
        // UI shows the question with one-click choices and resubmits with
        // `productType` set to the chosen value.
        return {
          status: "clarification_required" as const,
          clarification: intake.clarification,
        };
      }
      if (!intake.ok) {
        throw new TRPCError({ code: "BAD_REQUEST", message: intake.message });
      }
      await assertBuildExecutionReady();
      const { promptIntent } = intake;

      // Owner identity is server-authoritative. Customer anti-abuse gates must
      // never block the authenticated owner build path.
      const owner = isOwnerEmail(ctx.user.email);
      if (!owner) {
        const { verifyHcaptchaToken } = await import("../lib/hcaptcha.js");
        const captchaOk = await verifyHcaptchaToken(input.hcaptchaToken);
        if (!captchaOk) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "Captcha verification failed. Complete the challenge and try again.",
          });
        }

        // ── Content moderation ──
        const { moderateUserContent } = await import("./moderation.js");
        const moderation = await moderateUserContent(
          ctx.user.id,
          input.description + " " + input.title,
        );
        if (!moderation.allowed) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: moderation.reason ?? "Content flagged",
          });
        }
      }

      // Customer unlimited/lifetime entitlements remain supported; owner is
      // independently authoritative and is never charged build credits.
      const credits = await ensureUserCredits(ctx.user.id);
      const unlimited =
        owner || !!credits.unlimited || credits.tier === "lifetime";
      const tier = await getUserTier(ctx.user.id);
      const limit = getTierBuildLimit(tier);
      if (!unlimited && limit !== null) {
        const buildsThisMonth = await countBuildsThisMonth(ctx.user.id);
        if (buildsThisMonth >= limit) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: `Tier limit reached (${limit} builds/month on ${tier} plan). Upgrade for more builds.`,
          });
        }
      }

      if (!unlimited && credits.balance < BUILD_CREDIT_COST) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `credits_exhausted: Out of credits (${credits.balance}/${BUILD_CREDIT_COST}). Subscribe or buy extra credits to start a build.`,
        });
      }

      // Check current priced-provider readiness before project creation.
      // Every billable build operation is reserved atomically at dispatch.
      assertCustomerComputeLaunchCertified(owner);

      // Deterministic prompt-specific contract, optionally enriched by a model
      // when one is configured. Enrichment can only add schema-valid items and
      // falls back to the deterministic contract on any failure.
      const { enrichProductContract } =
        await import("../lib/contractEnrichment.js");
      const { contract: productContract } = await enrichProductContract(
        intake.productContract,
      );
      const techStack = productContract.selectedTechnologyStack;

      const id = await createProject({
        userId: ctx.user.id,
        title: input.title,
        description: input.description,
        techStack,
        status: "pending",
        locale: input.locale,
        buildCapabilities: input.buildCapabilities ?? [],
        productContract,
        promptIntent,
      });

      if (input.locale) {
        await db
          .update(schema.projects)
          .set({ locale: input.locale, updatedAt: new Date() })
          .where(eq(schema.projects.id, id));
      }

      const { claimProjectBuildStart, releaseProjectBuildClaim } =
        await import("../services/build-claim.js");
      const { enqueueBuild } = await import("../services/build-queue.js");
      const { deductCredits, addCredits } = await import("../db.js");

      // Project creation is the single build-start authority. The atomic claim
      // makes the later SSE GET a subscriber only and prevents a second enqueue
      // for the same project.
      const claimed = await claimProjectBuildStart(id, ctx.user.id);
      if (!claimed) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Unable to start the newly created project build",
        });
      }

      const reservationCharged = !unlimited;
      const createdAt = new Date().toISOString();
      let charged = false;
      try {
        if (reservationCharged) {
          await deductCredits(
            ctx.user.id,
            BUILD_CREDIT_COST,
            id,
            "Build reservation",
          );
          charged = true;
          await updateProjectCreditsReserved(id, BUILD_CREDIT_COST);
        }

        await enqueueBuild({
          projectId: id,
          userId: ctx.user.id,
          description: input.description,
          techStack,
          locale: input.locale || "en",
          buildCapabilities: input.buildCapabilities ?? [],
          promptIntent,
          productContract,
          createdAt,
          reservationCharged,
        });
      } catch (err: unknown) {
        let refundReconciliationRequired = false;
        if (charged) {
          try {
            await addCredits(
              ctx.user.id,
              BUILD_CREDIT_COST,
              "build_refund",
              `Build start refund for project ${id}`,
              `projects-create-refund-${id}-${createdAt}`,
            );
            await updateProjectCreditsReserved(id, 0);
          } catch (refundError) {
            refundReconciliationRequired = true;
            await recordProjectEvidence({
              projectId: id,
              kind: "failure",
              payload: {
                action: "build_start_refund_requires_reconciliation",
                reservationId: `projects-create-refund-${id}-${createdAt}`,
                message:
                  refundError instanceof Error
                    ? refundError.message
                    : "Credit refund status could not be confirmed",
              },
            }).catch(() => undefined);
          }
        }
        try {
          await releaseProjectBuildClaim(
            id,
            ctx.user.id,
            refundReconciliationRequired ? "failed" : "pending",
            refundReconciliationRequired ? "credit_refund_failure" : null,
          );
        } catch (claimError) {
          refundReconciliationRequired = true;
          await recordProjectEvidence({
            projectId: id,
            kind: "failure",
            payload: {
              action: "build_start_claim_release_failed",
              message:
                claimError instanceof Error
                  ? claimError.message
                  : "Build claim release could not be confirmed",
            },
          }).catch(() => undefined);
        }
        if (refundReconciliationRequired) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "Build admission failed and credit or build-claim recovery must be reconciled. Do not retry this project until the reservation is resolved.",
          });
        }
        const message =
          err instanceof Error ? err.message : "Unable to enqueue build";
        const queueSaturated =
          err instanceof Error && err.name === "BuildQueueSaturatedError";
        throw new TRPCError({
          code: queueSaturated ? "TOO_MANY_REQUESTS" : "INTERNAL_SERVER_ERROR",
          message,
        });
      }

      return {
        id,
        status: "running" as const,
        promptIntent: {
          primaryProductType: promptIntent.primaryProductType,
          secondaryCapabilities: promptIntent.secondaryCapabilities,
          confidence: promptIntent.confidence,
          canonicalInterpretation: promptIntent.canonicalInterpretation,
        },
        productType: productContract.productType,
      };
    }),

  revisePlan: protectedProcedure
    .input(
      z.object({
        projectId: z.number().int().positive(),
        revision: z.string().trim().min(3).max(4000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      if (
        project.status !== "paused" ||
        (project.pauseReason !== "approval_required" &&
          !isRecoverableBuildPause(project.status, project.pauseReason)) ||
        !project.productPlan ||
        !["planning", "architecture"].includes(project.buildStage ?? "")
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "The plan can only be revised while generation is paused for approval.",
        });
      }
      await db
        .update(schema.projects)
        .set({
          planRevisionRequest: input.revision,
          planStatus: "revision_requested",
          updatedAt: new Date(),
        })
        .where(eq(schema.projects.id, input.projectId));
      await recordProjectEvidence({
        projectId: input.projectId,
        kind: "plan",
        payload: {
          action: "revision_requested",
          revision: input.revision,
          priorPlan: project.productPlan ?? null,
        },
      });
      return { success: true, planStatus: "revision_requested" as const };
    }),

  approvePlan: protectedProcedure
    .input(z.object({ projectId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      if (!project.productPlan) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "There is no validated plan to approve yet.",
        });
      }
      if (
        project.planStatus === "revision_requested" ||
        project.planRevisionRequest
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "The requested plan revision must be regenerated before this plan can be approved.",
        });
      }
      await db
        .update(schema.projects)
        .set({
          planStatus: "approved",
          planRevisionRequest: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.projects.id, input.projectId));
      await recordProjectEvidence({
        projectId: input.projectId,
        kind: "plan",
        payload: {
          action: "approved",
          architecture: (project.productPlan as any)?.architecture ?? null,
          implementationTasks: (project.productPlan as any)?.tasks ?? [],
        },
      });
      return { success: true, planStatus: "approved" as const };
    }),

  approveMonetization: protectedProcedure
    .input(z.object({ projectId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      const contract = validateProductContract(project.productContract);
      if (contract.monetizationRequirements.length === 0) {
        return { success: true, required: false, approved: true };
      }
      await db
        .update(schema.projects)
        .set({ monetizationApproved: true, updatedAt: new Date() })
        .where(eq(schema.projects.id, input.projectId));
      await recordProjectEvidence({
        projectId: input.projectId,
        kind: "monetization",
        payload: {
          approved: true,
          requirements: contract.monetizationRequirements,
        },
      });
      return { success: true, required: true, approved: true };
    }),

  approveIntegrations: protectedProcedure
    .input(z.object({ projectId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      const contract = validateProductContract(project.productContract);
      if (contract.integrations.length === 0) {
        return { success: true, required: false, approved: true };
      }
      await db
        .update(schema.projects)
        .set({ integrationsApproved: true, updatedAt: new Date() })
        .where(eq(schema.projects.id, input.projectId));
      await recordProjectEvidence({
        projectId: input.projectId,
        kind: "integration",
        payload: {
          approved: true,
          integrations: contract.integrations,
        },
      });
      return { success: true, required: true, approved: true };
    }),

  resumeApprovedBuild: protectedProcedure
    .input(z.object({ projectId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      if (
        project.status !== "paused" ||
        (project.pauseReason !== "approval_required" &&
          !isRecoverableBuildPause(project.status, project.pauseReason))
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "This build is not waiting for approval or a recoverable retry.",
        });
      }

      const contract = validateProductContract(project.productContract);
      const revisingPlan = project.planStatus === "revision_requested";
      const retryPlanning = canRetryPlanning(project);
      if (
        revisingPlan &&
        project.pauseReason !== "approval_required" &&
        !["researching", "planning", "architecture"].includes(
          project.buildStage ?? "",
        )
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Approve the revised plan before retrying generation.",
        });
      }
      if (
        !revisingPlan &&
        !retryPlanning &&
        project.planStatus !== "approved"
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Approve the plan before generation resumes.",
        });
      }
      if (
        !revisingPlan &&
        !retryPlanning &&
        contract.monetizationRequirements.length > 0 &&
        project.monetizationApproved !== true
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Approve monetization behavior before billing is generated.",
        });
      }
      if (
        !revisingPlan &&
        !retryPlanning &&
        contract.integrations.length > 0 &&
        project.integrationsApproved !== true
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Approve external integrations before integration credentials are requested.",
        });
      }

      // Resume requires the same priced-provider and runtime readiness as a new build.
      assertCustomerComputeLaunchCertified(isOwnerEmail(ctx.user.email));
      await assertBuildExecutionReady();
      const credits = await ensureUserCredits(ctx.user.id);
      const unlimited =
        isOwnerEmail(ctx.user.email) ||
        !!credits.unlimited ||
        credits.tier === "lifetime";
      let reservationCharged =
        (project.creditsReserved ?? 0) >= BUILD_CREDIT_COST;
      let newlyCharged = false;
      if (!unlimited && !reservationCharged) {
        if (credits.balance < BUILD_CREDIT_COST) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: `credits_exhausted: Out of credits (${credits.balance}/${BUILD_CREDIT_COST}).`,
          });
        }
        const { deductCredits } = await import("../db.js");
        await deductCredits(
          ctx.user.id,
          BUILD_CREDIT_COST,
          input.projectId,
          "Build reservation",
        );
        await updateProjectCreditsReserved(input.projectId, BUILD_CREDIT_COST);
        reservationCharged = true;
        newlyCharged = true;
      }

      const { claimProjectBuildStart, releaseProjectBuildClaim } =
        await import("../services/build-claim.js");
      const claimed = await claimProjectBuildStart(
        input.projectId,
        ctx.user.id,
      );
      if (!claimed) {
        if (newlyCharged) {
          const { addCredits } = await import("../db.js");
          await addCredits(
            ctx.user.id,
            BUILD_CREDIT_COST,
            "build_refund",
            `Approval resume claim refund for project ${input.projectId}`,
            `approval-resume-claim-refund-${input.projectId}-${Date.now()}`,
          );
          await updateProjectCreditsReserved(input.projectId, 0);
        }
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "The build is already resuming or no longer awaiting approval.",
        });
      }

      const createdAt = new Date().toISOString();
      const promptIntent = project.promptIntent;
      if (!promptIntent) {
        await releaseProjectBuildClaim(
          input.projectId,
          ctx.user.id,
          "paused",
          project.pauseReason,
        );
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "The original resolved build intent is unavailable, so AppForge will not reinterpret the prompt during resume.",
        });
      }

      try {
        await appendBuildEvent(input.projectId, "build_resume", {
          message: retryPlanning
            ? "Retrying research and planning from the saved prompt. Generation still requires approval."
            : "Resuming the saved build with its existing approved decisions.",
        });
        const { enqueueBuild } = await import("../services/build-queue.js");
        await enqueueBuild({
          projectId: input.projectId,
          userId: ctx.user.id,
          description: contract.originalPrompt,
          techStack: contract.selectedTechnologyStack,
          locale: project.locale || "en",
          buildCapabilities:
            (project.buildCapabilities as BuildCapabilityId[] | null) ?? [],
          promptIntent,
          productContract: contract,
          createdAt,
          reservationCharged,
        });
      } catch (error) {
        await releaseProjectBuildClaim(
          input.projectId,
          ctx.user.id,
          "paused",
          project.pauseReason,
        );
        if (newlyCharged) {
          const { addCredits } = await import("../db.js");
          await addCredits(
            ctx.user.id,
            BUILD_CREDIT_COST,
            "build_refund",
            `Approval resume enqueue refund for project ${input.projectId}`,
            `approval-resume-enqueue-refund-${input.projectId}-${createdAt}`,
          ).catch(() => undefined);
          await updateProjectCreditsReserved(input.projectId, 0).catch(
            () => undefined,
          );
        }
        const message =
          error instanceof Error ? error.message : "Unable to resume build";
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
      }

      return {
        success: true,
        status: "running" as const,
        buildStage: "researching" as const,
        revisingPlan,
      };
    }),

  evidence: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const evidence = await getProjectEvidenceBundle(input.id);
      if (!evidence) throw new TRPCError({ code: "NOT_FOUND" });
      return evidence;
    }),

  tierStatus: protectedProcedure.query(async ({ ctx }) => {
    const subscriptionTier = await getUserTier(ctx.user.id);
    const subscriptionPaid = await isUserPro(ctx.user.id);
    const buildsThisMonth = await countBuildsThisMonth(ctx.user.id);
    const credits = await ensureUserCredits(ctx.user.id);
    const unlimited = !!credits.unlimited || credits.tier === "lifetime";
    // Lifetime/owner entitlement is authoritative over the Stripe tier. This
    // prevents the owner from being presented as "free" or sent to checkout.
    const tier = unlimited ? "lifetime" : subscriptionTier;
    const isPaid = unlimited || subscriptionPaid;
    const limit = unlimited ? null : getTierBuildLimit(subscriptionTier);
    return {
      tier,
      isPaid,
      buildsThisMonth,
      limit,
      remaining:
        unlimited || limit === null
          ? null
          : Math.max(0, limit - buildsThisMonth),
      credits: credits.balance,
      unlimited,
    };
  }),

  deploy: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        destination: z
          .enum(["vercel", "netlify", "fly", "preview", "zip", "github-pages"])
          .default("preview"),
        vercelAuthorization: z
          .object({
            token: z.string().min(1).max(512),
            teamId: z
              .string()
              .regex(/^team_[A-Za-z0-9]+$/)
              .optional(),
          })
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      // ZIP is a customer source backup, not a production deployment.
      // Make saved edits recoverable even if validation is pending or failed.
      // Keep deployment and live-preview certification below this early return.
      if (input.destination === "zip") {
        const workingFiles = await getEditableProjectFiles(input.id);
        if (Object.keys(workingFiles).length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "No saved source files are available to download.",
          });
        }
        const { isSafeTemplatePath, isSafeTemplateContent } =
          await import("./templateFactory.js");
        if (
          Object.entries(workingFiles).some(
            ([path, content]) =>
              !isSafeTemplatePath(path) || !isSafeTemplateContent(content),
          )
        ) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
              "The saved source includes a sensitive path or credential. Remove the secret before downloading source.",
          });
        }
        const { zipFiles } = await import("../services/deployer.js");
        const { base64, filename } = await zipFiles(
          project.title || "appforge-app",
          workingFiles,
        );
        return {
          deployUrl: null as string | null,
          destination: "zip" as const,
          base64,
          filename,
          sourceStatus: "latest-saved-working-source" as const,
          productionCertified: false as const,
        };
      }

      const deployableStatuses = new Set([
        "validated",
        "production-certified",
        "paused",
        "failed",
      ]);
      if (!project.status || !deployableStatuses.has(project.status)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Project not ready for deployment (still building or cancelled)",
        });
      }

      const { getCurrentArtifact } = await import("../db.js");
      const artifact = await getCurrentArtifact(input.id);
      if (!artifact) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "No validated current artifact is available. Working/partial files cannot be deployed or exported.",
        });
      }
      const files = artifact.files;

      const {
        assertArtifactMatchesWorkingFiles,
        deployProject,
        listDeployDestinations,
      } = await import("../services/deployer.js");
      assertArtifactMatchesWorkingFiles({
        workingFiles: await getEditableProjectFiles(input.id),
        validatedFiles: files,
      });
      const { validateProductContract } =
        await import("../lib/productContract.js");
      const { getStackAdapter } = await import("../lib/stackAdapters.js");
      const productContract = validateProductContract(project.productContract);
      const stackAdapter = getStackAdapter(
        productContract.selectedTechnologyStack,
      );

      // Generated source may be downloaded independently, but an executable
      // preview/deployment requires proof from the same factory gate used by
      // worker certification and the customer Engineering Verification Record.
      const productionDestination =
        input.destination === "vercel" ||
        input.destination === "netlify" ||
        input.destination === "fly" ||
        input.destination === "github-pages";

      const { assessFactoryExecution, isExecutionReadyForDeployment } =
        await import("../lib/factoryExecutionGate.js");
      const execution = assessFactoryExecution(
        artifact.validationResult,
        productionDestination
          ? { files, techStack: stackAdapter.id }
          : undefined,
      );
      if (
        !isExecutionReadyForDeployment(stackAdapter.generationMode, execution)
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "A real project preview/deployment requires successful native execution validation. " +
            execution.reason +
            " Download the saved source, complete platform verification, and retry.",
        });
      }

      let requirementManifest = artifact.requirementManifest;
      if (productionDestination) {
        const { assertMustHaveRequirementsResolved } =
          await import("../lib/requirementManifest.js");
        requirementManifest =
          assertMustHaveRequirementsResolved(requirementManifest);
      }
      if (
        stackAdapter.generationMode === "structural" &&
        productionDestination
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `This project uses structural-only stack ${stackAdapter.id}. Export or preview the source until its native runtime is verified.`,
        });
      }

      // Previews use the actual configured AppForge host, never a retired
      // provider address. deployProject validates and requires a real origin.
      const origin = process.env.APP_URL || process.env.PUBLIC_APP_URL;

      try {
        const result = await deployProject({
          destination: input.destination,
          projectName: project.title || "appforge-app",
          files,
          projectId: input.id,
          previewBaseUrl: origin,
          techStack: stackAdapter.id,
          productContract,
          productPlan: project.productPlan ?? undefined,
          validationResult: artifact.validationResult,
          vercelAuthorization:
            input.destination === "vercel"
              ? input.vercelAuthorization
              : undefined,
        });

        const {
          detectRequiredEnvVars,
          runPostDeploySmokeTest,
          runBillingRouteSmokeTest,
          verifyDeployedBilling,
          assessProductionDeploymentEvidence,
          verifyGeneratedPreview,
        } = await import("../services/deployHealth.js");
        const { scanProjectReadiness, revenueGoLiveSteps, detectIncomeIntent } =
          await import("../lib/revenueReadiness.js");
        const { databaseSetupGuide, hasBillingMigration } =
          await import("../services/databaseProvision.js");
        const { normalizeCapabilities } =
          await import("../lib/buildCapabilities.js");
        const requiredEnv = detectRequiredEnvVars(files);
        const caps = normalizeCapabilities(project.buildCapabilities ?? []);
        const readiness = scanProjectReadiness(files, {
          incomeIntent:
            detectIncomeIntent(project.description ?? "") ||
            caps.includes("fintech"),
        });
        // Preview verification has its own snapshot-aware runtime probe.
        // A legitimate 307 sandbox redirect is not a failed production deploy.
        const smoke =
          result.url && input.destination !== "preview"
            ? await runPostDeploySmokeTest(result.url)
            : null;
        const previewEvidence =
          input.destination === "preview" && result.url
            ? await verifyGeneratedPreview({
                url: result.url,
                snapshotId: artifact.snapshotId,
                artifactVersion: artifact.version,
                artifactSha256: artifact.integrity.sha256,
              })
            : null;
        if (input.destination === "preview" && !previewEvidence?.ok) {
          throw new Error(
            `Preview identity/runtime verification failed: ${previewEvidence?.message ?? "No preview evidence"}`,
          );
        }
        if (previewEvidence?.ok && result.url) {
          const { watchProject } = await import("../agents/selfHealing.js");
          watchProject(input.id, ctx.user.id, result.url);
        }
        const productionDestination =
          input.destination === "vercel" ||
          input.destination === "netlify" ||
          input.destination === "fly";
        if (productionDestination && (!smoke || !smoke.ok)) {
          const status = smoke?.root.statusCode ?? "unreachable";
          throw new Error(
            `Production deployment failed live verification (HTTP ${status}) at ${result.url ?? "unknown URL"}`,
          );
        }

        const billingSmoke =
          productionDestination && result.url && readiness.stripeDetected
            ? await runBillingRouteSmokeTest(result.url)
            : null;
        const billingConnection =
          productionDestination && result.url && readiness.stripeDetected
            ? await verifyDeployedBilling(result.url)
            : null;
        const verification = assessProductionDeploymentEvidence({
          hostingSmokePassed: productionDestination && !!smoke?.ok,
          stripeDetected: readiness.stripeDetected,
          billingRoutesPassed: billingSmoke?.ok,
          billingConnected: billingConnection?.ok,
        });
        const dbGuide = databaseSetupGuide(project.techStack ?? "next-node", {
          projectName: project.title ?? undefined,
          hasBillingSchema: hasBillingMigration(files),
        });

        if (productionDestination && requirementManifest && result.url) {
          const { markRequirementDeployment } =
            await import("../lib/requirementManifest.js");
          const { persistRequirementDeploymentEvidence } =
            await import("../db.js");
          requirementManifest = markRequirementDeployment(requirementManifest, {
            destination: input.destination,
            url: result.url,
            verified: verification.productionVerified,
          });
          await persistRequirementDeploymentEvidence(
            input.id,
            requirementManifest,
          );
        }

        await db
          .update(schema.projects)
          .set(
            project.status === "production-certified" &&
              input.destination === "preview"
              ? {
                  buildStage: "previewing",
                  updatedAt: new Date(),
                }
              : {
                  status: "validated",
                  buildStage:
                    input.destination === "preview"
                      ? "previewing"
                      : "production-candidate",
                  outputMaturity:
                    stackAdapter.generationMode === "structural"
                      ? "structural"
                      : verification.productionVerified
                        ? "verified"
                        : "runnable",
                  updatedAt: new Date(),
                },
          )
          .where(eq(schema.projects.id, input.id));

        // A preview is useful, but is not a hosted production deployment.
        // Do not inflate real deployment totals or report a preview as live.
        if (productionDestination) {
          const { recordDeploy } = await import("../db/buildStats.js");
          await recordDeploy(ctx.user.id);
        }
        await recordProjectEvidence({
          projectId: input.id,
          kind:
            input.destination === "preview" || productionDestination
              ? "deployment"
              : "validation",
          artifactVersion: artifact.version,
          payload: {
            success: true,
            destination: result.destination,
            previewVerified: previewEvidence?.ok === true,
            productionVerified: verification.productionVerified,
            hostingVerified: verification.hostingVerified,
            billingVerified: verification.billingVerified,
            previewOnly: input.destination === "preview",
            liveUrl: productionDestination ? (result.url ?? null) : null,
            previewUrl:
              input.destination === "preview" ? (result.url ?? null) : null,
            snapshotId: artifact.snapshotId,
            artifactSha256: artifact.integrity.sha256,
            smokeTest: smoke,
            billingSmokeTest: billingSmoke,
            billingConnection,
            requirementManifest,
            note: result.note ?? null,
          },
        });

        const deployGuide = [
          "Set environment variables on your host (DATABASE_URL, API keys).",
          ...requiredEnv.map((k) => `Configure ${k} on your host.`),
          ...(readiness.stripeDetected || hasBillingMigration(files)
            ? dbGuide.steps
            : ["Run database migrations if your stack uses a DB."]),
          ...(readiness.stripeDetected
            ? revenueGoLiveSteps(result.url)
            : ["Configure Stripe/webhooks if billing is included."]),
          "Review REVIEW.md for known issues from the AI pipeline.",
          ...(productionDestination &&
          readiness.stripeDetected &&
          !verification.productionVerified
            ? [
                "Hosting may be live, but billing is NOT verified. Configure Stripe keys and webhooks with your hosting provider, then complete live billing verification before selling subscriptions.",
              ]
            : []),
          ...(smoke && !smoke.ok
            ? [
                `Post-deploy smoke test warning: HTTP ${smoke.root.statusCode ?? "error"} at ${result.url}`,
              ]
            : smoke?.ok
              ? ["Post-deploy smoke test passed."]
              : []),
          ...(billingSmoke && !billingSmoke.ok
            ? [
                `Billing route smoke: some routes returned 404 — check ${billingSmoke.routes
                  .filter((r) => !r.ok)
                  .map((r) => r.path)
                  .join(", ")}`,
              ]
            : billingSmoke?.ok
              ? ["Billing routes reachable (checkout/webhook/pricing)."]
              : []),
        ];

        return {
          deployUrl: result.url,
          destination: result.destination,
          snapshotId: artifact.snapshotId,
          artifactVersion: artifact.version,
          artifactSha256: artifact.integrity.sha256,
          note: result.note,
          deployGuide,
          smokeTest: smoke,
          billingSmokeTest: billingSmoke,
          billingConnection,
          productionVerified: verification.productionVerified,
          hostingVerified: verification.hostingVerified,
          databaseSetup: dbGuide,
          options: filterDeployOptionsForStack(
            stackAdapter.id,
            listDeployDestinations(),
          ),
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Deploy failed";
        await recordProjectEvidence({
          projectId: input.id,
          kind: "deployment",
          artifactVersion: artifact.version,
          payload: {
            success: false,
            destination: input.destination,
            snapshotId: artifact.snapshotId,
            artifactSha256: artifact.integrity.sha256,
            error: message,
          },
        }).catch(() => undefined);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
      }
    }),

  deployOptions: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }).optional())
    .query(async ({ ctx, input }) => {
      const { listDeployDestinations } =
        await import("../services/deployer.js");
      if (!input) return listDeployDestinations();
      const project = await getProjectById(input.id);
      if (!project)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Project not found",
        });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      return filterDeployOptionsForStack(
        project.techStack,
        listDeployDestinations(),
      );
    }),

  download: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });

      // A source backup must reflect the latest saved editable revision, even
      // when newer customer edits have not passed production validation.
      // Downloading source does not certify the build or deploy its output.
      const files = await getEditableProjectFiles(input.id);
      if (Object.keys(files).length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "No saved source files are available to download.",
        });
      }
      const { isSafeTemplatePath, isSafeTemplateContent } =
        await import("./templateFactory.js");
      if (
        Object.entries(files).some(
          ([path, content]) =>
            !isSafeTemplatePath(path) || !isSafeTemplateContent(content),
        )
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "The saved source includes a sensitive path or credential. Remove the secret before downloading source.",
        });
      }
      const { zipFiles } = await import("../services/deployer.js");
      const { base64, filename } = await zipFiles(
        project.title || "appforge-app",
        files,
      );
      return {
        base64,
        filename,
        sourceStatus: "latest-saved-working-source" as const,
        productionCertified: false as const,
      };
    }),

  // ── Senior Dev Agent: Create Task ──
  seniorDev: protectedProcedure
    .input(
      z.object({
        projectId: z.number().int().positive(),
        request: z.string().min(5).max(5000),
        mode: z.enum(["collaborative", "autonomous"]).default("collaborative"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project) throw new TRPCError({ code: "NOT_FOUND" });
      if (project.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });

      const seniorCredits = await ensureUserCredits(ctx.user.id);
      const seniorUnlimited =
        !!seniorCredits.unlimited || seniorCredits.tier === "lifetime";
      if (!seniorUnlimited && seniorCredits.balance < SENIOR_DEV_CREDIT_COST) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `credits_exhausted: Out of credits (${seniorCredits.balance}/${SENIOR_DEV_CREDIT_COST}). Subscribe or buy extra credits to use the Senior Dev Agent.`,
        });
      }

      const taskId = await createSeniorDevTask({
        projectId: input.projectId,
        userId: ctx.user.id,
        request: input.request,
        mode: input.mode,
      });

      return { taskId, status: "planning" };
    }),

  // ── Senior Dev Agent: Approve Plan ──
  seniorDevApprove: protectedProcedure
    .input(z.object({ taskId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const task = await getSeniorDevTaskById(input.taskId);
      if (!task) throw new TRPCError({ code: "NOT_FOUND" });
      if (task.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      if (task.status !== "awaiting_approval") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Task not awaiting approval",
        });
      }

      await updateSeniorDevTask(input.taskId, {
        planApproved: true,
        status: "executing",
      });
      return { success: true, status: "executing" };
    }),

  // ── Senior Dev Agent: Get Task ──
  seniorDevTask: protectedProcedure
    .input(z.object({ taskId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const task = await getSeniorDevTaskById(input.taskId);
      if (!task) throw new TRPCError({ code: "NOT_FOUND" });
      if (task.userId !== ctx.user.id)
        throw new TRPCError({ code: "FORBIDDEN" });
      return task;
    }),

  /** List all build snapshots for a project (version history) */
  snapshots: protectedProcedure
    .input(z.object({ projectId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const { getSnapshotsByProject } = await import("../db.js");
      const project = await getProjectById(input.projectId);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      }
      return getSnapshotsByProject(input.projectId);
    }),

  /** Recovery status and safe action for a project failure mode. */
  recoverInterruptedBuild: protectedProcedure
    .input(z.object({ projectId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      }
      const { recoverFailedQueuedBuild } =
        await import("../services/build-queue.js");
      return recoverFailedQueuedBuild(input.projectId, ctx.user.id);
    }),

  recoveryStatus: protectedProcedure
    .input(
      z.object({
        projectId: z.number().int().positive(),
        failureKind: recoveryFailureKindEnum.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      }
      const { getLatestKnownGoodCheckpoint, recoveryGuidance } =
        await import("../services/recovery.js");
      const [latest, production] = await Promise.all([
        getLatestKnownGoodCheckpoint(input.projectId),
        getLatestKnownGoodCheckpoint(input.projectId, {
          productionOnly: true,
        }),
      ]);
      return {
        projectId: input.projectId,
        projectStatus: project.status,
        pauseReason: project.pauseReason ?? null,
        latestKnownGood: latest ?? null,
        latestProductionVerified: production ?? null,
        guidance: input.failureKind
          ? recoveryGuidance(input.failureKind)
          : null,
      };
    }),

  /** Restore the newest known-good checkpoint through atomic snapshot activation. */
  rollbackLatestKnownGood: protectedProcedure
    .input(
      z.object({
        projectId: z.number().int().positive(),
        productionOnly: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.projectId);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      }
      const { getLatestKnownGoodCheckpoint } =
        await import("../services/recovery.js");
      const { markSnapshotAsCurrent } = await import("../db.js");
      const checkpoint = await getLatestKnownGoodCheckpoint(input.projectId, {
        productionOnly: input.productionOnly,
      });
      if (!checkpoint) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: input.productionOnly
            ? "No production-verified recovery checkpoint is available"
            : "No known-good recovery checkpoint is available",
        });
      }
      await markSnapshotAsCurrent(checkpoint.snapshotId, input.projectId);
      return {
        success: true,
        snapshotId: checkpoint.snapshotId,
        artifactVersion: checkpoint.artifactVersion,
        artifactSha256: checkpoint.artifactSha256,
        deploymentVersion: checkpoint.deploymentVersion,
        liveUrl: checkpoint.liveUrl,
        source: checkpoint.source,
      };
    }),

  /** Rollback to a specific snapshot version */
  rollback: protectedProcedure
    .input(
      z.object({
        projectId: z.number().int().positive(),
        snapshotId: z.number().int().positive(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { getSnapshotById, markSnapshotAsCurrent } =
        await import("../db.js");
      const project = await getProjectById(input.projectId);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
      }
      const snapshot = await getSnapshotById(input.snapshotId);
      if (!snapshot || snapshot.projectId !== input.projectId) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Snapshot not found",
        });
      }
      await markSnapshotAsCurrent(input.snapshotId, input.projectId);
      return {
        success: true,
        version: snapshot.version,
        label: snapshot.label,
      };
    }),

  getFiles: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { getEditableProjectFiles } = await import("../db.js");
      return getEditableProjectFiles(input.id);
    }),

  updateFile: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        path: z.string().min(1).max(500),
        content: z.string().max(500_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { commitValidatedProjectFileEdit } =
        await import("../services/projectFileEdits.js");
      const saved = await commitValidatedProjectFileEdit({
        project,
        userId: ctx.user.id,
        path: input.path,
        content: input.content,
        label: "Saved code editor file: " + input.path,
        allowCreate: true,
      });
      return { ok: true, path: saved.path, version: saved.version };
    }),

  validateFile: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        path: z.string().min(1).max(500),
        content: z.string().max(500_000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { getEditableProjectFiles } = await import("../db.js");
      const { validateSingleFile } =
        await import("../lib/validateSingleFile.js");
      const files = await getEditableProjectFiles(input.id);
      const content = input.content ?? files[input.path] ?? "";
      return validateSingleFile(input.path, content, files);
    }),

  requiredEnvVars: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { getProjectFiles } = await import("../db.js");
      const { detectRequiredEnvVars } =
        await import("../services/deployHealth.js");
      const files = await getProjectFiles(input.id);
      return detectRequiredEnvVars(files);
    }),

  revenueReadiness: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { getProjectFiles } = await import("../db.js");
      const {
        scanProjectReadiness,
        revenueGoLiveSteps,
        detectIncomeIntent,
        PLATFORM_INCOME_GAPS,
      } = await import("../lib/revenueReadiness.js");
      const { databaseSetupGuide, hasBillingMigration } =
        await import("../services/databaseProvision.js");
      const { normalizeCapabilities } =
        await import("../lib/buildCapabilities.js");
      const files = await getProjectFiles(input.id);
      const caps = normalizeCapabilities(project.buildCapabilities ?? []);
      const scan = scanProjectReadiness(files, {
        incomeIntent:
          detectIncomeIntent(project.description ?? "") ||
          caps.includes("fintech"),
      });
      return {
        ...scan,
        platformGaps: PLATFORM_INCOME_GAPS,
        goLiveSteps: revenueGoLiveSteps(null),
        databaseSetup: databaseSetupGuide(project.techStack ?? "next-node", {
          projectName: project.title ?? undefined,
          hasBillingSchema: hasBillingMigration(files),
        }),
        billingGoldenPath: (
          await import("../services/billingE2eValidator.js")
        ).validateBillingGoldenPath(files),
      };
    }),

  databaseSetup: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { getProjectFiles } = await import("../db.js");
      const { databaseSetupGuide, hasBillingMigration } =
        await import("../services/databaseProvision.js");
      const files = await getProjectFiles(input.id);
      return databaseSetupGuide(project.techStack ?? "next-node", {
        projectName: project.title ?? undefined,
        hasBillingSchema: hasBillingMigration(files),
      });
    }),

  deployHealth: protectedProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        url: z.string().url(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await getProjectById(input.id);
      if (!project || project.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { probeDeployUrl } = await import("../services/deployHealth.js");
      return probeDeployUrl(input.url);
    }),
});
