import { describe, expect, it } from "vitest";
import { hardenGeneratedProject } from "../reliableBuild.js";
import { applyStackNativeSafeguards } from "../stackNativeSafeguards.js";
import {
  applyRuntimeBehaviorNotice,
  renderRuntimeBehaviorNotice,
  runtimeBehaviorMismatch,
} from "../runtimeBehaviorNotice.js";
import {
  applyVulnerabilityNotice,
  planVulnerabilityNotification,
} from "../vulnerabilityNotification.js";
import {
  validateProductContract,
  type ProductContract,
} from "../productContract.js";
import { getStackScaffold } from "../../services/stackScaffolds.js";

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

describe("stack-native safeguards", () => {
  it("adds the existing Express baseline without requiring authentication", () => {
    const files = {
      "package.json": JSON.stringify({
        dependencies: { express: "^5.1.0" },
      }),
      "src/server.ts":
        'import express from "express";\nconst app = express();\napp.get("/health", (_req, res) => res.json({ ok: true }));\napp.use(express.json());\n',
    };
    applyStackNativeSafeguards(files, "api-service");
    expect(files["src/server.ts"]).toContain("helmet(");
    expect(files["src/server.ts"]).toContain("rateLimit(");
    expect(files["src/server.ts"]).toContain('express.json({ limit: "1mb" })');
    expect(files["src/server.ts"]).not.toMatch(/requireAuth|authenticated/);
    expect(JSON.parse(files["package.json"]).dependencies.helmet).toBe(
      "^8.1.0",
    );
    const again = files["src/server.ts"];
    applyStackNativeSafeguards(files, "api-service");
    expect(files["src/server.ts"]).toBe(again);
  });

  it("leaves non-express node services and qualified scaffolds unchanged", () => {
    const fastify = {
      "package.json": JSON.stringify({ dependencies: { fastify: "^5.0.0" } }),
      "src/index.ts": "export {};\n",
    };
    applyStackNativeSafeguards(fastify, "node-service");
    expect(JSON.parse(fastify["package.json"]).dependencies).toEqual({
      fastify: "^5.0.0",
    });
    const scaffold = getStackScaffold("api-service");
    const before = scaffold["src/server.ts"];
    hardenGeneratedProject(scaffold, "api-service");
    expect(scaffold["src/server.ts"]).toBe(before);
    expect(scaffold["src/server.ts"]?.match(/helmet\(/g)?.length).toBe(1);
  });

  it("adds the existing FastAPI baseline when requirements are already present", () => {
    const files = {
      "requirements.txt": "fastapi>=0.116,<1\n",
      "app/main.py": "from fastapi import FastAPI\napp = FastAPI()\n",
    };
    applyStackNativeSafeguards(files, "python-service");
    expect(files["app/main.py"]).toContain("X-Content-Type-Options");
    expect(files["app/main.py"]).toContain("SlowAPIMiddleware");
    expect(files["requirements.txt"]).toContain("slowapi>=0.1.9,<1");
    expect(files["app/main.py"]).not.toMatch(/require_auth|Depends\(/);
    const python = getStackScaffold("python-service");
    const before = python["app/main.py"];
    hardenGeneratedProject(python, "python-service");
    expect(python["app/main.py"]).toBe(before);
  });
});

describe("runtime behavior notices", () => {
  it("reports observed payments and preserves the operator's own policy", () => {
    const files: Record<string, string> = {
      "src/billing.ts": "export const checkout = stripe.checkout.sessions;",
      "compliance/privacy-policy.md": "Operator notice",
    };
    applyRuntimeBehaviorNotice(
      files,
      contract({ monetizationRequirements: ["Subscriptions"] }),
    );
    expect(files["compliance/privacy-policy.md"]).toBe("Operator notice");
    const notice = files["compliance/RUNTIME_BEHAVIOR.md"] ?? "";
    expect(notice).toContain("Payments: found in src/billing.ts");
    expect(notice).not.toMatch(/\[x\]|certified|compliant/i);
    expect(
      runtimeBehaviorMismatch(
        notice,
        files,
        contract({
          monetizationRequirements: ["Subscriptions"],
        }),
      ),
    ).toBeNull();
    expect(
      runtimeBehaviorMismatch("This product is certified compliant.", files),
    ).toMatch(/does not match/);
  });

  it("records a conflict when the contract excludes AI but the source executes tools", () => {
    const files = {
      "src/agent.ts":
        "export async function executeTool(name: string) { return name; }",
    };
    const notice = renderRuntimeBehaviorNotice(
      files,
      contract({
        originalPrompt: "Build a task tracker with no AI.",
        productFamilies: ["frontend", "backend", "deployment"],
      }),
    );
    expect(notice).toContain(
      "the contract says this is not applicable, but this source shows it",
    );
  });
});

describe("vulnerability notification", () => {
  it("notifies for a pinned match and does not change production source", () => {
    const files = {
      "package.json": JSON.stringify({
        dependencies: { express: "5.1.0" },
      }),
      "src/server.ts": "export const app = 1;\n",
    };
    const next = applyVulnerabilityNotice(files, [
      {
        ecosystem: "npm",
        name: "express",
        version: "5.1.0",
        advisoryIds: ["GHSA-xxxx-xxxx-xxxx"],
      },
    ]);
    expect(next["src/server.ts"]).toBe(files["src/server.ts"]);
    expect(next["package.json"]).toBe(files["package.json"]);
    expect(next["compliance/VULNERABILITY_NOTICE.md"]).toContain(
      "Production was not modified",
    );
    expect(next["compliance/VULNERABILITY_NOTICE.md"]).toContain(
      "GHSA-xxxx-xxxx-xxxx",
    );
    const plan = planVulnerabilityNotification({
      files,
      advisories: [
        {
          ecosystem: "npm",
          name: "express",
          version: "5.1.0",
          advisoryIds: ["GHSA-xxxx-xxxx-xxxx"],
        },
      ],
    });
    expect(plan.impacts[0]?.confirmed).toBe(true);
  });

  it("does not confirm an unpinned range and removes a stale notice when nothing matches", () => {
    const files = {
      "package.json": JSON.stringify({ dependencies: { express: "^5.1.0" } }),
      "compliance/VULNERABILITY_NOTICE.md": "old notice",
    };
    const ranged = planVulnerabilityNotification({
      files,
      advisories: [
        {
          ecosystem: "npm",
          name: "express",
          version: "5.1.0",
          advisoryIds: ["GHSA-xxxx-xxxx-xxxx"],
        },
      ],
    });
    expect(ranged.impacts[0]?.confirmed).toBe(false);
    expect(ranged.notice).toContain("not confirmed");
    const cleared = applyVulnerabilityNotice(files, []);
    expect(cleared["compliance/VULNERABILITY_NOTICE.md"]).toBeUndefined();
    expect(cleared["package.json"]).toBe(files["package.json"]);
  });
});
