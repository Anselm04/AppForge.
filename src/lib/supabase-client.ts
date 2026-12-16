import { withCsrfHeaders } from "./csrf";

declare global {
  interface Window {
    __APPFORGE_CONFIG__?: {
      supabaseUrl?: string;
      supabasePublishableKey?: string;
      stripePublicKey?: string;
      hcaptchaSiteKey?: string;
      posthogKey?: string;
      posthogHost?: string;
    };
  }
}

type AuthResponse = {
  access_token?: string;
  refresh_token?: string;
  user?: { id: string; email?: string; phone?: string };
  error?: { message: string };
};

function config() {
  const runtime =
    typeof window !== "undefined" ? window.__APPFORGE_CONFIG__ : undefined;
  const url =
    runtime?.supabaseUrl ||
    (import.meta.env.VITE_SUPABASE_URL as string | undefined);
  const publishableKey =
    runtime?.supabasePublishableKey ||
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);
  if (!url || !publishableKey) {
    throw new Error("Sign-in is not configured yet. Please try again later.");
  }
  return { url, publishableKey };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, publishableKey } = config();
  const response = await fetch(`${url}${path}`, {
    ...init,
    headers: {
      apikey: publishableKey,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status >= 500) {
      throw new Error("Authentication service is temporarily unavailable.");
    }
    throw new Error(
      body?.message ||
        body?.error_description ||
        `Authentication request failed: ${response.status}`,
    );
  }
  return body as T;
}

async function requestAppForgeSignup(
  email: string,
  phone: string,
  password: string,
  next: string,
): Promise<AuthResponse> {
  const headers = await withCsrfHeaders({
    Accept: "application/json",
    "Content-Type": "application/json",
  });
  const response = await fetch("/api/health/auth-signup", {
    method: "POST",
    credentials: "same-origin",
    headers,
    body: JSON.stringify({ email, phone, password, next }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      body?.error || `Unable to create account (${response.status})`,
    );
  }
  return body as AuthResponse;
}

async function requestAppForgePasswordReset(email: string): Promise<void> {
  const headers = await withCsrfHeaders({
    Accept: "application/json",
    "Content-Type": "application/json",
  });
  const response = await fetch("/api/health/auth-resend-verification", {
    method: "POST",
    credentials: "same-origin",
    headers,
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      purpose: "password_recovery",
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      body?.error || `Unable to request password reset (${response.status})`,
    );
  }
}

export const SOCIAL_SIGN_IN_PROVIDERS = ["google", "github"] as const;
export type SocialSignInProvider = (typeof SOCIAL_SIGN_IN_PROVIDERS)[number];

async function listAuthProviders(): Promise<SocialSignInProvider[]> {
  try {
    const { url, publishableKey } = config();
    const response = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: publishableKey, Accept: "application/json" },
    });
    if (!response.ok) return [];
    const body = (await response.json().catch(() => null)) as {
      external?: Record<string, boolean>;
    } | null;
    const external = body?.external ?? {};
    return SOCIAL_SIGN_IN_PROVIDERS.filter(
      (provider) => external[provider] === true,
    );
  } catch {
    return [];
  }
}

function oauthAuthorizeUrl(
  provider: SocialSignInProvider,
  redirectTo: string,
): string {
  const { url } = config();
  const params = new URLSearchParams({
    provider,
    redirect_to: redirectTo,
  });
  return `${url}/auth/v1/authorize?${params.toString()}`;
}

export const supabaseClient = {
  async requestEmailSignInCode(email: string): Promise<void> {
    const headers = await withCsrfHeaders({
      "Content-Type": "application/json",
    });
    const response = await fetch("/api/health/auth-resend-verification", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ email, purpose: "email_sign_in" }),
    });
    if (!response.ok) {
      throw new Error("Unable to request an email code. Try again later.");
    }
  },
  async requestPasswordlessRegistration(
    email: string,
    phone: string,
    next = "/",
  ): Promise<void> {
    const headers = await withCsrfHeaders({
      Accept: "application/json",
      "Content-Type": "application/json",
    });
    const response = await fetch("/api/health/auth-signup", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        email,
        phone,
        next,
        passwordless: true,
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        body?.error || `Unable to create account (${response.status})`,
      );
    }
  },
  verifyEmailCode(
    email: string,
    token: string,
    type: "email" | "signup" = "email",
  ) {
    return request<AuthResponse>("/auth/v1/verify", {
      method: "POST",
      body: JSON.stringify({ email, token, type }),
    });
  },
  verifyEmailTokenHash(
    tokenHash: string,
    type:
      "signup" | "recovery" | "email" | "email_change" | "invite" | "magiclink",
  ) {
    return request<AuthResponse>("/auth/v1/verify", {
      method: "POST",
      body: JSON.stringify({ token_hash: tokenHash, type }),
    });
  },
  signUp(email: string, phone: string, password: string, next = "/") {
    return requestAppForgeSignup(email, phone, password, next);
  },
  signIn(email: string, password: string) {
    return request<AuthResponse>("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  refreshSession(refreshToken: string) {
    return request<AuthResponse>("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  },
  getVerifiedUser(accessToken: string) {
    return request<{ id: string; email?: string; phone?: string }>(
      "/auth/v1/user",
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
  },
  signOut(accessToken: string) {
    return request<Record<string, never>>("/auth/v1/logout?scope=local", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  },
  requestPasswordReset(email: string) {
    return requestAppForgePasswordReset(email);
  },
  updatePassword(accessToken: string, password: string) {
    return request<AuthResponse>("/auth/v1/user", {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ password }),
    });
  },
  updateEmail(accessToken: string, email: string) {
    return request<AuthResponse>("/auth/v1/user", {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
  },
  listAuthProviders,
  oauthAuthorizeUrl,
};
