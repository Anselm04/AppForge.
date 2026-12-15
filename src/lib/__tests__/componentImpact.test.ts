import { describe, expect, it } from "vitest";
import {
  componentImpactNotices,
  componentInventoryEvidence,
} from "../componentImpact.js";

const sha = (digit: string) => digit.repeat(64);

describe("shared component impact", () => {
  it("maps a pinned version to each affected artifact without naming other customers", () => {
    const files = {
      "package.json": JSON.stringify({ dependencies: { express: "5.1.0" } }),
      "src/server.ts": "export const marker = 'keep';\n",
    };
    const before = files["src/server.ts"];
    const inventory = componentInventoryEvidence({
      artifactSha256: sha("a"),
      files,
    });
    expect(files["src/server.ts"]).toBe(before);
    expect(inventory.components).toEqual([
      {
        ecosystem: "npm",
        name: "express",
        version: "5.1.0",
        manifestPath: "package.json",
      },
    ]);
    expect(JSON.stringify(inventory)).not.toMatch(/email|@/);

    const notices = componentImpactNotices({
      records: [
        {
          projectId: 11,
          artifactSha256: sha("a"),
          components: inventory.components,
        },
        {
          projectId: 22,
          artifactSha256: sha("b"),
          components: inventory.components,
        },
        {
          projectId: 33,
          artifactSha256: sha("c"),
          components: [{ ...inventory.components[0]!, version: "4.18.2" }],
        },
      ],
      advisories: [
        {
          ecosystem: "npm",
          name: "express",
          version: "5.1.0",
          advisoryIds: ["GHSA-xxxx-xxxx-xxxx"],
        },
      ],
      verifiedFixes: [
        {
          ecosystem: "npm",
          name: "express",
          affectedVersion: "5.1.0",
          fixedVersion: "5.1.1",
          evidence: "Registry advisory marks 5.1.1 fixed.",
        },
      ],
    });
    expect(notices.map((notice) => notice.projectId)).toEqual([11, 22]);
    expect(notices[0]?.text).toContain("Project 11");
    expect(notices[0]?.text).not.toContain("Project 22");
    expect(notices[0]?.text).toContain("Production was not changed");
    expect(notices[0]?.productionChange).toBe("none");
    expect(notices[0]?.customerCost).toBe("none");
    expect(notices[0]?.proposal).toEqual({
      status: "verified_fix",
      fixedVersion: "5.1.1",
      evidence: "Registry advisory marks 5.1.1 fixed.",
    });
    expect(notices[0]?.text).toContain("does not apply it");
  });

  it("does not treat an unpinned range or an unevidenced fix as confirmed", () => {
    const inventory = componentInventoryEvidence({
      artifactSha256: sha("d"),
      files: {
        "package.json": JSON.stringify({ dependencies: { express: "^5.1.0" } }),
      },
    });
    expect(inventory.components[0]?.version).toBeNull();
    const notices = componentImpactNotices({
      records: [
        {
          projectId: 7,
          artifactSha256: sha("d"),
          components: inventory.components,
        },
      ],
      advisories: [
        {
          ecosystem: "npm",
          name: "express",
          version: "5.1.0",
          advisoryIds: ["GHSA-xxxx-xxxx-xxxx"],
        },
      ],
      verifiedFixes: [
        {
          ecosystem: "npm",
          name: "express",
          affectedVersion: "5.1.0",
          fixedVersion: "5.1.1",
          evidence: "   ",
        },
      ],
    });
    expect(notices[0]?.confirmed).toBe(false);
    expect(notices[0]?.proposal).toEqual({ status: "no_verified_fix" });
    expect(notices[0]?.text).toContain("not confirmed");
  });
});
