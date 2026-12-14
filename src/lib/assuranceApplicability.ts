import { z } from "zod";
import type { ProductContract } from "./productContract.js";

/** Versioned Generation 1.0 policy facts. Not a legal certification. */
export const GENERATED_PRODUCT_ASSURANCE_POLICY = "gen1-2026-12-14";

export const ASSURANCE_CONTROL_IDS = [
  "AF-CTL-OPERATOR",
  "AF-CTL-MARKETS",
  "AF-CTL-AGES",
  "AF-CTL-REGULATED",
  "AF-CTL-SECURITY",
  "AF-CTL-SUPPLY",
  "AF-CTL-PRIVACY",
  "AF-CTL-ACCESS",
  "AF-CTL-PAYMENTS",
  "AF-CTL-AI",
] as const;

export type AssuranceControlId = (typeof ASSURANCE_CONTROL_IDS)[number];

const JURISDICTIONS = ["NZ", "AU", "UK", "EU", "US", "US-CA", "CA"] as const;
export type AssuranceJurisdiction = (typeof JURISDICTIONS)[number];

const obligationSchema = z.object({
  id: z.string().min(1),
  jurisdiction: z.string().min(1),
  review: z.string().min(1),
});

const decisionSchema = z.object({
  id: z.string().min(1).optional(),
  status: z.enum(["required", "not_applicable", "unresolved"]),
  rationale: z.string().min(1),
  obligations: z.array(obligationSchema).default([]),
});

export const assuranceApplicabilitySchema = z.object({
  policyVersion: z.string().min(1),
  intendedUse: z.string().min(1),
  intendedUsers: z.array(z.string().min(1)).min(1),
  recognizedJurisdictions: z.array(z.enum(JURISDICTIONS)).default([]),
  operatorResponsibilities: decisionSchema,
  deploymentMarkets: decisionSchema,
  userAges: decisionSchema,
  physicalAndRegulatedUse: decisionSchema,
  baselineSecurity: decisionSchema,
  supplyChainAndRelease: decisionSchema,
  privacyAndDataRights: decisionSchema,
  accessibility: decisionSchema,
  paymentsAndConsumerRights: decisionSchema,
  aiTransparencyAndOversight: decisionSchema,
});

export type AssuranceApplicability = z.infer<
  typeof assuranceApplicabilitySchema
>;
type Decision = AssuranceApplicability["baselineSecurity"];
type Obligation = Decision["obligations"][number];

const CONTROL_FIELDS = [
  ["operatorResponsibilities", "Operator responsibilities"],
  ["deploymentMarkets", "Deployment markets"],
  ["userAges", "User ages"],
  ["physicalAndRegulatedUse", "Physical and regulated use"],
  ["baselineSecurity", "Baseline security"],
  ["supplyChainAndRelease", "Supply chain and release"],
  ["privacyAndDataRights", "Privacy and data rights"],
  ["accessibility", "Accessibility"],
  ["paymentsAndConsumerRights", "Payments and consumer rights"],
  ["aiTransparencyAndOversight", "AI transparency and oversight"],
] as const;

export type IndependentAssuranceEvidence = {
  artifactSha256: string;
  policyVersion: string;
  reviewer: string;
  reviewedAt: string;
  controlIds: string[];
};

export type ReleaseAuthorization = {
  policyVersion: string;
  state: "not_authorized" | "release_authorized";
  reason:
    | "applicability_not_recorded"
    | "policy_stale"
    | "applicability_unresolved"
    | "evidence_missing"
    | "evidence_bound";
  unresolvedControls: string[];
  requiredControls: string[];
  notApplicableControls: string[];
  recognizedJurisdictions: string[];
  independentQualification: "not_performed" | "evidence_bound";
  limitation: string;
};

function corpus(contract: ProductContract): string {
  return [
    contract.originalPrompt,
    contract.canonicalInterpretation,
    ...contract.targetUsers,
    ...contract.userRoles,
    ...contract.coreWorkflows,
    ...contract.deploymentRequirements,
    ...contract.securityRequirements,
    ...contract.nonFunctionalRequirements,
    ...contract.monetizationRequirements,
    ...contract.dataModels,
    ...contract.functionalRequirements.map((requirement) => requirement.text),
  ].join("\n");
}

