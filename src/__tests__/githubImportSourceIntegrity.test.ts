import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  buildActivityLabel,
  isProjectArtifactReady,
} from "../lib/buildStatus.js";

vi.mock("../db.js", () => ({}));

import { fetchRepoFiles } from "../routers/github.js";

describe("GitHub-imported products are not fake certified applications", () => {
  it("refuses partial imports and resolves the actual default branch", () => {
    const source = readFileSync("src/routers/github.ts", "utf8");
    expect(source).toContain("details.default_branch");
    expect(source).toContain("treeJson.truncated");
    expect(source).toContain("if (blobs.length > 150)");
    expect(source).not.toContain("blobs.slice(0, 150)");
    expect(source).toContain("markImported: true");
    expect(source).not.toContain('updateProjectStatus(projectId, "validated")');
  });

  it("pins both the tree and file contents to the same default-branch commit", async () => {
    const sourceCommitSha = "a".repeat(40);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ default_branch: "working/base" }))
      .mockResolvedValueOnce(
        Response.json({ object: { sha: sourceCommitSha } }),
      )
      .mockResolvedValueOnce(
        Response.json({
          tree: [{ path: "src/app.ts", type: "blob", size: 19 }],
        }),
      )
      .mockResolvedValueOnce(new Response("export const x = 1;"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      fetchRepoFiles("fixture-token", "owner", "repo"),
    ).resolves.toEqual({
      sourceCommitSha,
      files: { "src/app.ts": "export const x = 1;" },
    });
    expect(
      fetchMock.mock.calls.map(
        ([url]) => new URL(url).pathname + new URL(url).search,
      ),
    ).toEqual([
      "/repos/owner/repo",
      "/repos/owner/repo/git/ref/heads/working%2Fbase",
      `/repos/owner/repo/git/trees/${sourceCommitSha}?recursive=1`,
      `/repos/owner/repo/contents/src/app.ts?ref=${sourceCommitSha}`,
    ]);
    expect(
      fetchMock.mock.calls.every(([, init]) => init.redirect === "error"),
    ).toBe(true);
  });

  it("marks imported working source as not validated", () => {
    expect(
      buildActivityLabel({ status: "pending", buildStage: "generated" }),
    ).toBe("Imported source — validation required");
    expect(isProjectArtifactReady("pending")).toBe(false);
    const db = readFileSync("src/db.ts", "utf8");
    expect(db).toContain("options.markImported");
    expect(db).toContain('buildStage: "generated"');
  });
});
