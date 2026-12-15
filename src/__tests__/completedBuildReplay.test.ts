import { randomBytes } from "node:crypto";
import { get, type Server } from "node:http";
import { once } from "node:events";
import express from "express";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readSseBody } from "../lib/authedSse.js";

const fixtures = vi.hoisted(() => ({
  execute: vi.fn(),
  artifact: vi.fn(async () => null),
}));
vi.mock("../db.js", () => ({
  db: { execute: fixtures.execute },
  getCurrentArtifact: fixtures.artifact,
  getProjectById: async (id: number) => ({
    userId: id === 2 ? 200 : 100,
    status: "validated",
    generatedFiles: { "src/index.ts": "export const fixture = true;" },
  }),
}));

import buildRouter from "../routes/build.js";
import { appendBuildEvent } from "../services/build-event-store.js";

const testUrl = process.env.APPFORGE_MANAGER_TEST_DATABASE_URL;
if (testUrl) {
  const url = new URL(testUrl);
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.pathname !== "/appforge_manager_test"
  ) {
    throw new Error(
      "Completed-build replay requires a local disposable database",
    );
  }
}

const oldAttempt = "2026-01-01T00:00:00.000Z";
const currentAttempt = "2026-01-02T00:00:00.000Z";

function task(
  taskId: string,
  type = "task_complete",
  attemptCreatedAt = currentAttempt,
) {
  return { agent: "Coder", type, attemptCreatedAt, payload: { taskId } };
}

describe.runIf(Boolean(testUrl))(
  "completed-build replay over HTTP and PostgreSQL",
  () => {
    const schema = `completed_replay_${randomBytes(8).toString("hex")}`;
    let admin: ReturnType<typeof postgres>;
    let client: ReturnType<typeof postgres>;
    let server: Server;
    let port: number;
    beforeAll(async () => {
      admin = postgres(testUrl!, { max: 1, connect_timeout: 5 });
      await admin.unsafe(`CREATE SCHEMA "${schema}"`);
      client = postgres(testUrl!, {
        max: 4,
        connection: { search_path: schema },
      });
      const database = drizzle(client);
      fixtures.execute.mockImplementation((query) => database.execute(query));
      await client`CREATE TABLE build_events (
      id bigserial PRIMARY KEY,
      project_id integer NOT NULL,
      event text NOT NULL,
      payload jsonb NOT NULL
    )`;

      await appendBuildEvent(1, "build_claim", { claimedAt: oldAttempt });
      await appendBuildEvent(
        1,
        "agent",
        task("old-claim", "task_complete", oldAttempt),
      );
      await appendBuildEvent(1, "build_claim", { claimedAt: currentAttempt });
      await appendBuildEvent(
        1,
        "agent",
        task("late-old-worker", "task_complete", oldAttempt),
      );
      await appendBuildEvent(1, "agent", task("api", "coordination_status"));
      await appendBuildEvent(1, "agent", task("private-chunk", "chunk"));
      await appendBuildEvent(1, "agent", task("api"));
      await appendBuildEvent(1, "agent", task("storage", "task_resume_skip"));
      await appendBuildEvent(2, "build_claim", { claimedAt: currentAttempt });
      await appendBuildEvent(2, "agent", task("other-tenant"));
      await appendBuildEvent(3, "agent", task("no-claim"));

      const app = express();
      // Inject only the authentication result. The real route checks ownership.
      app.use((req, _res, next) => {
        const id = Number(req.get("X-Fixture-User"));
        if (id) Object.assign(req, { user: { id } });
        next();
      });
      app.use("/api/build", buildRouter);
      server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("No fixture port");
      port = address.port;
    });

    afterAll(async () => {
      if (server) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      await client?.end({ timeout: 5 });
      if (admin) {
        try {
          await admin.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
        } finally {
          await admin.end({ timeout: 5 });
        }
      }
    });

    async function reopen(projectId: number, userId?: number) {
      const reply = await new Promise<{
        status: number | undefined;
        body: string;
      }>((resolve, reject) => {
        const request = get(
          {
            host: "127.0.0.1",
            port,
            path: `/api/build/${projectId}`,
            headers: userId ? { "X-Fixture-User": String(userId) } : {},
          },
          (response) => {
            let body = "";
            response.setEncoding("utf8");
            response.on("data", (chunk: string) => {
              body += chunk;
            });
            response.on("error", reject);
            response.on("end", () =>
              resolve({ status: response.statusCode, body }),
            );
          },
        );
        request.on("error", reject);
      });
      const frames: { event: string; payload: unknown }[] = [];
      if (reply.status === 200) {
        await readSseBody(new Response(reply.body).body!, (event, raw) => {
          frames.push({ event, payload: JSON.parse(raw) });
        });
      }
      return { status: reply.status, frames };
    }

    it("replays only current-claim milestones to the owner before the reused done event", async () => {
      const before = await client`SELECT count(*) AS count FROM build_events`;
      const replies = await Promise.all(
        Array.from({ length: 10 }, () => reopen(1, 100)),
      );
      for (const reply of replies) {
        expect(reply.status).toBe(200);
        expect(reply.frames).toEqual([
          { event: "agent", payload: task("api", "coordination_status") },
          { event: "agent", payload: task("api") },
          { event: "agent", payload: task("storage", "task_resume_skip") },
          {
            event: "done",
            payload: expect.objectContaining({
              projectId: 1,
              reused: true,
              executionVerified: false,
            }),
          },
        ]);
      }
      expect(await client`SELECT count(*) AS count FROM build_events`).toEqual(
        before,
      );
    });

    it("denies cross-tenant and unauthenticated requests before querying history", async () => {
      fixtures.execute.mockClear();
      expect((await reopen(2, 100)).status).toBe(404);
      expect((await reopen(1)).status).toBe(401);
      expect(fixtures.execute).not.toHaveBeenCalled();
    });

    it("returns only the terminal frame when no build claim exists", async () => {
      const reply = await reopen(3, 100);
      expect(reply.frames.map(({ event }) => event)).toEqual(["done"]);
    });

    it("keeps the reused terminal event during a database disconnect and replays after reconnect", async () => {
      await client.end({ timeout: 5 });
      const during = await reopen(1, 100);
      expect(during.frames.map(({ event }) => event)).toEqual(["done"]);

      client = postgres(testUrl!, {
        max: 4,
        connection: { search_path: schema },
      });
      const database = drizzle(client);
      fixtures.execute.mockImplementation((query) => database.execute(query));
      const recovered = await reopen(1, 100);
      expect(recovered.frames.map(({ event }) => event)).toEqual([
        "agent",
        "agent",
        "agent",
        "done",
      ]);
    });

    it("bounds long histories to the newest 1,024 milestones, in event order", async () => {
      await appendBuildEvent(4, "build_claim", { claimedAt: currentAttempt });
      await client`INSERT INTO build_events (project_id, event, payload)
      SELECT 4, 'agent', jsonb_build_object('agent', 'Coder', 'type', 'task_complete',
        'payload', jsonb_build_object('taskId', id::text))
      FROM generate_series(1, 1030) AS events(id)
      ORDER BY id`;
      const reply = await reopen(4, 100);
      expect(reply.frames).toHaveLength(1025);
      expect(reply.frames[0]).toMatchObject({
        event: "agent",
        payload: { payload: { taskId: "7" } },
      });
      expect(reply.frames[1023]).toMatchObject({
        event: "agent",
        payload: { payload: { taskId: "1030" } },
      });
      expect(reply.frames[1024].event).toBe("done");
    });
  },
);
