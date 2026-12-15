import type { ProductContract } from "./productContract.js";
import { runnerSourceSha256 } from "./runnerSourceDigest.js";
import {
  deriveAssuranceApplicability,
  type AssuranceApplicability,
} from "./assuranceApplicability.js";

export const RUNTIME_BEHAVIOR_NOTICE_PATH = "compliance/RUNTIME_BEHAVIOR.md";

const NOTICE_PATHS = new Set([
  RUNTIME_BEHAVIOR_NOTICE_PATH,
  "compliance/APPFORGE_ASSURANCE.md",
  "compliance/VULNERABILITY_NOTICE.md",
]);

type Observation = {
  id: string;
  label: string;
  observed: boolean;
  where: string[];
};

function pathsFor(files: Record<string, string>, pattern: RegExp): string[] {
  return Object.entries(files)
    .filter(([path, source]) => !NOTICE_PATHS.has(path) && pattern.test(source))
    .map(([path]) => path)
    .sort();
}

export function observeRuntimeBehavior(
  files: Record<string, string>,
): Observation[] {
  return [
    {
      id: "cookies",
      label: "Cookies",
      observed: false,
      where: pathsFor(
        files,
        /(?:res\.)?cookie\s*\(|set-cookie|cookies\(\)|\.set_cookie\s*\(/i,
      ),
    },
    {
      id: "server_auth",
      label: "Server-side authentication",
      observed: false,
      where: pathsFor(
        files,
        /(?:requireAuth|authMiddleware|verifyToken|verifyJwt|jwt\.verify|getServerSession|Depends\s*\(\s*(?:get_current_user|require_auth))/i,
      ),
    },
    {
      id: "payments",
      label: "Payments",
      observed: false,
      where: pathsFor(
        files,
        /\b(?:stripe|checkout\.sessions|payment_intent|billingPortal)\b/i,
      ),
    },
    {
      id: "analytics",
      label: "Analytics",
      observed: false,
      where: pathsFor(
        files,
        /\b(?:posthog|gtag\(|plausible|analytics\.track)\b/i,
      ),
    },
    {
      id: "uploads",
      label: "File uploads",
      observed: false,
      where: pathsFor(
        files,
        /(?:multer|formidable|busboy|upload\.single|UploadFile)/i,
      ),
    },
    {
      id: "ai_tools",
      label: "AI tool execution",
      observed: false,
      where: pathsFor(
        files,
        /(?:executeTool|tool_calls|invoke_tool|execute_tool|tools\s*:)/i,
      ),
    },
    {
      id: "secure_headers",
      label: "Secure response headers",
      observed: false,
      where: pathsFor(
        files,
        /(?:helmet\s*\(|X-Content-Type-Options|Content-Security-Policy)/i,
      ),
    },
    {
      id: "rate_limit",
      label: "Request rate limiting",
      observed: false,
      where: pathsFor(
        files,
        /(?:express-rate-limit|rateLimit\s*\(|slowapi|Limiter\s*\()/i,
      ),
    },
  ].map((item) => ({ ...item, observed: item.where.length > 0 }));
}

function contractLine(
  applicability: AssuranceApplicability | undefined,
  key:
    | "paymentsAndConsumerRights"
    | "privacyAndDataRights"
    | "aiTransparencyAndOversight",
  observed: boolean,
  label: string,
): string {
  if (!applicability) return "";
  const status = applicability[key].status;
  if (status === "required" && !observed) {
    return `- ${label}: the contract marks this as required, but this source does not show it.`;
  }
  if (status === "not_applicable" && observed) {
    return `- ${label}: the contract says this is not applicable, but this source shows it. Resolve that conflict before publishing a customer notice.`;
  }
  return "";
}

export function renderRuntimeBehaviorNotice(
  files: Record<string, string>,
  contract?: ProductContract | null,
): string {
  const source = Object.fromEntries(
    Object.entries(files).filter(([path]) => !NOTICE_PATHS.has(path)),
  );
  const applicability = contract
    ? deriveAssuranceApplicability(contract)
    : undefined;
  const observations = observeRuntimeBehavior(source);
  const lines = [
    "# Runtime behavior observed in this artifact",
    "",
    `Artifact digest: ${runnerSourceSha256(source)}`,
    applicability
      ? `Policy version: ${applicability.policyVersion}`
      : "Policy version: not recorded",
    "",
    "This notice lists behavior found in the saved source. It is not a privacy policy, contract, or legal determination. Confirm it against the running product before showing it to customers.",
    "",
    "## Observed in this source",
    "",
  ];
  const observed = observations.filter((item) => item.observed);
  const absent = observations.filter((item) => !item.observed);
  if (observed.length === 0)
    lines.push("- None of the checked behaviors were found.");
  for (const item of observed) {
    lines.push(`- ${item.label}: found in ${item.where.join(", ")}.`);
  }
  lines.push("", "## Not observed in this source", "");
  if (absent.length === 0) lines.push("- Every checked behavior was found.");
  for (const item of absent)
    lines.push(`- ${item.label}: not found in this source.`);
  const conflicts = [
    contractLine(
      applicability,
      "paymentsAndConsumerRights",
      observations.find((item) => item.id === "payments")?.observed ?? false,
      "Payments",
    ),
    contractLine(
      applicability,
      "aiTransparencyAndOversight",
      observations.find((item) => item.id === "ai_tools")?.observed ?? false,
      "AI tool execution",
    ),
  ].filter(Boolean);
  if (conflicts.length > 0) {
    lines.push("", "## Contract comparison", "", ...conflicts);
  }
  lines.push("");
  return lines.join("\n");
}

export function applyRuntimeBehaviorNotice(
  files: Record<string, string>,
  contract?: ProductContract | null,
): void {
  files[RUNTIME_BEHAVIOR_NOTICE_PATH] = renderRuntimeBehaviorNotice(
    files,
    contract,
  );
}

export function runtimeBehaviorMismatch(
  actual: string,
  files: Record<string, string>,
  contract?: ProductContract | null,
): string | null {
  if (actual === renderRuntimeBehaviorNotice(files, contract)) return null;
  return "Runtime behavior notice does not match this artifact. Regenerate it from the saved source before release.";
}
