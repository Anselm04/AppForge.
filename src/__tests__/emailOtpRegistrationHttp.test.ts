import express from "express";
import { request, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const delivery = vi.hoisted(() => ({
  signup: vi.fn(),
  resend: vi.fn(),
  passwordless: vi.fn(),
  signInCode: vi.fn(),
  recovery: vi.fn(),
}));
vi.mock("../services/authEmailDelivery.js", () => ({
  createSignupConfirmation: delivery.signup,
  resendSignupConfirmation: delivery.resend,
  requestPasswordlessRegistration: delivery.passwordless,
  sendEmailSignInCode: delivery.signInCode,
  sendPasswordRecovery: delivery.recovery,
}));
import { authSignupRouter } from "../routes/authSignup.js";

describe("passwordless registration HTTP boundary", () => {
  let server: Server;
  let origin: string;
  beforeAll(async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PUBLIC_APP_URL", "https://trusted.example.com");
    vi.stubEnv("APPFORGE_EMAIL_OTP_ENABLED", "true");
    delivery.passwordless.mockResolvedValue(undefined);
    delivery.signup.mockResolvedValue({
      userId: "password-user",
      confirmationSent: true,
    });
    const app = express();
    app.use(express.json());
    app.use(authSignupRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Missing listener");
    }
    origin = `http://127.0.0.1:${address.port}`;
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const post = (path: string, body: object) =>
    new Promise<{ status: number; json: Record<string, unknown> }>(
      (resolve, reject) => {
        const payload = JSON.stringify(body);
        const req = request(
          origin + path,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Host: "attacker.example.com",
              "Content-Length": Buffer.byteLength(payload),
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
            res.once("end", () => {
              const raw = Buffer.concat(chunks).toString("utf8");
              resolve({
                status: res.statusCode || 0,
                json: raw ? (JSON.parse(raw) as Record<string, unknown>) : {},
              });
            });
          },
        );
        req.once("error", reject);
        req.end(payload);
      },
    );

  it("keeps password signup mandatory when the passwordless flag is not set", async () => {
    const response = await post("/signup", {
      email: "customer@example.invalid",
    });
    expect(response.status).toBe(400);
    expect(response.json.code).toBe("INVALID_SIGNUP_INPUT");
    expect(delivery.passwordless).not.toHaveBeenCalled();
    expect(delivery.signup).not.toHaveBeenCalled();
  });

  it("requests a provider code without returning an account id", async () => {
    const response = await post("/signup", {
      email: "new.customer@example.invalid",
      passwordless: true,
      next: "/projects",
    });
    expect(response.status).toBe(202);
    expect(response.json.user).toBeUndefined();
    expect(response.json.phoneVerificationRequired).toBe(false);
    expect(delivery.passwordless).toHaveBeenCalledWith({
      email: "new.customer@example.invalid",
      phone: "",
      redirectTo: "https://trusted.example.com/login?next=%2Fprojects",
    });
  });

  it("rejects owner privilege fields before any provider call", async () => {
    delivery.passwordless.mockClear();
    delivery.signup.mockClear();
    const response = await post("/signup", {
      email: "intruder@example.invalid",
      password: "StrongPassword1!",
      passwordless: true,
      role: "owner",
      isOwner: true,
    });
    expect(response.status).toBe(400);
    expect(response.json.code).toBe("SIGNUP_PRIVILEGE_REJECTED");
    expect(delivery.passwordless).not.toHaveBeenCalled();
    expect(delivery.signup).not.toHaveBeenCalled();
  });

  it("does not call the provider when email codes are disabled", async () => {
    vi.stubEnv("APPFORGE_EMAIL_OTP_ENABLED", "false");
    delivery.passwordless.mockClear();
    const response = await post("/signup", {
      email: "disabled@example.invalid",
      passwordless: true,
    });
    vi.stubEnv("APPFORGE_EMAIL_OTP_ENABLED", "true");
    expect(response.status).toBe(503);
    expect(response.json.code).toBe("EMAIL_OTP_DISABLED");
    expect(delivery.passwordless).not.toHaveBeenCalled();
  });

  it("rate limits repeated registration and resend attempts", async () => {
    delivery.passwordless.mockClear();
    delivery.signInCode.mockClear();
    // Four earlier requests in this file already consumed the shared bucket.
    for (let index = 0; index < 5; index += 1) {
      const response = await post("/signup", {
        email: `burst-${index}@example.invalid`,
        passwordless: true,
      });
      expect(response.status).toBe(202);
    }
    const resent = await post("/resend-verification", {
      email: "burst-0@example.invalid",
      purpose: "email_sign_in",
    });
    expect(resent.status).toBe(202);
    expect(delivery.signInCode).toHaveBeenCalledTimes(1);
    const blocked = await post("/signup", {
      email: "burst-final@example.invalid",
      passwordless: true,
    });
    expect(blocked.status).toBe(429);
    expect(delivery.passwordless).toHaveBeenCalledTimes(5);
  });
});
