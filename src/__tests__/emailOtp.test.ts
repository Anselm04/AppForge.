import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
const { signInWithOtp } = vi.hoisted(() => ({ signInWithOtp: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { signInWithOtp } }),
}));
vi.mock("../_core/env.js", () => ({
  ENV: { supabaseUrl: "https://example.invalid" },
}));
import {
  requestPasswordlessRegistration,
  sendEmailSignInCode,
} from "../services/authEmailDelivery.js";

describe("provider-managed email sign-in code", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "synthetic-key");
    signInWithOtp.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());
  it("requests a code without creating an account", async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    await sendEmailSignInCode({
      email: "customer@example.invalid",
      redirectTo: "https://app.example.invalid/login",
    });
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "customer@example.invalid",
      options: {
        shouldCreateUser: false,
        emailRedirectTo: "https://app.example.invalid/login",
      },
    });
  });
  it("keeps unknown-account and provider-rejection responses neutral", async () => {
    signInWithOtp.mockResolvedValue({ error: { code: "user_not_found" } });
    const input = {
      email: "absent@example.invalid",
      redirectTo: "https://app.example.invalid/login",
    };
    await expect(sendEmailSignInCode(input)).resolves.toBeUndefined();
    signInWithOtp.mockRejectedValue(new Error("provider unavailable"));
    await expect(sendEmailSignInCode(input)).resolves.toBeUndefined();
  });

  it("registers with a provider code and does not send a password or owner claim", async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    await requestPasswordlessRegistration({
      email: "new.customer@example.invalid",
      phone: "",
      redirectTo: "https://app.example.invalid/login",
    });
    expect(signInWithOtp).toHaveBeenCalledTimes(1);
    const payload = signInWithOtp.mock.calls[0][0];
    expect(payload.password).toBeUndefined();
    expect(payload.options.shouldCreateUser).toBe(true);
    expect(payload.options.emailRedirectTo).toBe(
      "https://app.example.invalid/login",
    );
    expect(JSON.stringify(payload)).not.toMatch(
      /role|is_owner|isOwner|app_metadata|aal/,
    );
  });

  it("does not create a second identity when the provider reports a duplicate account", async () => {
    signInWithOtp.mockResolvedValue({
      error: { code: "user_already_exists", message: "already registered" },
    });
    await expect(
      requestPasswordlessRegistration({
        email: "existing@example.invalid",
        phone: "",
        redirectTo: "https://app.example.invalid/login",
      }),
    ).resolves.toBeUndefined();
    expect(signInWithOtp).toHaveBeenCalledTimes(1);
    expect(signInWithOtp.mock.calls[0][0].options.shouldCreateUser).toBe(true);
  });

  it("keeps a provider-throttled email resend neutral without retrying delivery", async () => {
    signInWithOtp.mockResolvedValue({
      error: { code: "over_email_send_rate_limit" },
    });
    await expect(
      requestPasswordlessRegistration({
        email: "pending@example.invalid",
        phone: "",
        redirectTo: "https://app.example.invalid/login",
      }),
    ).resolves.toBeUndefined();
    expect(signInWithOtp).toHaveBeenCalledTimes(1);
  });

  it("surfaces provider failures that are not duplicate or unknown-account responses", async () => {
    signInWithOtp.mockResolvedValue({
      error: { code: "over_request_rate_limit", message: "rate limit" },
    });
    await expect(
      requestPasswordlessRegistration({
        email: "limited@example.invalid",
        phone: "",
        redirectTo: "https://app.example.invalid/login",
      }),
    ).rejects.toMatchObject({ code: "over_request_rate_limit" });
  });
});
