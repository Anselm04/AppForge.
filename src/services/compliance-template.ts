import { renderAssuranceRecord } from "../lib/assuranceApplicability.js";
import type { RequirementManifest } from "../lib/requirementManifest.js";

const ASSURANCE_PATH = "compliance/APPFORGE_ASSURANCE.md";

/** Attach the same review record across stacks without adding runtime dependencies. */
export function injectComplianceScaffolding(
  generatedFiles: Record<string, string>,
  applicability: NonNullable<RequirementManifest["assuranceApplicability"]>,
): void {
  generatedFiles[ASSURANCE_PATH] = renderAssuranceRecord(applicability);
}