function uniqueJurisdictions(
  values: AssuranceJurisdiction[],
): AssuranceJurisdiction[] {
  return JURISDICTIONS.filter((id) => values.includes(id));
}

export function recognizeJurisdictions(text: string): AssuranceJurisdiction[] {
  const found: AssuranceJurisdiction[] = [];
  const add = (id: AssuranceJurisdiction) => {
    if (!found.includes(id)) found.push(id);
  };
  if (/\b(new zealand|aotearoa|nz)\b/i.test(text)) add("NZ");
  if (/\b(australia|australian)\b/i.test(text)) add("AU");
  if (
    /\b(united kingdom|great britain|uk|england|scotland|wales|northern ireland)\b/i.test(
      text,
    ) ||
    /\buk gdpr\b/i.test(text)
  ) {
    add("UK");
  }
  if (
    /\b(european union|european economic area|eea|eu|europe)\b/i.test(text) ||
    (/\bgdpr\b/i.test(text) && !/\buk gdpr\b/i.test(text))
  ) {
    add("EU");
  }
  if (/\b(united states|u\.s\.a\.|u\.s\.|usa)\b/i.test(text)) add("US");
  if (/\b(california|ccpa|cpra)\b/i.test(text)) {
    add("US");
    add("US-CA");
  }
  if (/\b(canada|canadian|pipeda)\b/i.test(text)) add("CA");
  return uniqueJurisdictions(found);
}

function obligation(
  id: string,
  jurisdiction: string,
  review: string,
): Obligation {
  return { id, jurisdiction, review };
}

function decision(
  id: AssuranceControlId,
  status: Decision["status"],
  rationale: string,
  obligations: Obligation[] = [],
): Decision {
  return { id, status, rationale, obligations };
}

function privacyObligations(
  jurisdictions: AssuranceJurisdiction[],
): Obligation[] {
  const reviews: Record<AssuranceJurisdiction, Obligation> = {
    NZ: obligation(
      "NZ-PRIVACY-ACT-2020",
      "NZ",
      "Review the New Zealand Privacy Act 2020 principles against actual collection, use, disclosure, access and correction. This is not a determination.",
    ),
    AU: obligation(
      "AU-APPS",
      "AU",
      "Review the Australian Privacy Principles against actual handling where the Privacy Act 1988 applies. This is not a determination.",
    ),
    UK: obligation(
      "UK-GDPR-DPA-2018",
      "UK",
      "Review UK GDPR and the Data Protection Act 2018 against actual processing, rights and transfers. This is not a determination.",
    ),
    EU: obligation(
      "EU-GDPR-2016-679",
      "EU",
      "Review Regulation (EU) 2016/679 against actual processing, rights, bases and transfers. This is not a determination.",
    ),
    US: obligation(
      "US-PRIVACY-STATE-UNRESOLVED",
      "US",
      "No single US federal consumer privacy statute is assumed. Identify the specific states involved before selecting state privacy duties.",
    ),
    "US-CA": obligation(
      "US-CA-CPRA",
      "US-CA",
      "Review the California Consumer Privacy Act as amended by the CPRA against actual sale, sharing, notice and deletion behavior. This is not a determination.",
    ),
    CA: obligation(
      "CA-PIPEDA",
      "CA",
      "Review PIPEDA, or the applicable provincial private-sector statute, against actual commercial handling. This is not a determination.",
    ),
  };
  return jurisdictions.map((id) => reviews[id]);
}

