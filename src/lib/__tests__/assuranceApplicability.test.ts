import { describe, expect, it } from "vitest";
import {
  assessReleaseAuthorization,
  assuranceRecordMismatch,
  deriveAssuranceApplicability,
  renderAssuranceRecord,
} from "../assuranceApplicability.js";
import { injectComplianceScaffolding } from "../../services/compliance-template.js";
import {
  validateProductContract,
  type ProductContract,
} from "../productContract.js";
import { createRequirementManifest } from "../requirementManifest.js";
import type { ProductPlan } from "../productPlan.js";

function contract(overrides: Partial<ProductContract> = {}): ProductContract {
  return validateProductContract({
    version: 2,
    originalPrompt: "Build a task tracker for teams.",
    productType: "saas_application",
    productFamilies: ["frontend", "backend", "deployment"],
    targetUsers: ["Teams"],
    userRoles: ["member", "admin"],
    coreWorkflows: ["Create tasks"],
    functionalRequirements: [
      {
        id: "REQ-001",
        text: "Members can create tasks.",
        category: "workflow",
        priority: "must",
      },
    ],
    nonFunctionalRequirements: ["Secure defaults"],
    dataModels: [],
    integrations: [],
    securityRequirements: ["Validate input"],
    deploymentRequirements: ["Deploy runnable artifact"],
    monetizationRequirements: [],
    selectedTechnologyStack: "react-node",
    researchRequirements: [],
    runtimeRequirements: ["Browser and Node runtime"],
    secondaryCapabilities: ["deployment"],
    intentConfidence: 0.99,
    canonicalInterpretation: "A team task-tracking SaaS.",
    ...overrides,
  });
}

function plan(): ProductPlan {
  return {
    version: 1,
    title: "Task Tracker",
    overview: "Task tracking SaaS",
    productType: "saas_application",
    selectedTechnologyStack: "react-node",
    architecture: {
      summary: "React and Node task tracker",
      workflows: ["Create tasks"],
      personas: ["Member"],
      roles: ["member"],
      frontendModules: ["Task UI"],
      backendModules: ["Task API"],
      databaseModules: [],
      aiModules: [],
      integrationModules: [],
      authenticationDesign: "Not requested",
      authorizationDesign: "Not requested",
      billingDesign: "Not requested",
      deploymentDesign: "Build and deploy",
      operationsDesign: "Not requested",
      recoveryDesign: "Snapshot rollback",
      monetizationPlan: "Not requested",
    },
    implementationSequence: ["TASK-001"],
    tasks: [
      {
        id: "TASK-001",
        module: "Tasks",
        description: "Create tasks",
        sequence: 1,
        dependencies: [],
        acceptanceCriteria: ["Members can create tasks"],
        requirementIds: ["REQ-001"],
        files: ["src/App.tsx"],
        agent: "frontend",
        validations: ["typecheck"],
      },
    ],
    requirementToTasks: { "REQ-001": ["TASK-001"] },
    taskToFiles: { "TASK-001": ["src/App.tsx"] },
    taskToAgent: { "TASK-001": "frontend" },
    taskToValidation: { "TASK-001": ["typecheck"] },
    researchDecisionIds: [],
  };
}

