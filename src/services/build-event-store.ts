import { db } from "../db.js";
import { sql } from "drizzle-orm";
import { buildEventMatchesAttempt } from "../lib/buildRecovery.js";

export type StoredBuildEvent = {
  id: number;
  event: string;
  payload: unknown;
};

export async function appendBuildEvent(
  projectId: number,
  event: string,
  payload: unknown,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO build_events (project_id, event, payload)
    VALUES (${projectId}, ${event}, ${JSON.stringify(payload)}::jsonb)
  `);
}

export async function getBuildEventsSince(
  projectId: number,
  afterId = 0,
): Promise<StoredBuildEvent[]> {
  const rows = await db.execute<StoredBuildEvent>(sql`
    SELECT id, event, payload
    FROM build_events
    WHERE project_id = ${projectId} AND id > ${afterId}
    ORDER BY id ASC
  `);
  return rows as unknown as StoredBuildEvent[];
}

/**
 * Returns the newest persisted terminal event for a build, if one exists.
 * Build events are persisted before either runtime or Redis publication, so
 * this query safely closes the tiny replay-to-subscribe race window.
 */
export async function getLatestTerminalBuildEvent(
  projectId: number,
): Promise<StoredBuildEvent | null> {
  const rows = await db.execute<StoredBuildEvent>(sql`
    SELECT id, event, payload
    FROM build_events
    WHERE project_id = ${projectId}
      AND event IN ('done', 'error')
      AND id > COALESCE((SELECT MAX(id) FROM build_events
        WHERE project_id = ${projectId} AND event = 'build_claim'), 0)
    ORDER BY id DESC
    LIMIT 1
  `);
  const result = rows as unknown as StoredBuildEvent[];
  return result[0] ?? null;
}

export async function clearBuildEvents(projectId: number): Promise<void> {
  await db.execute(
    sql`DELETE FROM build_events WHERE project_id = ${projectId}`,
  );
}

/** New build claims are recorded atomically with their running-state transition. */
export async function getLatestBuildClaimAt(
  projectId: number,
): Promise<string | null> {
  const rows = await db.execute<{ claimedAt: string }>(sql`
    SELECT payload->>'claimedAt' AS "claimedAt" FROM build_events
    WHERE project_id = ${projectId} AND event = 'build_claim'
    ORDER BY id DESC LIMIT 1
  `);
  const result = rows as unknown as { claimedAt: string }[];
  return result[0]?.claimedAt ?? null;
}

/**
 * Read a bounded, durable history of task milestones for completed-build
 * visualisation. The customer has already passed ownership checks at route
 * level. Tokens/chunks are intentionally excluded from this read.
 */
export async function getBuildTaskMilestones(
  projectId: number,
): Promise<StoredBuildEvent[]> {
  const rows = await db.execute<
    StoredBuildEvent & { claimedAt: string | null }
  >(sql`
    WITH latest_claim AS (
      SELECT id, payload->>'claimedAt' AS "claimedAt"
      FROM build_events
      WHERE project_id = ${projectId} AND event = 'build_claim'
      ORDER BY id DESC LIMIT 1
    )
    SELECT id, event, payload, "claimedAt" FROM (
      SELECT stored.id, stored.event, stored.payload, claim."claimedAt"
      FROM build_events stored
      CROSS JOIN latest_claim claim
      WHERE stored.project_id = ${projectId}
        AND stored.id > claim.id
        AND stored.event = 'agent'
        AND stored.payload->>'agent' = 'Coder'
        AND stored.payload->>'type' IN ('coordination_status', 'task_complete', 'task_resume_skip')
      ORDER BY stored.id DESC LIMIT 1024
    ) milestones
    ORDER BY id ASC
  `);
  return (
    rows as unknown as (StoredBuildEvent & { claimedAt: string | null })[]
  )
    .filter((row) => buildEventMatchesAttempt(row.payload, row.claimedAt))
    .map(({ id, event, payload }) => ({ id, event, payload }));
}
