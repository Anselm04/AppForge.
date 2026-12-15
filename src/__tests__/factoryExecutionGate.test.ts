import { GENERATED_PRODUCT_ASSURANCE_POLICY } from "../lib/requirementManifest.js";
import { runnerSourceSha256 } from "../lib/runnerSourceDigest.js";
import { describe, expect, it } from "vitest";
import { assessFactoryExecution } from "../lib/factoryExecutionGate.js";

describe("one application factory execution gate", () => {
  it("rejects successful structure, syntax or unproven stages", () => {
    for (const stage of [
      "structure",
      "python_syntax",
      "tests",
      "install",
      "build",
      "",
    ]) {
      const decision = assessFactoryExecution({ passed: true, stage });
      expect(decision.state, stage).toBe("source_only");
      expect(decision.verified, stage).toBe(false);
    }
  });

  it("requires passing native execution evidence rather than an AI success claim", () => {
    expect(
      assessFactoryExecution({ passed: true, stage: "runtime" }).verified,
    ).toBe(true);
    expect(
      assessFactoryExecution({ passed: true, stage: "docker_node" }).verified,
    ).toBe(true);
    expect(
      assessFactoryExecution({ passed: true, stage: "isolated_runtime" })
        .verified,
    ).toBe(true);
    expect(
      assessFactoryExecution({ passed: true, stage: "unknown" }).verified,
    ).toBe(false);
    expect(
      assessFactoryExecution({ passed: false, stage: "runtime" }).verified,
    ).toBe(false);
  });

  it("preserves actionable failure errors for downstream factory stages", () => {
    expect(
      assessFactoryExecution({
        passed: false,
        stage: "runtime",
        errors: ["Port 3000 did not respond"],
      }),
    ).toEqual({
      state: "failed",
      verified: false,
      reason: "Port 3000 did not respond",
      stage: "runtime",
    });
  });
});

it("requires exact persisted source and stack when authorizing an artifact", () => {
  const artifact = {
    files: { "index.html": "<main>Example</main>", "package-lock.json": "{}" },
    techStack: "static-html",
  };
  const legacy = { passed: true, stage: "isolated_runtime" };
  const evidence = {
    ...legacy,
    sourceBinding: {
      sha256: runnerSourceSha256(artifact.files),
      policyVersion: GENERATED_PRODUCT_ASSURANCE_POLICY,
      techStack: artifact.techStack,
    },
  };

  expect(assessFactoryExecution(evidence, artifact).verified).toBe(true);
  expect(assessFactoryExecution(legacy, artifact).verified).toBe(false);
  expect(
    assessFactoryExecution(
      {
        ...evidence,
        sourceBinding: {
          ...evidence.sourceBinding,
          policyVersion: "superseded",
        },
      },
      artifact,
    ).verified,
  ).toBe(false);
  expect(
    assessFactoryExecution(evidence, { ...artifact, techStack: "react-node" })
      .verified,
  ).toBe(false);
  expect(
    assessFactoryExecution(evidence, {
      ...artifact,
      files: {
        ...artifact.files,
        "package-lock.json": '{"lockfileVersion":3}',
      },
    }).verified,
  ).toBe(false);
});
