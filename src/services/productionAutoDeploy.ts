import { assertCurrentBuildLease } from "./buildExecutionLease.js";
import { createHash } from "node:crypto";
import { logger } from "../_core/logger.js";
import { verifyGeneratedAppInBrowser } from "./browserVerification.js";
import { deployProject } from "./deployer.js";
import {
  probeDeployUrl,
  runPostDeploySmokeTest,
  verifyDeployedBilling,
  verifyGeneratedPreview,
} from "./deployHealth.js";
import type { BuildStage } from "../lib/buildStatus.js";
import {
  validateProductContract,
  type ProductContract,
} from "../lib/productContract.js";
import { getStackAdapter } from "../lib/stackAdapters.js";
import {
  productionPlanForStack,
  type ProductionVerification,
} from "../lib/stackDeployment.js";
import {
  assertArtifactIntegrity,
  type ArtifactIntegrity,
} from "../lib/artifactIntegrity.js";
import {
  scanProjectFiles,
  validateGeneratedSecurityPosture,
} from "./projectSecurityScanner.js";
import {
  assertDeploymentSourceReady,
  createDeploymentAuditRecord,
  createProductionDeploymentManifest,
  type DeploymentAuditRecord,
  type ProductionDeploymentManifest,
  type TrustedProductionDestination,
} from "../lib/deploymentImplementation.js";

export type ProductionCertification = {
  previewUrl: string;
  previewVerified: true;
  liveUrl: string;
  /** Customer-owned destination this certification was produced for. */
  destination: TrustedProductionDestination;
  snapshotId?: number;
  artifactVersion?: number;
  persistedArtifactSha256?: string;
  artifactSha256: string;
  httpVerified: true;
  securityVerified: true;
  operationalVerified: true;
  assetsVerified: number;
  /** true for UI stacks (Chromium render); false for HTTP services. */
  browserVerified: boolean;
  verification: ProductionVerification;
  healthPathsVerified: string[];
  deploymentVersion: 2;
  deploymentManifestSha256: string;
  deploymentAudit: DeploymentAuditRecord;
};

export function generatedArtifactSha256(files: Record<string, string>): string {
  const canonical = Object.keys(files)
    .filter(
      (path) =>
        path !== "Dockerfile" &&
        path !== "public/.well-known/appforge-build.json" &&
        path !== "appforge.production.json",
    )
    .sort()
    .map((path) => `${path}\0${files[path]}\0`)
    .join("");
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Package a validated artifact for production with the stack adapter's own
 * Dockerfile (static output via nginx, Next.js server, Node service, or the
 * Playwright image for browser automation) and the build identity file.
 * Structural-only stacks have no production packaging and throw.
 */
export function prepareProductionFiles(
  files: Record<string, string>,
  techStack: string,
  productContract?: ProductContract,
  artifactVersion?: number,
  destination: TrustedProductionDestination = "vercel",
): Record<string, string> {
  const plan = productionPlanForStack(techStack, files);
  const prepared = { ...files };
  const artifactSha256 = generatedArtifactSha256(files);
  prepared[plan.identityFile] = JSON.stringify({
    artifactSha256,
  });
  if (productContract) {
    prepared["appforge.production.json"] = JSON.stringify(
      createProductionDeploymentManifest({
        files,
        productContract,
        destination,
        artifactSha256,
        artifactVersion,
      }),
      null,
      2,
    );
  }
  if (!prepared["Dockerfile"]) {
    prepared["Dockerfile"] = plan.dockerfile;
  }
  return prepared;
}

/**
 * AppForge never deploys customer products with shared platform hosting
 * credentials. A production destination therefore needs that customer's own
 * provider authorization; anything else fails closed with an actionable error
 * instead of falling back to a platform account.
 */
export function assertCustomerDeployAuthorized(input: {
  destination: TrustedProductionDestination;
  vercelAuthorization?: { token: string; teamId?: string };
}): void {
  if (input.destination === "vercel") {
    if (!input.vercelAuthorization?.token?.trim()) {
      throw new Error(
        "Production deployment requires the customer's own Vercel authorization. AppForge never deploys customer products with shared platform hosting credentials: connect the customer's Vercel account, or export the project and deploy it with their own account.",
      );
    }
    return;
  }
  throw new Error(
    `Production destination ${input.destination} has no customer-owned deployment implementation. Export the project and deploy it with the customer's own provider account.`,
  );
}

export function requireVerifiedLiveUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Production deployment returned an invalid live URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Production deployment must return an HTTPS live URL");
  }
  // This URL is subsequently contacted by the service. Never probe a URL
  // carrying credentials or targeting loopback, internal DNS, or IP literals.
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    parsed.username ||
    parsed.password ||
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.includes(":") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(hostname)
  ) {
    throw new Error("Production deployment returned an unsafe live URL");
  }
  return parsed.toString();
}

