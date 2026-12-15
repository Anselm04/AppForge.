import {
  exactPinnedVersion,
  readManifestPackages,
  type RecordedVulnerability,
} from "./vulnerabilityNotification.js";

export type InventoryComponent = {
  ecosystem: RecordedVulnerability["ecosystem"];
  name: string;
  version: string | null;
  manifestPath: string;
};

export type ComponentInventoryRecord = {
  projectId: number;
  artifactSha256: string;
  components: InventoryComponent[];
};

export type VerifiedComponentFix = {
  ecosystem: RecordedVulnerability["ecosystem"];
  name: string;
  affectedVersion: string;
  fixedVersion: string;
  evidence: string;
};

export type ComponentImpactNotice = {
  projectId: number;
  artifactSha256: string;
  ecosystem: RecordedVulnerability["ecosystem"];
  name: string;
  version: string | null;
  advisoryIds: string[];
  confirmed: boolean;
  productionChange: "none";
  customerCost: "none";
  proposal:
    | { status: "no_verified_fix" }
    | { status: "verified_fix"; fixedVersion: string; evidence: string };
  text: string;
};

function sameName(left: string, right: string, ecosystem: string): boolean {
  return ecosystem === "PyPI"
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

/** Pinned and unpinned manifest entries for one artifact. No customer identity. */
export function componentInventoryEvidence(input: {
  artifactSha256: string;
  files: Record<string, string>;
}): { artifactSha256: string; components: InventoryComponent[] } {
  const components = readManifestPackages(input.files).map((item) => ({
    ecosystem: item.ecosystem,
    name: item.name,
    version: exactPinnedVersion(item.spec),
    manifestPath: item.manifestPath,
  }));
  components.sort((left, right) =>
    `${left.ecosystem}:${left.name}`.localeCompare(
      `${right.ecosystem}:${right.name}`,
    ),
  );
  return { artifactSha256: input.artifactSha256, components };
}

function verifiedFixFor(
  fixes: readonly VerifiedComponentFix[],
  component: InventoryComponent,
): VerifiedComponentFix | null {
  if (!component.version) return null;
  const match = fixes.find(
    (fix) =>
      fix.ecosystem === component.ecosystem &&
      sameName(fix.name, component.name, component.ecosystem) &&
      fix.affectedVersion.replace(/^v/, "") === component.version &&
      fix.fixedVersion.trim() !== "" &&
      fix.fixedVersion.replace(/^v/, "") !== component.version &&
      fix.evidence.trim() !== "",
  );
  return match ?? null;
}

/**
 * Match shared component versions to artifacts.
 * Each notice names only its own project. Nothing here edits files or spends money.
 */
export function componentImpactNotices(input: {
  records: readonly ComponentInventoryRecord[];
  advisories?: readonly RecordedVulnerability[] | null;
  verifiedFixes?: readonly VerifiedComponentFix[] | null;
}): ComponentImpactNotice[] {
  const advisories = (input.advisories ?? []).filter(
    (advisory) => advisory.advisoryIds.length > 0 && advisory.name.trim(),
  );
  const fixes = input.verifiedFixes ?? [];
  const notices: ComponentImpactNotice[] = [];
  for (const record of input.records) {
    if (!/^[0-9a-f]{64}$/i.test(record.artifactSha256)) continue;
    for (const component of record.components) {
      const advisory = advisories.find(
        (item) =>
          item.ecosystem === component.ecosystem &&
          sameName(item.name, component.name, component.ecosystem) &&
          (component.version === null ||
            item.version.replace(/^v/, "") === component.version),
      );
      if (!advisory) continue;
      const confirmed =
        component.version !== null &&
        advisory.version.replace(/^v/, "") === component.version;
      const fix = confirmed ? verifiedFixFor(fixes, component) : null;
      const proposal = fix
        ? {
            status: "verified_fix" as const,
            fixedVersion: fix.fixedVersion.replace(/^v/, ""),
            evidence: fix.evidence.trim(),
          }
        : { status: "no_verified_fix" as const };
      const advisoryIds = [...new Set(advisory.advisoryIds)].sort();
      const lines = [
        `Project ${record.projectId}, artifact ${record.artifactSha256}.`,
        confirmed
          ? `${component.name} ${component.version} (${component.ecosystem}) matches ${advisoryIds.join(", ")}.`
          : `${component.name} is not an exact pin (${component.manifestPath}). Advisory ${advisoryIds.join(", ")} was recorded for ${advisory.version}; impact is not confirmed.`,
        "Production was not changed. No customer charge was created.",
        proposal.status === "verified_fix"
          ? `An independently recorded fix is ${proposal.fixedVersion}. Evidence: ${proposal.evidence}. This notice does not apply it.`
          : "No independently verified fix is recorded for this version.",
      ];
      notices.push({
        projectId: record.projectId,
        artifactSha256: record.artifactSha256,
        ecosystem: component.ecosystem,
        name: component.name,
        version: component.version,
        advisoryIds,
        confirmed,
        productionChange: "none",
        customerCost: "none",
        proposal,
        text: lines.join(" "),
      });
    }
  }
  return notices;
}
