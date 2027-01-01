import { expect, it } from "vitest";
import {
  artifactCredential,
  canStartRepair,
  type RepairAuthority,
} from "../services/repairPermission.js";

const scope = {
  projectId: 17,
  userId: 23,
  snapshotId: 7,
  sha256: "f".repeat(64),
};

const authority: RepairAuthority = {
  mayRepair: async () => true,
  authorizeArtifact: async () => ({
    ...scope,
    expiresAt: Date.now() + 30000,
    token: "offline-fixture",
  }),
};

it("refuses missing or unavailable permission before a repair", async () => {
  expect(await canStartRepair(undefined, scope)).toBe(false);
  const unavailable = async (): Promise<never> => {
    throw new Error("private vault detail");
  };
  const down = {
    mayRepair: unavailable,
    authorizeArtifact: unavailable,
  };
  expect(await canStartRepair(down, scope)).toBe(false);
  expect(await artifactCredential(down, scope)).toBeNull();
});

it("binds deployment to the customer and immutable repair", async () => {
  for (const change of [
    { userId: 3 },
    { projectId: 3 },
    { snapshotId: 3 },
    { sha256: "a".repeat(64) },
    { expiresAt: 1 },
    { expiresAt: Number.NaN },
    { token: " " },
    { teamId: "invalid" },
  ]) {
    const changed = {
      ...authority,
      authorizeArtifact: async () => ({
        ...scope,
        token: "offline-fixture",
        expiresAt: Date.now() + 30000,
        ...change,
      }),
    };
    expect(await artifactCredential(changed, scope)).toBeNull();
  }
  expect(await artifactCredential(authority, scope)).toEqual({
    token: "offline-fixture",
  });
});
