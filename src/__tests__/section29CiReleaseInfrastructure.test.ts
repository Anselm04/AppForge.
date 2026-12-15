import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());
import { deployProject } from "../services/deployer.js";

function workflow(path: string): string {
  return readFileSync(path, "utf8");
}

describe("#29 CI and Release Infrastructure", () => {
  it("makes product-factory validation an explicit release prerequisite", () => {
    const ci = workflow(".github/workflows/ci.yml");

    expect(ci).toContain("product_factory_validation:");
    expect(ci).toContain("name: Product Factory Validation");
    expect(ci).toContain("src/lib/__tests__/productContract.test.ts");
    expect(ci).toContain("src/lib/__tests__/productPlan.test.ts");
    expect(ci).toContain("src/__tests__/researchSystem.test.ts");
    expect(ci).toContain("src/__tests__/researchEvidence.test.ts");
    expect(ci).toContain("src/lib/__tests__/generatedProjectStructure.test.ts");
    expect(ci).toContain("src/lib/__tests__/codeGeneration.test.ts");
    expect(ci).toContain("src/lib/__tests__/incompleteProduct.test.ts");
    expect(ci).toContain("src/__tests__/productionIsolation.test.ts");
    expect(ci).toContain("src/__tests__/generatedSecurity.test.ts");
    expect(ci).toContain("src/__tests__/section24RecoveryRollback.test.ts");
    expect(ci).toContain("src/__tests__/selfHealingRecoveryGuardrails.test.ts");
    expect(ci).toContain(
      "needs: [lint, typecheck, test, security, product_factory_validation]",
    );
    expect(ci).toContain(
      "needs: [lint, typecheck, test, security, product_factory_validation, build]",
    );
    expect(ci).toContain(
      'test "${{ needs.product_factory_validation.result }}" = success',
    );
  });

  it("requires SHA-256 integrity evidence for CI and preview artifacts", () => {
    const ci = workflow(".github/workflows/ci.yml");
    const preview = workflow(".github/workflows/deploy-preview.yml");

    for (const source of [ci, preview]) {
      expect(source).toContain("SHA256SUMS.txt");
      expect(source).toContain("sha256sum -c SHA256SUMS.txt");
    }
    expect(ci).toContain("build-output-${{ github.sha }}");
    expect(preview).toContain(
      "preview-build-${{ github.event.pull_request.head.sha }}",
    );
  });

  it("boots a real hermetic PR preview runtime instead of claiming Vercel deployed it", () => {
    const preview = workflow(".github/workflows/deploy-preview.yml");

    expect(preview).toContain(
      "Boot exact PR preview deployment and require liveness",
    );
    expect(preview).toContain("node dist/server.js");
    expect(preview).toContain("http://127.0.0.1:3200/api/health/live");
    expect(preview).not.toContain(
      "Vercel GitHub app handles preview URLs for this PR",
    );
  });

  it("blocks production unless exact-sha CI and security evidence are green", () => {
    const production = workflow(".github/workflows/deploy-production.yml");

    expect(production).toContain("actions: read");
    expect(production).toContain(
      "Require successful exact-SHA CI and security evidence",
    );
    expect(production).toContain(
      'require_workflow_success "ci.yml" "CI Pipeline"',
    );
    expect(production).toContain(
      'require_workflow_success "security.yml" "Security Scanning"',
    );
    expect(production).toContain("select(.head_sha == $sha)");
    expect(production).toContain(
      '[ "$status" = "completed" ] && [ "$conclusion" = "success" ]',
    );
    expect(production).toContain(
      "No successful completed $label run found for exact release SHA $RELEASE_SHA.",
    );
    expect(production).toContain("Refuse stale release SHA");
    expect(production).toContain("Refuse stale deploy SHA");
    expect(production).toContain("Verify Fly is running the released commit");
    expect(production).not.toContain("continue-on-error: true");
  });

  it("requires the current main commit's latest authentic Supabase result before either production deploy", () => {
    for (const path of [
      ".github/workflows/deploy-production.yml",
      ".github/workflows/deploy.yml",
    ]) {
      const source = workflow(path);
      expect(source).toContain("checks: read");
      expect(source).toMatch(
        /Reconfirm exact-SHA Supabase Preview evidence before deploy[\s\S]+run: bash scripts\/verify-supabase-release-check\.sh/,
      );
    }

    const sha = "a".repeat(40);
    const stale = "b".repeat(40);
    const success = {
      id: 1,
      app: { id: 330661 },
      name: "Supabase Preview",
      head_sha: sha,
      status: "completed",
      conclusion: "success",
    };
    const directory = mkdtempSync(join(tmpdir(), "appforge-release-check-"));
    try {
      writeFileSync(
        join(directory, "gh"),
        [
          "#!/bin/bash",
          'case "$2" in',
          '  /repos/test/appforge/git/ref/heads/main) printf "%s" "$FIXTURE_MAIN_SHA" ;;',
          '  /repos/test/appforge/commits/"$FIXTURE_MAIN_SHA"/check-runs[?]*)',
          '    test "$FIXTURE_GITHUB_ERROR" != 1 || exit 1',
          '    printf "%s" "$FIXTURE_CHECKS" ;;',
          "  *) exit 1 ;;",
          "esac",
        ].join("\n"),
        { mode: 0o700 },
      );
      const verify = (checks: unknown[], mainSha = sha, apiError = false) =>
        spawnSync("bash", ["scripts/verify-supabase-release-check.sh", sha], {
          env: {
            ...process.env,
            PATH: directory + ":" + process.env.PATH,
            GITHUB_REPOSITORY: "test/appforge",
            FIXTURE_MAIN_SHA: mainSha,
            FIXTURE_CHECKS: JSON.stringify({
              total_count: checks.length,
              check_runs: checks,
            }),
            FIXTURE_GITHUB_ERROR: apiError ? "1" : "0",
          },
          encoding: "utf8",
        });

      expect(verify([success]).status).toBe(0);
      for (const checks of [
        [],
        [{ ...success, head_sha: stale }],
        [{ ...success, app: { id: 42 } }],
        [{ ...success, conclusion: "skipped" }],
        [{ ...success, status: "in_progress", conclusion: null }],
        [success, { ...success, id: 2, conclusion: "failure" }],
      ]) {
        expect(verify(checks).status).toBe(1);
      }
      expect(verify([success], stale).status).toBe(1);
      expect(verify([success], sha, true).status).toBe(1);
    } finally {
      rmSync(directory, { recursive: true });
    }
  });

  it("never redirects unconfigured previews to the retired Fly hostname", async () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("CORS_ORIGIN", "");
    await expect(
      deployProject({
        destination: "preview",
        projectName: "No Fly Preview",
        projectId: 29,
        files: { "package.json": "{}" },
      }),
    ).rejects.toThrow("Preview URL is not configured");

    vi.stubEnv("APP_URL", "https://appforge.example.test");
    await expect(
      deployProject({
        destination: "preview",
        projectName: "Host Independent",
        projectId: 29,
        files: { "package.json": "{}" },
      }),
    ).resolves.toMatchObject({
      destination: "preview",
      url: "https://appforge.example.test/apps/29",
    });
  });

  it("rejects an unsafe or malformed preview origin", async () => {
    vi.stubEnv("APP_URL", "https://someone:secret@appforge.example.test/path");
    await expect(
      deployProject({
        destination: "preview",
        projectName: "Invalid Preview",
        projectId: 29,
        files: { "package.json": "{}" },
      }),
    ).rejects.toThrow("Preview URL must be an HTTP(S) origin");
  });

  it("keeps the real AppForge preview deployment path deterministic", async () => {
    await expect(
      deployProject({
        destination: "preview",
        projectName: "Section 29 Preview",
        projectId: 29,
        previewBaseUrl: "https://preview.example.test/",
        files: {
          "package.json": "{}",
        },
      }),
    ).resolves.toEqual({
      destination: "preview",
      url: "https://preview.example.test/apps/29",
    });

    await expect(
      deployProject({
        destination: "preview",
        projectName: "Missing Project",
        previewBaseUrl: "https://preview.example.test",
        files: {
          "package.json": "{}",
        },
      }),
    ).rejects.toThrow(/projectId required for preview deploy/i);
  });
});
