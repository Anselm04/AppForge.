import { GENERATED_PRODUCT_ASSURANCE_POLICY } from "./requirementManifest.js";
import { runnerSourceSha256 } from "./runnerSourceDigest.js";

/**
 * Single authority for generated-product execution evidence.
 *
 * A code scaffold, Python syntax check or completed LLM response cannot
 * establish that an exported application independently builds and runs.
 * This gate is shared by the worker's certification and customer evidence.
 */
export type FactoryExecutionEvidence = {
  passed?: unknown;
  stage?: unknown;
  errors?: unknown;
  sourceBinding?: {
    sha256?: unknown;
    techStack?: unknown;
    policyVersion?: unknown;
  };
};

export type FactoryExecutionDecision = {
  state: "executed" | "failed" | "source_only";
  verified: boolean;
  reason: string;
  stage: string;
};

export function assessFactoryExecution(
  value: unknown,
  artifact?: { files: Record<string, string>; techStack: string },
): FactoryExecutionDecision {
  const evidence =
    value !== null && typeof value === "object"
      ? (value as FactoryExecutionEvidence)
      : null;
  const stage = typeof evidence?.stage === "string" ? evidence.stage : "";
  if (evidence?.passed === false) {
    const errors = Array.isArray(evidence.errors)
      ? evidence.errors.filter(
          (error): error is string => typeof error === "string",
        )
      : [];
    return {
      state: "failed",
      verified: false,
      stage,
      reason:
        errors[0] ||
        "Executable project validation failed; inspect the validation logs.",
    };
  }

  // "runtime" is only produced after a local build and startup; isolated
  // and Docker stages are produced by their separate execution validators.
  // Do not accept arbitrary strings or mere successful source parsing.
  const executableStage =
    stage === "runtime" ||
    stage === "docker_node" ||
    stage === "isolated_runtime";

  if (evidence?.passed === true && executableStage) {
    if (artifact && !matchesValidationSource(value, artifact)) {
      return {
        state: "source_only",
        verified: false,
        stage,
        reason:
          "Execution evidence does not identify this exact source and stack under the current policy. Revalidate the artifact before deployment.",
      };
    }
    return {
      state: "executed",
      verified: true,
      stage,
      reason: "Execution-grade validation evidence was recorded.",
    };
  }

  return {
    state: "source_only",
    verified: false,
    stage,
    reason:
      "Source was generated, but independent compilation and runtime behavior have not been verified for this artifact.",
  };
}

/** A successful build may update the dependency lock. Match the resulting bytes. */
export function matchesValidationSource(
  value: unknown,
  artifact: { files: Record<string, string>; techStack: string },
): boolean {
  if (value === null || typeof value !== "object") return false;
  const evidence = value as FactoryExecutionEvidence;
  const binding = evidence.sourceBinding;
  return (
    evidence.passed === true &&
    binding?.policyVersion === GENERATED_PRODUCT_ASSURANCE_POLICY &&
    binding?.techStack === artifact.techStack &&
    binding.sha256 === runnerSourceSha256(artifact.files)
  );
}

/** Keep deployment admission consistent without narrowing the adapter's type. */
export function isExecutionReadyForDeployment(
  generationMode: "runnable" | "structural",
  result: FactoryExecutionDecision,
): boolean {
  return generationMode === "runnable" && result.verified;
}