describe("jurisdiction-specific safeguard applicability", () => {
  it("does not treat an unnamed market as worldwide coverage", () => {
    const applicability = deriveAssuranceApplicability(
      contract({
        originalPrompt: "Build a global task tracker for every country.",
      }),
    );

    expect(applicability.recognizedJurisdictions).toEqual([]);
    expect(applicability.deploymentMarkets.status).toBe("unresolved");
    expect(applicability.deploymentMarkets.rationale).toMatch(
      /not assumed|unresolved|specific market/i,
    );
    expect(applicability.privacyAndDataRights.obligations).toEqual([]);
  });

  it("selects New Zealand privacy and accessibility reviews without a compliance claim", () => {
    const applicability = deriveAssuranceApplicability(
      contract({
        originalPrompt:
          "Build a task tracker for customers in New Zealand that stores account emails. Adults only.",
        dataModels: ["Account"],
        productFamilies: ["frontend", "backend", "auth", "deployment"],
      }),
    );

    expect(applicability.recognizedJurisdictions).toEqual(["NZ"]);
    expect(applicability.deploymentMarkets.status).toBe("required");
    expect(applicability.privacyAndDataRights.status).toBe("required");
    expect(
      applicability.privacyAndDataRights.obligations.map((item) => item.id),
    ).toEqual(["NZ-PRIVACY-ACT-2020"]);
    expect(applicability.userAges.status).toBe("not_applicable");
    expect(
      applicability.accessibility.obligations.map((item) => item.id),
    ).toContain("WCAG-2.2-AA-REVIEW");
    const record = renderAssuranceRecord(applicability);
    expect(record).toContain("NZ-PRIVACY-ACT-2020");
    expect(record).not.toMatch(/\[x\]|certified|compliant/i);
    expect(record).toContain("Release authorization: not authorized");
  });

  it("keeps California payments and privacy duties distinct from other US states", () => {
    const applicability = deriveAssuranceApplicability(
      contract({
        originalPrompt:
          "Sell subscriptions to customers in California with Stripe checkout.",
        productType: "ecommerce_product",
        productFamilies: ["frontend", "billing", "deployment"],
        monetizationRequirements: ["Monthly subscription"],
        dataModels: ["Customer"],
        secondaryCapabilities: ["billing", "deployment"],
      }),
    );

    expect(applicability.recognizedJurisdictions).toEqual(["US", "US-CA"]);
    expect(
      applicability.privacyAndDataRights.obligations.map((item) => item.id),
    ).toEqual(["US-PRIVACY-STATE-UNRESOLVED", "US-CA-CPRA"]);
    expect(
      applicability.paymentsAndConsumerRights.obligations.map(
        (item) => item.id,
      ),
    ).toEqual([
      "GEN1-PAYMENT-INTEGRITY",
      "CONSUMER-RIGHTS-US",
      "CONSUMER-RIGHTS-US-CA",
    ]);
  });

  it("records explicit non-payment and headless scope as not applicable", () => {
    const applicability = deriveAssuranceApplicability(
      contract({
        originalPrompt:
          "Build an API only machine-to-machine service with no payments, no AI, and no personal data.",
        productType: "api",
        productFamilies: ["backend", "deployment"],
        selectedTechnologyStack: "api-service",
        canonicalInterpretation: "A headless API.",
      }),
    );

    expect(applicability.paymentsAndConsumerRights.status).toBe(
      "not_applicable",
    );
    expect(applicability.aiTransparencyAndOversight.status).toBe(
      "not_applicable",
    );
    expect(applicability.privacyAndDataRights.status).toBe("not_applicable");
    expect(applicability.accessibility.status).toBe("not_applicable");
  });

  it("requires specialist review for clinical use and does not authorize release", () => {
    const applicability = deriveAssuranceApplicability(
      contract({
        originalPrompt:
          "Build a clinical diagnosis assistant for patients in the United Kingdom.",
        productFamilies: ["frontend", "ai", "deployment"],
        secondaryCapabilities: ["ai", "deployment"],
      }),
    );

    expect(applicability.physicalAndRegulatedUse.status).toBe("required");
    expect(applicability.aiTransparencyAndOversight.status).toBe("required");
    expect(applicability.recognizedJurisdictions).toContain("UK");
    const release = assessReleaseAuthorization({ applicability });
    expect(release.state).toBe("not_authorized");
    expect(release.reason).toBe("applicability_unresolved");
    expect(release.limitation).toMatch(/not a legal/i);
  });

  it("authorizes release only when independent evidence matches the exact artifact", () => {
    const applicability = deriveAssuranceApplicability(
      contract({
        originalPrompt:
          "API only service for adults only in New Zealand with no payments, no AI, no personal data, and no regulated use. Operated by the customer as data controller.",
        productType: "api",
        productFamilies: ["backend", "deployment"],
        selectedTechnologyStack: "api-service",
        canonicalInterpretation: "Headless API operated by the customer.",
      }),
    );
    expect(applicability.deploymentMarkets.status).toBe("required");
    expect(
      [
        applicability.operatorResponsibilities.status,
        applicability.userAges.status,
        applicability.physicalAndRegulatedUse.status,
        applicability.privacyAndDataRights.status,
        applicability.accessibility.status,
        applicability.paymentsAndConsumerRights.status,
        applicability.aiTransparencyAndOversight.status,
      ].every((status) => status !== "unresolved"),
    ).toBe(true);

    const sha = "a".repeat(64);
    const withoutEvidence = assessReleaseAuthorization({
      applicability,
      artifactSha256: sha,
    });
    expect(withoutEvidence.state).toBe("not_authorized");
    expect(withoutEvidence.reason).toBe("evidence_missing");

    const requiredIds = [
      applicability.operatorResponsibilities.id,
      applicability.deploymentMarkets.id,
      applicability.baselineSecurity.id,
      applicability.supplyChainAndRelease.id,
    ].filter((id): id is string => Boolean(id));
    const authorized = assessReleaseAuthorization({
      applicability,
      artifactSha256: sha,
      independentEvidence: {
        artifactSha256: sha,
        policyVersion: applicability.policyVersion,
        reviewer: "independent-reviewer",
        reviewedAt: "2026-12-15T00:00:00.000Z",
        controlIds: requiredIds,
      },
    });
    expect(authorized.state).toBe("release_authorized");
    expect(authorized.independentQualification).toBe("evidence_bound");

    const stale = assessReleaseAuthorization({
      applicability,
      artifactSha256: "b".repeat(64),
      independentEvidence: {
        artifactSha256: sha,
        policyVersion: applicability.policyVersion,
        reviewer: "independent-reviewer",
        reviewedAt: "2026-12-15T00:00:00.000Z",
        controlIds: requiredIds,
      },
    });
    expect(stale.state).toBe("not_authorized");
    expect(stale.reason).toBe("evidence_missing");
  });

  it("rejects a tampered safeguard record and preserves customer files", () => {
    const applicability = deriveAssuranceApplicability(contract());
    const files: Record<string, string> = {
      "compliance/privacy-policy.md": "Operator notice",
      "main.py": "print('hello')",
    };
    injectComplianceScaffolding(files, applicability);
    expect(files["compliance/privacy-policy.md"]).toBe("Operator notice");
    expect(
      assuranceRecordMismatch(
        files["compliance/APPFORGE_ASSURANCE.md"] ?? "",
        applicability,
      ),
    ).toBeNull();
    expect(
      assuranceRecordMismatch(
        "This product is certified compliant worldwide.",
        applicability,
      ),
    ).toMatch(/does not match/);
  });

  it("keeps mandatory controls when functional requirements change", () => {
    const productPlan = plan();
    const initial = createRequirementManifest({
      productContract: contract(),
      productPlan,
    });
    const changed = createRequirementManifest({
      productContract: contract({
        originalPrompt: "Build a task tracker for customers in Australia.",
        functionalRequirements: [
          {
            id: "REQ-001",
            text: "Members can create tasks.",
            category: "workflow",
            priority: "must",
          },
          {
            id: "REQ-002",
            text: "Members can edit tasks.",
            category: "workflow",
            priority: "must",
          },
        ],
      }),
      productPlan,
      previous: initial,
    });

    expect(changed.requirements.map((requirement) => requirement.id)).toEqual([
      "REQ-001",
      "REQ-002",
    ]);
    expect(changed.assuranceApplicability?.baselineSecurity.id).toBe(
      "AF-CTL-SECURITY",
    );
    expect(changed.assuranceApplicability?.recognizedJurisdictions).toEqual([
      "AU",
    ]);
    expect(changed.revision).toBeGreaterThan(initial.revision);
  });
});
