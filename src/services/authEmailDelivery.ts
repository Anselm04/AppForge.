import { createClient } from "@supabase/supabase-js";
import { ENV } from "../_core/env.js";

export type SignupConfirmationInput = {
  email: string;
  phone: string;
  password: string;
  redirectTo: string;
};

type AuthErrorLike = {
  code?: string;
  message?: string;
};

function publicAuthKey(): string {
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim();

  if (!ENV.supabaseUrl || !key) {
    throw new Error("Supabase authentication is not configured");
  }

  return key;
}

function publicAuthClient() {
  return createClient(ENV.supabaseUrl, publicAuthKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

function isNonEnumeratingAuthError(error: AuthErrorLike | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  if (
    ["user_not_found", "email_not_found", "email_already_confirmed"].includes(
      code,
    )
  ) {
    return true;
  }

  return /user.*not found|email.*not found|already.*confirmed/i.test(
    error.message || "",
  );
}

/**
 * Create a pending Supabase identity and let Supabase Auth deliver the
 * confirmation message through its configured email transport. The signup
 * phone is optional and remains untrusted metadata until the identity
 * provider confirms possession. Customer accounts need email verification
 * only; owner step-up authentication is enforced separately.
 */
export async function createSignupConfirmation(
  input: SignupConfirmationInput,
): Promise<{ userId: string; confirmationSent: true }> {
  const client = publicAuthClient();
  const { data, error } = await client.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: input.redirectTo,
      data: input.phone
        ? {
            signup_phone: input.phone,
            signup_phone_verified: false,
          }
        : {},
    },
  });

  if (error) throw error;

  const userId = data.user?.id?.trim();
  if (!userId) {
    throw new Error("Supabase signup did not return a user id");
  }

  return { userId, confirmationSent: true };
}

/**
 * Supabase resend targets the existing pending identity. It never creates a
 * replacement user and never changes the user's password.
 */
export async function resendSignupConfirmation(input: {
  email: string;
  redirectTo: string;
}): Promise<void> {
  const client = publicAuthClient();
  const { error } = await client.auth.resend({
    type: "signup",
    email: input.email,
    options: { emailRedirectTo: input.redirectTo },
  });

  if (error && !isNonEnumeratingAuthError(error)) {
    throw error;
  }
}

/**
 * Password recovery is owned by Supabase Auth so the reset token lifecycle
 * and configured email transport remain in one identity system.
 */
export async function sendPasswordRecovery(input: {
  email: string;
  redirectTo: string;
}): Promise<void> {
  const client = publicAuthClient();
  const { error } = await client.auth.resetPasswordForEmail(input.email, {
    redirectTo: input.redirectTo,
  });

  if (error && !isNonEnumeratingAuthError(error)) {
    throw error;
  }
}

/** Existing-account OTP: Supabase owns code generation and delivery. */
export async function sendEmailSignInCode(input: {
  email: string;
  redirectTo: string;
}): Promise<void> {
  const client = publicAuthClient();
  try {
    await client.auth.signInWithOtp({
      email: input.email,
      options: { shouldCreateUser: false, emailRedirectTo: input.redirectTo },
    });
  } catch {
    // Neutral response for provider failures and unknown accounts, as in Identity.
  }
}

function isDuplicateIdentityError(error: AuthErrorLike): boolean {
  const code = error.code || "";
  if (
    ["user_already_exists", "email_exists", "user_already_registered"].includes(
      code,
    )
  ) {
    return true;
  }
  return /already registered|already exists|duplicate/i.test(
    error.message || "",
  );
}

/**
 * Passwordless registration uses the provider OTP lifecycle. Supabase creates
 * at most one identity per email and delivers the six-digit code. No password,
 * phone, local user row, or privileged claim is required or accepted.
 * Existing accounts are not duplicated: a provider duplicate response stays
 * neutral and does not open a second identity.
 */
export async function requestPasswordlessRegistration(input: {
  email: string;
  phone: string;
  redirectTo: string;
}): Promise<void> {
  const client = publicAuthClient();
  const { error } = await client.auth.signInWithOtp({
    email: input.email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: input.redirectTo,
      data: input.phone
        ? {
            signup_phone: input.phone,
            signup_phone_verified: false,
          }
        : {},
    },
  });
  if (
    error &&
    !isNonEnumeratingAuthError(error) &&
    !isDuplicateIdentityError(error) &&
    error.code !== "over_email_send_rate_limit"
  ) {
    throw error;
  }
}
