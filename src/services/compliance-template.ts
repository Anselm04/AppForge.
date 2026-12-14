import type { RequirementManifest } from "../lib/requirementManifest.js";

const ASSURANCE_PATH = "compliance/APPFORGE_ASSURANCE.md";

/** Attach the same review record across stacks without adding runtime dependencies. */
export function injectComplianceScaffolding(
  generatedFiles: Record<string, string>,
  applicability: NonNullable<RequirementManifest["assuranceApplicability"]>,
): void {
  const decisions = [
    ["Operator responsibilities", applicability.operatorResponsibilities],
    ["Deployment markets", applicability.deploymentMarkets],
    ["User ages", applicability.userAges],
    ["Physical and regulated use", applicability.physicalAndRegulatedUse],
    ["Baseline security", applicability.baselineSecurity],
    ["Supply chain and release", applicability.supplyChainAndRelease],
    ["Privacy and data rights", applicability.privacyAndDataRights],
    ["Accessibility", applicability.accessibility],
    ["Payments and consumer rights", applicability.paymentsAndConsumerRights],
    ["AI transparency and oversight", applicability.aiTransparencyAndOversight],
  ] as const;
  generatedFiles[ASSURANCE_PATH] = [
    "# AppForge safeguard review",
    "",
    `Policy version: ${applicability.policyVersion}`,
    "",
    "This record tracks applicability. Implementation, testing, independent verification, and release authorization require separate evidence.",
    "",
    "## Safeguards and open questions",
    "",
    ...decisions.map(
      ([title, decision]) =>
        `- ${title} (${decision.status}). ${decision.rationale}`,
    ),
    "",
    "The product contract records the intended use and users. Confirm its facts against the deployed behavior and the operator's obligations before issuing notices or making compliance claims.",
    "",
  ].join("\n");
}