function ageObligations(jurisdictions: AssuranceJurisdiction[]): Obligation[] {
  if (jurisdictions.length === 0) {
    return [
      obligation(
        "AGE-MARKET-UNRESOLVED",
        "UNRESOLVED",
        "Children may be users, but no market is recorded. Identify the market before selecting age-design or parental-consent duties.",
      ),
    ];
  }
  const selected: Obligation[] = [];
  if (jurisdictions.includes("US") || jurisdictions.includes("US-CA")) {
    selected.push(
      obligation(
        "US-COPPA-REVIEW",
        "US",
        "Review whether the US Children's Online Privacy Protection Act applies to this audience and the actual data collected. This is not a determination.",
      ),
    );
  }
  if (jurisdictions.includes("UK")) {
    selected.push(
      obligation(
        "UK-AGE-APPROPRIATE-DESIGN-REVIEW",
        "UK",
        "Review the UK Age Appropriate Design Code against actual child-directed behavior. This is not a determination.",
      ),
    );
  }
  if (jurisdictions.includes("EU")) {
    selected.push(
      obligation(
        "EU-CHILD-CONSENT-REVIEW",
        "EU",
        "Review GDPR rules on children's consent and the applicable member-state age threshold. This is not a determination.",
      ),
    );
  }
  if (selected.length === 0) {
    selected.push(
      obligation(
        "AGE-LOCAL-REVIEW",
        jurisdictions.join(","),
        "Review local age and parental-consent duties for the recognized markets. No statute is assumed to apply automatically.",
      ),
    );
  }
  return selected;
}

function accessibilityObligations(
  jurisdictions: AssuranceJurisdiction[],
): Obligation[] {
  const obligations = [
    obligation(
      "WCAG-2.2-AA-REVIEW",
      "GEN1",
      "Review delivered user interfaces against WCAG 2.2 level AA. A successful build is not a conformance claim.",
    ),
  ];
  if (jurisdictions.includes("US") || jurisdictions.includes("US-CA")) {
    obligations.push(
      obligation(
        "US-ADA-SCOPE-REVIEW",
        "US",
        "Determine whether the ADA or a state accessibility duty applies to this public interface. This is not a determination.",
      ),
    );
  }
  if (jurisdictions.includes("NZ")) {
    obligations.push(
      obligation(
        "NZ-WEB-ACCESSIBILITY-REVIEW",
        "NZ",
        "Review applicable New Zealand public-sector or customer accessibility expectations for the delivered interface. This is not a determination.",
      ),
    );
  }
  if (jurisdictions.includes("AU")) {
    obligations.push(
      obligation(
        "AU-DDA-ACCESS-REVIEW",
        "AU",
        "Review whether the Disability Discrimination Act and relevant accessibility guidance apply to this interface. This is not a determination.",
      ),
    );
  }
  if (jurisdictions.includes("EU")) {
    obligations.push(
      obligation(
        "EU-ACCESSIBILITY-REVIEW",
        "EU",
        "Review whether the European Accessibility Act or member-state rules apply to this product. This is not a determination.",
      ),
    );
  }
  if (jurisdictions.includes("UK")) {
    obligations.push(
      obligation(
        "UK-ACCESSIBILITY-REVIEW",
        "UK",
        "Review whether the Equality Act 2010 and public-sector accessibility duties apply. This is not a determination.",
      ),
    );
  }
  if (jurisdictions.includes("CA")) {
    obligations.push(
      obligation(
        "CA-ACCESSIBILITY-REVIEW",
        "CA",
        "Review applicable Canadian federal or provincial accessibility duties. This is not a determination.",
      ),
    );
  }
  return obligations;
}

function paymentObligations(
  jurisdictions: AssuranceJurisdiction[],
): Obligation[] {
  const obligations = [
    obligation(
      "GEN1-PAYMENT-INTEGRITY",
      "GEN1",
      "Review price display, renewal, cancellation, refunds and payment handling against the actual billing implementation. Do not invent amounts or terms.",
    ),
  ];
  if (jurisdictions.length === 0) {
    obligations.push(
      obligation(
        "PAYMENTS-MARKET-UNRESOLVED",
        "UNRESOLVED",
        "Payments are in scope, but no customer market is recorded. Do not assume a worldwide consumer rule.",
      ),
    );
    return obligations;
  }
  for (const id of jurisdictions) {
    obligations.push(
      obligation(
        `CONSUMER-RIGHTS-${id}`,
        id,
        `Review consumer price, renewal, cancellation and refund duties for ${id} against the actual billing flow. This is not a determination.`,
      ),
    );
  }
  return obligations;
}

