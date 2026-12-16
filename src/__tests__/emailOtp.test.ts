import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
const { signInWithOtp } = vi.hoisted(() => ({ signInWithOtp: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { signInWithOtp } }),
}));
vi.mock("../_core/env.js", () => ({ ENV: { supabaseUrl: "https://example.invalid" } }));
import { sendEmailSignInCode } from "../services/authEmailDelivery.js";

describe("provider-managed email sign-in code", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "synthetic-key");
    signInWithOtp.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());
  it("requests a code without creating an account", async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    await sendEmailSignInCode({ email: "customer@example.invalid", redirectTo: "https://app.example.invalid/login" });
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "customer@example.invalid",
      options: { shouldCreateUser: false, emailRedirectTo: "https://app.example.invalid/login" },
    });
  });
  it("keeps unknown-account and provider-rejection responses neutral", async () => {
    signInWithOtp.mockResolvedValue({ error: { code: "user_not_found" } });
    const input = { email: "absent@example.invalid", redirectTo: "https://app.example.invalid/login" };
    await expect(sendEmailSignInCode(input)).resolves.toBeUndefined();
    signInWithOtp.mockRejectedValue(new Error("provider unavailable"));
    await expect(sendEmailSignInCode(input)).resolves.toBeUndefined();
  });
});