export async function deployValidatedProject(opts: {
  projectId: number;
  projectName: string;
  files: Record<string, string>;
  productContract: ProductContract;
  validationResult?: unknown;
  snapshot?: {
    id: number;
    version: number;
    integrity: ArtifactIntegrity;
  };
  onStage?: (stage: BuildStage) => Promise<void> | void;
  /**
   * Customer-owned production destination. AppForge never deploys customer
   * products with shared platform hosting credentials, so a destination that
   * needs a provider account also needs that customer's own authorization.
   */
  destination?: TrustedProductionDestination;
  vercelAuthorization?: { token: string; teamId?: string };
}): Promise<ProductionCertification> {
  const contract = validateProductContract(opts.productContract);
  const destination: TrustedProductionDestination = opts.destination ?? "vercel";
  if (opts.snapshot) {
    assertArtifactIntegrity({
      files: opts.files,
      integrity: opts.snapshot.integrity,
      projectId: opts.projectId,
      artifactVersion: opts.snapshot.version,
      requiredState: "final",
    });
  }
  const stackAdapter = getStackAdapter(contract.selectedTechnologyStack);
  const securityScan = scanProjectFiles(opts.files);
  const securityPosture = validateGeneratedSecurityPosture(
    opts.files,
    stackAdapter.id,
    contract,
  );
  const blockingSecurityFindings = [
    ...securityScan.findings.filter(
      (finding) =>
        finding.severity === "critical" || finding.severity === "high",
    ),
    ...securityPosture,
  ];
  const { recordProjectEvidence } = await import("../db.js");
  await recordProjectEvidence({
    projectId: opts.projectId,
    kind: "security",
    artifactVersion: opts.snapshot?.version ?? null,
    payload: {
      phase: "pre_deploy",
      passed: blockingSecurityFindings.length === 0,
      scanFindings: securityScan.findings,
      postureFindings: securityPosture,
      blockingFindings: blockingSecurityFindings,
      snapshotId: opts.snapshot?.id ?? null,
      artifactSha256: opts.snapshot?.integrity.sha256 ?? null,
    },
  }).catch((error) => {
    logger.warn(
      { error, projectId: opts.projectId },
      "project_security_evidence_persist_failed",
    );
  });
  if (blockingSecurityFindings.length > 0) {
    throw new Error(
      "Production deployment blocked by generated-project security findings: " +
        blockingSecurityFindings
          .slice(0, 10)
          .map(
            (finding) => `${finding.ruleId} at ${finding.path}:${finding.line}`,
          )
          .join(", "),
    );
  }

  // Defense in depth: this low-level deployment service must also reject
  // source-only or failed validation, irrespective of its caller.
  const { assessFactoryExecution } =
    await import("../lib/factoryExecutionGate.js");
  const execution = assessFactoryExecution(opts.validationResult, {
    files: opts.files,
    techStack: stackAdapter.id,
  });
  if (!execution.verified) {
    throw new Error(
      "Verified native execution is required before production deployment: " +
        execution.reason,
    );
  }

  assertDeploymentSourceReady({
    files: opts.files,
    productContract: contract,
    destination,
  });

  if (stackAdapter.generationMode === "structural") {
    throw new Error(
      `Structural-only stack ${stackAdapter.id} cannot be production-certified until its native runtime is verified`,
    );
  }
  if (
    contract.deploymentRequirements.length === 0 ||
    contract.runtimeRequirements.length === 0
  ) {
    throw new Error(
      "Canonical product contract is missing deployment/runtime requirements",
    );
  }
  assertCustomerDeployAuthorized({
    destination,
    vercelAuthorization: opts.vercelAuthorization,
  });

  const plan = productionPlanForStack(stackAdapter.id, opts.files);
  const artifactSha256 = generatedArtifactSha256(opts.files);
  const files = prepareProductionFiles(
    opts.files,
    stackAdapter.id,
    contract,
    opts.snapshot?.version,
    destination,
  );
  const deploymentManifest = JSON.parse(
    files["appforge.production.json"] ?? "{}",
  ) as ProductionDeploymentManifest;
  const deploymentManifestSha256 = createHash("sha256")
    .update(files["appforge.production.json"] ?? "")
    .digest("hex");
  await opts.onStage?.("previewing");
  const preview = await deployProject({
    destination: "preview",
    projectName: opts.projectName,
    files,
    projectId: opts.projectId,
    techStack: stackAdapter.id,
    productContract: contract,
  });
  if (!opts.snapshot) {
    throw new Error("Preview verification requires a persisted snapshot.");
  }
  const previewEvidence = await verifyGeneratedPreview({
    url: preview.url,
    snapshotId: opts.snapshot.id,
    artifactVersion: opts.snapshot.version,
    artifactSha256: opts.snapshot.integrity.sha256,
  });
  if (!previewEvidence.ok) {
    throw new Error(
      `Generated-product preview verification failed: ${previewEvidence.message ?? "identity mismatch"}`,
    );
  }
  await recordProjectEvidence({
    projectId: opts.projectId,
    kind: "deployment",
    artifactVersion: opts.snapshot.version,
    payload: {
      success: true,
      destination: "preview",
      previewVerified: true,
      previewUrl: preview.url,
      snapshotId: opts.snapshot.id,
      artifactVersion: opts.snapshot.version,
      artifactSha256: opts.snapshot.integrity.sha256,
    },
  });

  await opts.onStage?.("deployment");
  await assertCurrentBuildLease();
  const deployed = await deployProject({
    destination,
    projectName: opts.projectName,
    files,
    projectId: opts.projectId,
    techStack: stackAdapter.id,
    productContract: contract,
    vercelAuthorization: opts.vercelAuthorization,
  });

  if (!deployed.url) {
    throw new Error("Production deployment did not return a live URL");
  }

  const liveUrl = requireVerifiedLiveUrl(deployed.url);
  await opts.onStage?.("previewing");
  const identity = await probeDeployUrl(
    new URL(plan.identityPath, liveUrl).toString(),
    15_000,
    true,
  );
  let deployedIdentity: { artifactSha256?: string } = {};
  try {
    deployedIdentity = JSON.parse(identity.body || "{}") as {
      artifactSha256?: string;
    };
  } catch {
    // handled by the exact identity check below
  }
  if (!identity.ok || deployedIdentity.artifactSha256 !== artifactSha256) {
    throw new Error(
      `Production deployment artifact identity verification failed at ${liveUrl}`,
    );
  }
  const monetizationRequired =
    contract.monetizationRequirements.length > 0 ||
    contract.secondaryCapabilities.includes("billing");
  const recordMonetizationVerification = async (): Promise<void> => {
    if (!monetizationRequired) return;
    await opts.onStage?.("monetization");
    const billing = await verifyDeployedBilling(liveUrl);
    await recordProjectEvidence({
      projectId: opts.projectId,
      kind: "monetization",
      artifactVersion: opts.snapshot?.version ?? null,
      payload: {
        verified: billing.ok,
        configured: billing.configured,
        providerVerified: billing.verified,
        state: billing.state ?? "unknown",
        statusCode: billing.statusCode ?? null,
        message: billing.message ?? null,
        snapshotId: opts.snapshot?.id ?? null,
        artifactSha256: opts.snapshot?.integrity.sha256 ?? artifactSha256,
        liveUrl,
      },
    });
  };
  if (plan.verification === "http_health") {
    // HTTP services have no UI to render; they are certified by their
    // runtime-contract liveness/readiness endpoints instead.
    if (plan.healthPaths.length === 0) {
      throw new Error(
        `Stack ${stackAdapter.id} has no health endpoints to verify`,
      );
    }
    for (const healthPath of plan.healthPaths) {
      const health = await probeDeployUrl(
        new URL(healthPath, liveUrl).toString(),
        15_000,
      );
      if (!health.ok) {
        throw new Error(
          `Production deployment failed service health verification at ${healthPath} (HTTP ${health.statusCode ?? "unreachable"}) at ${liveUrl}`,
        );
      }
    }
    await recordMonetizationVerification();
    const deploymentAudit = createDeploymentAuditRecord({
      projectId: opts.projectId,
      manifest: deploymentManifest,
      liveUrl,
    });
    const certification: ProductionCertification = {
      previewUrl: preview.url,
      previewVerified: true,
      liveUrl,
      destination,
      snapshotId: opts.snapshot?.id,
      artifactVersion: opts.snapshot?.version,
      persistedArtifactSha256: opts.snapshot?.integrity.sha256,
      artifactSha256,
      httpVerified: true,
      securityVerified: true,
      operationalVerified: true,
      assetsVerified: 0,
      browserVerified: false,
      verification: plan.verification,
      healthPathsVerified: plan.healthPaths,
      deploymentVersion: 2,
      deploymentManifestSha256,
      deploymentAudit,
    };
    await recordProjectEvidence({
      projectId: opts.projectId,
      kind: "deployment",
      artifactVersion: opts.snapshot?.version ?? null,
      payload: { success: true, destination, ...certification },
    });
    return certification;
  }

  const smoke = await runPostDeploySmokeTest(liveUrl);
  if (!smoke.ok) {
    throw new Error(
      `Production deployment failed live HTTP verification (HTTP ${smoke.root.statusCode ?? "unreachable"}) at ${liveUrl}`,
    );
  }

  await opts.onStage?.("browser-verification");
  const browser = await verifyGeneratedAppInBrowser(liveUrl);
  if (!browser.ok) {
    const runtimeDetail = browser.runtimeErrors[0]
      ? `; ${browser.runtimeErrors[0].slice(0, 240)}`
      : "";
    throw new Error(
      `Production deployment failed real browser verification at ${liveUrl}: ${browser.error ?? "render failed"}${runtimeDetail}`,
    );
  }

  await recordMonetizationVerification();
  const deploymentAudit = createDeploymentAuditRecord({
    projectId: opts.projectId,
    manifest: deploymentManifest,
    liveUrl,
  });
  const certification: ProductionCertification = {
    previewUrl: preview.url,
    previewVerified: true,
    liveUrl,
    destination,
    snapshotId: opts.snapshot?.id,
    artifactVersion: opts.snapshot?.version,
    persistedArtifactSha256: opts.snapshot?.integrity.sha256,
    artifactSha256,
    httpVerified: true,
    securityVerified: true,
    operationalVerified: true,
    assetsVerified: smoke.assets.length,
    browserVerified: true,
    verification: plan.verification,
    healthPathsVerified: [],
    deploymentVersion: 2,
    deploymentManifestSha256,
    deploymentAudit,
  };
  await recordProjectEvidence({
    projectId: opts.projectId,
    kind: "deployment",
    artifactVersion: opts.snapshot?.version ?? null,
    payload: { success: true, destination, ...certification },
  });
  return certification;
}