function contradictory(required: boolean, negated: boolean): boolean {
  return required && negated;
}

export function deriveAssuranceApplicability(
  contract: ProductContract,
): AssuranceApplicability {
  const text = corpus(contract);
  const jurisdictions = recognizeJurisdictions(text);
  const worldwideClaim =
    /\b(worldwide|world-wide|all countries|every country|globally)\b/i.test(
      text,
    );
  const dataHandling =
    contract.dataModels.length > 0 ||
    contract.productFamilies.includes("auth") ||
    contract.productFamilies.includes("analytics") ||
    contract.secondaryCapabilities.includes("authentication") ||
    contract.secondaryCapabilities.includes("analytics");
  const userInterface = contract.productFamilies.some((family) =>
    ["frontend", "interactive", "mobile", "desktop"].includes(family),
  );
  const payments =
    contract.monetizationRequirements.length > 0 ||
    contract.productFamilies.includes("billing") ||
    contract.secondaryCapabilities.includes("billing");
  const ai =
    contract.productFamilies.includes("ai") ||
    contract.secondaryCapabilities.includes("ai") ||
    contract.productType === "ai_agent";

  const ageText = text
    .replace(/\bnot for children\b/gi, "")
    .replace(/\bno children\b/gi, "")
    .replace(/\bno minors\b/gi, "");
  const childrenSignal =
    /\b(children|child|kids|minors|under 13|coppa|pupils|school students)\b/i.test(
      ageText,
    );
  const adultsOnly =
    /\b(adults only|18\+|aged 18|over 18|not for children|no children|no minors)\b/i.test(
      text,
    );
  const regulatedText = text
    .replace(/\bnot financial advice\b/gi, "")
    .replace(/\bnot a medical\b/gi, "")
    .replace(/\bnot medical\b/gi, "")
    .replace(/\bnon-medical\b/gi, "")
    .replace(/\bno regulated (?:use|activity)\b/gi, "");
  const regulatedSignal =
    /\b(hipaa|protected health|medical device|clinical|diagnos(?:is|es)|financial advice|gambling|casino|weapons?|firearms|safety-critical|safety critical)\b/i.test(
      regulatedText,
    );
  const regulatedNegated =
    /\b(not medical|not a medical|non-medical|not financial advice|no regulated (?:use|activity))\b/i.test(
      text,
    );
  const privacyNegated =
    /\b(no personal data|no personal information|does not collect personal|without user accounts)\b/i.test(
      text,
    );
  const paymentsNegated =
    /\b(no payments|no checkout|no billing|free forever|not monetized|no subscriptions)\b/i.test(
      text,
    );
  const aiNegated =
    /\b(no ai|without ai|not an ai|no artificial intelligence)\b/i.test(text);
  const headless =
    !userInterface &&
    /\b(no user interface|no ui|headless only|machine-to-machine|api only)\b/i.test(
      text,
    );
  const operatorNamed =
    /\b(data controller|data processor|operated by|we are the controller)\b/i.test(
      text,
    );

  const marketRationale =
    jurisdictions.length > 0
      ? `Recognized markets: ${jurisdictions.join(", ")}.${
          worldwideClaim
            ? " A worldwide claim was also seen and is not treated as coverage."
            : ""
        } Select only these markets' review duties. Do not assume any other jurisdiction.`
      : worldwideClaim
        ? "The contract claims broad or worldwide coverage, but no specific market was identified. Jurisdiction-specific duties stay unresolved."
        : "Confirm deployment and customer markets before selecting jurisdiction-specific requirements. Worldwide coverage is not assumed.";

  let ages: Decision;
  if (contradictory(childrenSignal, adultsOnly)) {
    ages = decision(
      "AF-CTL-AGES",
      "required",
      "The contract both includes and excludes children. Resolve that conflict before treating any age duty as inapplicable.",
      ageObligations(jurisdictions),
    );
  } else if (childrenSignal) {
    ages = decision(
      "AF-CTL-AGES",
      "required",
      "The contract indicates children may use the product. Confirm the actual audience and market before selecting age duties.",
      ageObligations(jurisdictions),
    );
  } else if (adultsOnly) {
    ages = decision(
      "AF-CTL-AGES",
      "not_applicable",
      "The contract says the product is not for children. Keep that limitation visible; do not add child-specific duties.",
    );
  } else {
    ages = decision(
      "AF-CTL-AGES",
      "unresolved",
      "Confirm whether children may use the product before determining age-related obligations.",
    );
  }

  let regulated: Decision;
  if (contradictory(regulatedSignal, regulatedNegated)) {
    regulated = decision(
      "AF-CTL-REGULATED",
      "required",
      "The contract both asserts and denies regulated or physical-risk use. Specialist review stays required until that conflict is resolved.",
      [
        obligation(
          "REGULATED-SPECIALIST-REVIEW",
          jurisdictions[0] ?? "UNRESOLVED",
          "Obtain specialist review for the regulated or physical-risk use. Software scaffolding is not specialist acceptance.",
        ),
      ],
    );
  } else if (regulatedSignal) {
    regulated = decision(
      "AF-CTL-REGULATED",
      "required",
      "The contract indicates regulated, clinical, financial-advice, gambling, weapon, or safety-critical use. Specialist acceptance is required before live use.",
      [
        obligation(
          "REGULATED-SPECIALIST-REVIEW",
          jurisdictions[0] ?? "UNRESOLVED",
          "Obtain specialist review for the indicated regulated or physical-risk use. This record does not supply that acceptance.",
        ),
      ],
    );
  } else if (regulatedNegated) {
    regulated = decision(
      "AF-CTL-REGULATED",
      "not_applicable",
      "The contract states the product is not for the named regulated use. Do not add that regime unless the product behavior changes.",
    );
  } else {
    regulated = decision(
      "AF-CTL-REGULATED",
      "unresolved",
      "Confirm physical consequences and regulated use before determining specialist review obligations.",
    );
  }

  let privacy: Decision;
  if (dataHandling) {
    privacy = decision(
      "AF-CTL-PRIVACY",
      "required",
      privacyNegated
        ? "The contract includes data handling and also says personal data is absent. Resolve that conflict against actual collection before issuing notices."
        : "The contract includes data handling. Confirm categories, flows and operator duties for the recognized markets only.",
      privacyObligations(jurisdictions),
    );
  } else if (privacyNegated) {
    privacy = decision(
      "AF-CTL-PRIVACY",
      "not_applicable",
      "The contract states that personal data is not collected, and no data, account, or analytics capability is selected.",
    );
  } else {
    privacy = decision(
      "AF-CTL-PRIVACY",
      "unresolved",
      "Confirm actual data handling, including telemetry, before deciding privacy obligations.",
    );
  }

  let accessibility: Decision;
  if (userInterface) {
    accessibility = decision(
      "AF-CTL-ACCESS",
      "required",
      "The contract includes a user interface. Review that interface; do not claim conformance from scaffolding.",
      accessibilityObligations(jurisdictions),
    );
  } else if (headless) {
    accessibility = decision(
      "AF-CTL-ACCESS",
      "not_applicable",
      "The contract is explicitly headless or machine-to-machine and has no user-interface family.",
    );
  } else {
    accessibility = decision(
      "AF-CTL-ACCESS",
      "unresolved",
      "Confirm the delivered user interfaces and applicable accessibility obligations.",
    );
  }

  let paymentDecision: Decision;
  if (payments) {
    paymentDecision = decision(
      "AF-CTL-PAYMENTS",
      "required",
      "The contract includes payments or billing. Verify the actual price, payment and cancellation behavior.",
      paymentObligations(jurisdictions),
    );
  } else if (paymentsNegated) {
    paymentDecision = decision(
      "AF-CTL-PAYMENTS",
      "not_applicable",
      "The contract declines payments, checkout, billing and subscriptions, and none are selected.",
    );
  } else {
    paymentDecision = decision(
      "AF-CTL-PAYMENTS",
      "unresolved",
      "Confirm whether the product offers payments, subscriptions or other consumer transactions.",
    );
  }

  let aiDecision: Decision;
  if (ai) {
    aiDecision = decision(
      "AF-CTL-AI",
      "required",
      "The contract includes AI. Confirm its use, permissions, disclosures and human oversight before release.",
      [
        obligation(
          "GEN1-AI-TRANSPARENCY",
          "GEN1",
          "Review disclosure of automated behavior that affects users, the tools it can call, and how a person can intervene. This is not an AI-law certification.",
        ),
      ],
    );
  } else if (aiNegated) {
    aiDecision = decision(
      "AF-CTL-AI",
      "not_applicable",
      "The contract declines AI and no AI capability is selected.",
    );
  } else {
    aiDecision = decision(
      "AF-CTL-AI",
      "unresolved",
      "Confirm the delivered integrations and behavior before deciding AI obligations.",
    );
  }

  return assuranceApplicabilitySchema.parse({
    policyVersion: GENERATED_PRODUCT_ASSURANCE_POLICY,
    intendedUse: contract.canonicalInterpretation,
    intendedUsers: contract.targetUsers,
    recognizedJurisdictions: jurisdictions,
    operatorResponsibilities: operatorNamed
      ? decision(
          "AF-CTL-OPERATOR",
          "required",
          "The contract names an operator, controller, or processor role. Confirm that role against the real operator before issuing notices.",
        )
      : decision(
          "AF-CTL-OPERATOR",
          "unresolved",
          "Confirm who operates the product and their responsibilities for data, vendors and customers.",
        ),
    deploymentMarkets: decision(
      "AF-CTL-MARKETS",
      jurisdictions.length > 0 ? "required" : "unresolved",
      marketRationale,
    ),
    userAges: ages,
    physicalAndRegulatedUse: regulated,
    baselineSecurity: decision(
      "AF-CTL-SECURITY",
      "required",
      "Generation 1.0 requires stack-appropriate security and isolation for all products.",
      [
        obligation(
          "GEN1-BASELINE-SECURITY",
          "GEN1",
          "Apply least privilege, isolation, safe input and output handling, secret protection, and safe errors appropriate to this stack. Do not require authentication for legitimately public resources.",
        ),
      ],
    ),
    supplyChainAndRelease: decision(
      "AF-CTL-SUPPLY",
      "required",
      "Generation 1.0 requires artifact evidence and explicit release authority for all products.",
      [
        obligation(
          "GEN1-EXACT-ARTIFACT",
          "GEN1",
          "Bind validation and release evidence to the exact artifact digest, stack and this policy version. Revalidate after the artifact changes.",
        ),
      ],
    ),
    privacyAndDataRights: privacy,
    accessibility,
    paymentsAndConsumerRights: paymentDecision,
    aiTransparencyAndOversight: aiDecision,
  });
}

