import { beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ refresh: vi.fn() }));
const clearCsrf = vi.hoisted(() => vi.fn());
vi.mock("../lib/auth.js", () => ({
  ensureFreshSession: vi.fn(),
  getAccessToken: () => null,
  browserSessionHeaders: () => ({ "x-appforge-browser-session": "active" }),
  refreshSession: auth.refresh,
}));
vi.mock("../lib/csrf.js", () => ({
  clearCsrfToken: clearCsrf,
  withCsrfHeaders: async (headers: Headers) => {
    headers.set("x-csrf-token", `test-token-${clearCsrf.mock.calls.length}`);
    return headers;
  },
}));
import { trpc } from "../utils/trpc.js";
const denied = {
  error: {
    message: "Not authenticated",
    code: -32001,
    data: { code: "UNAUTHORIZED", httpStatus: 401 },
  },
};
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
describe("mixed tRPC authentication failures", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    auth.refresh.mockReset();
    clearCsrf.mockClear();
  });
  it.each([401, 403])(
    "does not replay a batch of writes after HTTP %i",
    async (status) => {
      auth.refresh.mockResolvedValue({ user: { id: "owner" } });
      const failure =
        status === 401
          ? denied
          : {
              error: {
                message: "Tier limit reached",
                code: -32003,
                data: { code: "FORBIDDEN", httpStatus: 403 },
              },
            };
      const fetch = vi
        .spyOn(globalThis, "fetch")
        .mockReset()
        .mockImplementation(async () => response([failure, failure], status));
      const results = await Promise.allSettled([
        trpc.projects.create.mutate({
          title: "Appointments",
          description: "Build an appointment calendar",
        }),
        trpc.projects.resumeApprovedBuild.mutate({ projectId: 68 }),
      ]);
      for (const result of results) {
        expect(result).toMatchObject({
          status: "rejected",
          reason: { message: failure.error.message },
        });
      }
      expect(fetch).toHaveBeenCalledOnce();
      expect(String(fetch.mock.calls[0][0])).toContain("projects.create");
      expect(String(fetch.mock.calls[0][0])).toContain("resumeApprovedBuild");
      expect(auth.refresh).not.toHaveBeenCalled();
      expect(clearCsrf).toHaveBeenCalledTimes(status === 403 ? 1 : 0);
    },
  );
  it("retries a query with a fresh CSRF token after HTTP 403", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReset()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(response([{ result: { data: { id: 68 } } }]));
    await expect(trpc.projects.get.query({ id: 68 })).resolves.toEqual({
      id: 68,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(clearCsrf).toHaveBeenCalledOnce();
    expect(auth.refresh).not.toHaveBeenCalled();
    const tokens = fetch.mock.calls.map(([, options]) =>
      new Headers(options?.headers).get("x-csrf-token"),
    );
    expect(tokens).toEqual(["test-token-0", "test-token-1"]);
  });
  it("refreshes and retries only the denied query in an HTTP 207 batch", async () => {
    auth.refresh.mockResolvedValue({ user: { id: "owner" } });
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReset()
      .mockResolvedValueOnce(
        response([{ result: { data: null } }, denied], 207),
      )
      .mockResolvedValueOnce(response([{ result: { data: { id: 68 } } }]));
    const [user, project] = await Promise.all([
      trpc.auth.me.query(),
      trpc.projects.get.query({ id: 68 }),
    ]);
    expect(user).toBeNull();
    expect(project).toEqual({ id: 68 });
    expect(auth.refresh).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(fetch.mock.calls[1][0])).toContain("projects.get");
    expect(String(fetch.mock.calls[1][0])).not.toContain("auth.me");
  });
  it("does not loop when the refreshed session is still denied", async () => {
    auth.refresh.mockResolvedValue({ user: { id: "owner" } });
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReset()
      .mockImplementation(async () => response([denied], 207));
    await expect(trpc.projects.get.query({ id: 68 })).rejects.toThrow(
      "Not authenticated",
    );
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(auth.refresh).toHaveBeenCalledOnce();
  });
  it("does not replay a mutation after an operation-level authentication error", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReset()
      .mockImplementation(async () => response([denied], 207));
    await expect(
      trpc.projects.resumeApprovedBuild.mutate({ projectId: 68 }),
    ).rejects.toThrow("Not authenticated");
    expect(fetch).toHaveBeenCalledOnce();
    expect(auth.refresh).not.toHaveBeenCalled();
  });
  it("does not retry when session renewal fails", async () => {
    auth.refresh.mockResolvedValue(null);
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReset()
      .mockImplementation(async () => response([denied], 207));
    await expect(trpc.projects.get.query({ id: 68 })).rejects.toThrow(
      "Not authenticated",
    );
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("does not restart a cancelled read after delayed session renewal", async () => {
    let renew!: (value: { user: { id: string } }) => void;
    auth.refresh.mockImplementation(
      () =>
        new Promise((resolve) => {
          renew = resolve;
        }),
    );
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReset()
      .mockImplementation(async () => response([denied], 207));
    const controller = new AbortController();
    const query = trpc.projects.get.query(
      { id: 68 },
      { signal: controller.signal },
    );
    const rejected = expect(query).rejects.toThrow();
    await vi.waitFor(() => expect(auth.refresh).toHaveBeenCalledOnce());
    controller.abort();
    renew({ user: { id: "owner" } });
    await rejected;
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetch).toHaveBeenCalledOnce();
  });
});
