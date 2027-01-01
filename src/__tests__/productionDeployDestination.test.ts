import { describe, expect, it } from "vitest";
import {
  assertCustomerDeployAuthorized,
  prepareProductionFiles,
} from "../services/productionAutoDeploy.js";
import type { ProductContract } from "../lib/productContract.js";
import { getStackScaffold } from "../services/stackScaffolds.js";

const contract: ProductContract = {
  version: 2,
  originalPrompt: "Build a multi-tenant admin API with login",
  productType: "api",
  productFamilies: ["backend", "database", "auth"],
  targetUsers: ["members", "admins"],
  userRoles: ["member", "admin"],
  coreWorkflows: ["sign in", "manage tenant records"],
  functionalRequirements: [
    {
      id: "REQ-001",
      text: "Authenticated users can access only their tenant",
      category: "security",
      priority: "must",
    },
  ],
  nonFunctionalRequirements: ["secure by default"],
  dataModels: ["User", "Tenant"],
  integrations: [],
  securityRequirements: [
    "Require authentication, tenant isolation, and admin authorization",
  ],
  deploymentRequirements: ["deploy securely"],
  monetizationRequirements: [],
  selectedTechnologyStack: "api-service",
  researchRequirements: [],
  runtimeRequirements: ["HTTP service"],
  secondaryCapabilities: [
    "authentication",
    "database",
    "administration",
    "teams",
  ],
  intentConfidence: 1,
  canonicalInterpretation: "Secure multi-tenant admin API",
};

describe("production deploy destination contract", () => {
  it("requires the customer's own provider authorization, never a platform Fly token", () => {
    let message = "";
    try {
      assertCustomerDeployAuthorized({ destination: "vercel" });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain(
      "requires the customer's own Vercel authorization",
    );
    expect(message).not.toContain("FLY_API_TOKEN");
  });

  it("accepts a customer-supplied Vercel authorization and rejects a blank one", () => {
    expect(() =>
      assertCustomerDeployAuthorized({
        destination: "vercel",
        vercelAuthorization: { token: "customer-token" },
      }),
    ).not.toThrow();
    expect(() =>
      assertCustomerDeployAuthorized({
        destination: "vercel",
        vercelAuthorization: { token: "   " },
      }),
    ).toThrow("requires the customer's own Vercel authorization");
  });

  it("fails closed for a destination with no customer-owned implementation", () => {
    expect(() =>
      assertCustomerDeployAuthorized({ destination: "fly" }),
    ).toThrow(
      "Production destination fly has no customer-owned deployment implementation",
    );
    expect(() =>
      assertCustomerDeployAuthorized({ destination: "netlify" }),
    ).toThrow("no customer-owned deployment implementation");
  });

  it("records the customer destination in the production manifest", () => {
    const scaffold = {
      ...getStackScaffold("api-service", "api"),
      "migrations/001_init.sql":
        "create table if not exists app_tenant (id uuid);",
    };
    const files = prepareProductionFiles(scaffold, "api-service", contract);
    const manifest = JSON.parse(files["appforge.production.json"] ?? "{}");
    expect(manifest.destination).toBe("vercel");

    const flyManifest = JSON.parse(
      prepareProductionFiles(
        scaffold,
        "api-service",
        contract,
        undefined,
        "fly",
      )["appforge.production.json"] ?? "{}",
    );
    expect(flyManifest.destination).toBe("fly");
  });
});