export function assertAssuranceControlsPresent(
  applicability: AssuranceApplicability,
): void {
  const present = new Set(
    CONTROL_FIELDS.map(([field]) => applicability[field].id).filter(
      (id): id is string => Boolean(id),
    ),
  );
  const missing = ASSURANCE_CONTROL_IDS.filter((id) => !present.has(id));
  if (missing.length > 0) {
    throw new Error(
      `Safeguard applicability dropped mandatory controls: ${missing.join(", ")}`,
    );
  }
}

function controlsByStatus(
  applicability: AssuranceApplicability,
  status: Decision["status"],
): string[] {
  return CONTROL_FIELDS.filter(
    ([field]) => applicability[field].status === status,
  ).map(([, label]) => label);
}

export function assessReleaseAuthorization(input: {
  applicability?: AssuranceApplicability | null;
  artifactSha256?: string | null;
  independentEvidence?: IndependentAssuranceEvidence | null;
}): ReleaseAuthorization {
  const limitation =
    "Engineering release gate only. Not a legal certification, immunity from liability, or independent production qualification.";
  const applicability = input.applicability;
  if (!applicability) {
    return {
      policyVersion: GENERATED_PRODUCT_ASSURANCE_POLICY,
      state: "not_authorized",
      reason: "applicability_not_recorded",
      unresolvedControls: [],
      requiredControls: [],
      notApplicableControls: [],
      recognizedJurisdictions: [],
      independentQualification: "not_performed",
      limitation,
    };
  }

  const unresolvedControls = controlsByStatus(applicability, "unresolved");
  const requiredControls = controlsByStatus(applicability, "required");
  const notApplicableControls = controlsByStatus(
    applicability,
    "not_applicable",
  );
  const base = {
    policyVersion: applicability.policyVersion,
    unresolvedControls,
    requiredControls,
    notApplicableControls,
    recognizedJurisdictions: [...applicability.recognizedJurisdictions],
    limitation,
  };

  if (applicability.policyVersion !== GENERATED_PRODUCT_ASSURANCE_POLICY) {
    return {
      ...base,
      state: "not_authorized",
      reason: "policy_stale",
      independentQualification: "not_performed",
    };
  }
  if (unresolvedControls.length > 0) {
    return {
      ...base,
      state: "not_authorized",
      reason: "applicability_unresolved",
      independentQualification: "not_performed",
    };
  }

  const evidence = input.independentEvidence;
  const requiredIds = CONTROL_FIELDS.filter(
    ([field]) => applicability[field].status === "required",
  ).map(([field]) => applicability[field].id ?? "");
  const evidenceCovers =
    evidence !== null &&
    evidence !== undefined &&
    evidence.policyVersion === applicability.policyVersion &&
    /^[a-f0-9]{64}$/i.test(evidence.artifactSha256) &&
    evidence.artifactSha256.toLowerCase() ===
      (input.artifactSha256 ?? "").toLowerCase() &&
    evidence.reviewer.trim().length > 0 &&
    evidence.reviewedAt.trim().length > 0 &&
    requiredIds.every(
      (id) => id.length > 0 && evidence.controlIds.includes(id),
    );

  if (!evidenceCovers) {
    return {
      ...base,
      state: "not_authorized",
      reason: "evidence_missing",
      independentQualification: "not_performed",
    };
  }

  return {
    ...base,
    state: "release_authorized",
    reason: "evidence_bound",
    independentQualification: "evidence_bound",
  };
}

