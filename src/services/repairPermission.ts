type Scope = { projectId: number; userId: number };
type Artifact = Scope & { snapshotId: number; sha256: string };

export type RepairAuthority = {
  mayRepair(scope: Scope): Promise<boolean>;
  authorizeArtifact(scope: Artifact): Promise<
    | (Artifact & {
        expiresAt: number;
        token: string;
        teamId?: string;
      })
    | null
  >;
};

export async function canStartRepair(
  authority: RepairAuthority | undefined,
  scope: Scope,
): Promise<boolean> {
  if (!authority) return false;
  try {
    return (await authority.mayRepair({ ...scope })) === true;
  } catch {
    return false;
  }
}

export async function artifactCredential(
  authority: RepairAuthority,
  scope: Artifact,
): Promise<{ token: string; teamId?: string } | null> {
  try {
    const grant = await authority.authorizeArtifact({ ...scope });
    if (
      !grant ||
      grant.projectId !== scope.projectId ||
      grant.userId !== scope.userId ||
      grant.snapshotId !== scope.snapshotId ||
      !/^[a-f0-9]{64}$/.test(scope.sha256) ||
      grant.sha256 !== scope.sha256 ||
      !Number.isSafeInteger(grant.expiresAt) ||
      grant.expiresAt <= Date.now() ||
      typeof grant.token !== "string" ||
      !grant.token.trim() ||
      (grant.teamId !== undefined && !/^team_[a-zA-Z0-9]+$/.test(grant.teamId))
    ) {
      return null;
    }
    return { token: grant.token, teamId: grant.teamId };
  } catch {
    // Never copy a provider or vault exception into customer-visible evidence.
    return null;
  }
}
