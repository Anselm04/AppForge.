import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyEmailCode = vi.hoisted(() => vi.fn());
vi.mock("../lib/supabase-client.js", () => ({
  supabaseClient: {
    verifyEmailCode,
    signOut: vi.fn().mockResolvedValue({}),
  },
}));
vi.mock("../lib/supabase.js", () => ({
  supabase: { auth: { signOut: vi.fn().mockResolvedValue({ error: null }) } },
}));

import { getSession, signOut, verifyEmailCode as verify } from "../lib/auth.js";

describe("email code verification", () => {
  beforeEach(() => {
    verifyEmailCode.mockReset();
    signOut();
  });

  it("rejects an invalid code before calling the provider", async () => {
    await expect(verify("customer@example.invalid", "12ab56")).rejects.toThrow(
      /six-digit/i,
    );
    expect(verifyEmailCode).not.toHaveBeenCalled();
    expect(getSession()).toBeNull();
  });

  it("rejects expired and invalid provider codes without creating a session", async () => {
    verifyEmailCode.mockRejectedValue(
      new Error("Token has expired or is invalid"),
    );
    await expect(verify("customer@example.invalid", "111111")).rejects.toThrow(
      /expired or is invalid/i,
    );
    expect(getSession()).toBeNull();
  });

  it("rejects a reused code after the first verification succeeds", async () => {
    verifyEmailCode
      .mockResolvedValueOnce({
        access_token: "first-token",
        refresh_token: "refresh-1",
        user: { id: "user-1", email: "customer@example.invalid" },
      })
      .mockRejectedValueOnce(new Error("Token has expired or is invalid"));
    const session = await verify("customer@example.invalid", "222222", "email");
    expect(session.user.id).toBe("user-1");
    await expect(
      verify("customer@example.invalid", "222222", "email"),
    ).rejects.toThrow(/expired or is invalid/i);
    expect(getSession()?.user.id).toBe("user-1");
    expect(verifyEmailCode).toHaveBeenCalledTimes(2);
  });

  it("rejects a concurrent verification of the same email", async () => {
    let release: (value: unknown) => void = () => undefined;
    verifyEmailCode.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = verify("customer@example.invalid", "333333");
    await expect(verify("customer@example.invalid", "333333")).rejects.toThrow(
      /already in progress/i,
    );
    release({
      access_token: "concurrent-token",
      refresh_token: "refresh-2",
      user: { id: "user-2", email: "customer@example.invalid" },
    });
    await expect(first).resolves.toMatchObject({ user: { id: "user-2" } });
    expect(verifyEmailCode).toHaveBeenCalledTimes(1);
  });
});