export function renderAssuranceRecord(
  applicability: AssuranceApplicability,
): string {
  const release = assessReleaseAuthorization({ applicability });
  const markets =
    applicability.recognizedJurisdictions.length > 0
      ? applicability.recognizedJurisdictions.join(", ")
      : "none recorded";
  const lines = [
    "# AppForge safeguard review",
    "",
    `Policy version: ${applicability.policyVersion}`,
    "",
    `Recognized jurisdictions: ${markets}. Worldwide coverage is not assumed.`,
    "",
    `Release authorization: ${release.state.replace(/_/g, " ")} (${release.reason.replace(/_/g, " ")}). ${release.limitation}`,
    "",
    "This record tracks applicability. Implementation, testing, independent verification, and release authorization require separate evidence.",
    "",
    "## Safeguards and open questions",
    "",
  ];
  for (const [field, title] of CONTROL_FIELDS) {
    const item = applicability[field];
    lines.push(`- ${title} (${item.status}). ${item.rationale}`);
    if (item.obligations.length === 0) continue;
    for (const itemObligation of item.obligations) {
      lines.push(
        `  - ${itemObligation.id} (${itemObligation.jurisdiction}): ${itemObligation.review}`,
      );
    }
  }
  lines.push(
    "",
    "The product contract records the intended use and users. Confirm its facts against the deployed behavior and the operator's obligations before issuing notices or making legal claims.",
    "",
  );
  return lines.join("\n");
}

export function assuranceRecordMismatch(
  actual: string,
  applicability: AssuranceApplicability,
): string | null {
  if (actual === renderAssuranceRecord(applicability)) return null;
  return "Safeguard review record does not match the current applicability decision for this policy and contract. Revalidate the exact artifact.";
}
