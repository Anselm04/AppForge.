import { FormEvent, useEffect, useMemo, useState, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  completeAuthRedirect,
  safeAuthDestination,
  signIn,
  requestEmailSignInCode,
  verifyEmailCode,
} from "../lib/auth.js";
import { isValidEmail, MIN_PASSWORD_LENGTH } from "../lib/passwordStrength.js";
import { trpc } from "../utils/trpc.js";
import { useLocale } from "../i18n/LocaleContext.js";
import { AuthShell } from "../components/auth/AuthShell.js";
import { SocialAuthButtons } from "../components/auth/SocialAuthButtons.js";
import { Button } from "../design-system/Button.js";
import { Input } from "../design-system/Input.js";

const MIN_PASSWORD_LENGTH_LOCAL = MIN_PASSWORD_LENGTH;

function describeSignInError(
  error: unknown,
  t: (key: string) => string,
): string {
  const message = error instanceof Error ? error.message : "";
  if (/not confirmed|confirm your email|email_not_confirmed/i.test(message)) {
    return t("login.emailNotConfirmed");
  }
  if (
    /invalid login credentials|invalid_grant|invalid password/i.test(message)
  ) {
    return t("login.invalidCredentials");
  }
  if (/rate limit|too many requests/i.test(message)) {
    return t("login.rateLimited");
  }
  return message || t("login.failed");
}

function isAdminDestination(next: string): boolean {
  return (
    next === "/admin" ||
    next.startsWith("/admin/") ||
    next.startsWith("/admin?")
  );
}

function destinationForUser(
  user:
    | { phoneVerified?: boolean; isOwner?: boolean; ownerMfaVerified?: boolean }
    | null
    | undefined,
  next: string,
): string {
  // Customers sign in with their confirmed email; the owner may separately
  // enroll a privileged phone while admin step-up MFA stays server-enforced.
  if (
    user?.isOwner &&
    user.phoneVerified !== true &&
    isAdminDestination(next)
  ) {
    return `/verify-phone?next=${encodeURIComponent(next)}`;
  }
  if (user?.isOwner && !user.ownerMfaVerified && isAdminDestination(next)) {
    return `/admin?next=${encodeURIComponent(next)}`;
  }
  return next;
}

export function Login() {
  const navigate = useNavigate();
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const next = useMemo(
    () => safeAuthDestination(searchParams.get("next")),
    [searchParams],
  );
  const loginError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [codeEmail, setCodeEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [codeMode, setCodeMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [hasAuthRedirect] = useState(
    () =>
      typeof window !== "undefined" &&
      (window.location.hash.includes("access_token=") ||
        window.location.search.includes("token_hash=") ||
        window.location.search.includes("access_token=") ||
        window.location.hash.includes("error_description=") ||
        window.location.search.includes("error_description=")),
  );
  const confirmationAttempt = useRef<ReturnType<
    typeof completeAuthRedirect
  > | null>(null);
  const [completingConfirmation, setCompletingConfirmation] =
    useState(hasAuthRedirect);
  const [blurred, setBlurred] = useState<{ email: boolean; password: boolean }>(
    {
      email: false,
      password: false,
    },
  );

  const emailError =
    blurred.email && email.length > 0 && !isValidEmail(email)
      ? t("common.emailInvalid")
      : undefined;
  const passwordError =
    blurred.password &&
    password.length > 0 &&
    password.length < MIN_PASSWORD_LENGTH_LOCAL
      ? t("signup.minChars")
      : undefined;

  const { data: me } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => trpc.auth.me.query(),
    staleTime: 0,
  });

  const { data: ssoInfo } = useQuery({
    queryKey: ["sso", "discover", email],
    queryFn: () => trpc.sso.discover.query({ email: email.trim() }),
    enabled: email.includes("@") && email.trim().length > 5,
  });

  useEffect(() => {
    let cancelled = false;
    const completeConfirmation = async () => {
      if (typeof window === "undefined" || !hasAuthRedirect) return;

      setCompletingConfirmation(true);
      setError(null);
      try {
        confirmationAttempt.current ??= completeAuthRedirect();
        const session = await confirmationAttempt.current;
        if (cancelled) return;
        if (!session) {
          setConfirmationMessage(
            "Verification recorded. For an email change, confirm both email messages, then sign in.",
          );
          return;
        }
        const meNow = await trpc.auth.me.query();
        if (cancelled) return;
        queryClient.setQueryData(["auth", "me"], meNow);
        await queryClient.invalidateQueries({ queryKey: ["auth"] });
        if (!cancelled) {
          navigate(destinationForUser(meNow, next), { replace: true });
        }
      } catch (err) {
        if (!cancelled) setError(describeSignInError(err, t));
      } finally {
        if (!cancelled) setCompletingConfirmation(false);
      }
    };
    void completeConfirmation();
    return () => {
      cancelled = true;
    };
  }, [hasAuthRedirect, navigate, next, queryClient, t]);

  useEffect(() => {
    if (me && !completingConfirmation) {
      navigate(destinationForUser(me, next), { replace: true });
    }
  }, [me, completingConfirmation, next, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting.current || completingConfirmation) return;
    setError(null);
    if (!isValidEmail(email)) {
      setBlurred((previous) => ({ ...previous, email: true }));
      return;
    }
    if (!codeMode && !password) {
      setError("Enter your password.");
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      if (codeMode) {
        if (!codeEmail) {
          await requestEmailSignInCode(email.trim());
          setCodeEmail(email.trim());
          return;
        }
        await verifyEmailCode(codeEmail, emailCode);
      } else {
        await signIn(email.trim(), password);
      }
      const meNow = await trpc.auth.me.query();
      queryClient.setQueryData(["auth", "me"], meNow);
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
      navigate(destinationForUser(meNow, next), { replace: true });
    } catch (err) {
      setError(
        codeMode
          ? "Unable to complete email code sign-in. Check the code or try again later."
          : describeSignInError(err, t),
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  };

  const startSso = () => {
    if (!ssoInfo?.ssoAvailable) return;
    const domain = email.split("@")[1]?.toLowerCase();
    if (!domain) return;
    window.location.href = `/api/sso/login?domain=${encodeURIComponent(domain)}&next=${encodeURIComponent(next)}`;
  };

  const alertMessage =
    error ||
    (loginError === "sso_exchange_failed"
      ? t("login.ssoFailed")
      : loginError
        ? t("login.failed")
        : null);

  return (
    <AuthShell
      title={t("login.title")}
      subtitle={t("login.subtitle")}
      footer={
        <>
          {t("login.newTo")}{" "}
          <Link
            to={`/signup?next=${encodeURIComponent(next)}`}
            className="font-medium text-forge-cyan hover:underline"
          >
            {t("login.createAccount")}
          </Link>
        </>
      }
    >
      {confirmationMessage && (
        <p role="status" className="mb-5 text-sm text-forge-cyan">
          {confirmationMessage}
        </p>
      )}
      {completingConfirmation && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-sm text-forge-cyan"
        >
          {t("login.confirming")}
        </p>
      )}

      {alertMessage && (
        <p
          role="alert"
          data-testid="login-error"
          className="mb-5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-200"
        >
          {alertMessage}
        </p>
      )}

      <SocialAuthButtons next={next} />
      <Link
        to={`/resend-verification?email=${encodeURIComponent(email.trim())}&next=${encodeURIComponent(next)}`}
        className="mb-4 block text-sm font-medium text-forge-cyan hover:underline"
      >
        Need a verification email?
      </Link>

      {import.meta.env.VITE_APPFORGE_EMAIL_OTP_ENABLED === "true" && (
        <Button
          type="button"
          variant="secondary"
          className="mb-4 w-full"
          disabled={pending || completingConfirmation}
          onClick={() => {
            setCodeMode(!codeMode);
            setCodeEmail("");
            setEmailCode("");
            setError(null);
          }}
        >
          {codeMode ? "Use password instead" : "Sign in with an email code"}
        </Button>
      )}
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <Input
          id="login-email"
          label={t("login.email")}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoFocus
          required
          value={email}
          error={emailError}
          disabled={pending || !!codeEmail}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() =>
            setBlurred((previous) => ({ ...previous, email: true }))
          }
        />
        {codeMode ? (
          codeEmail ? (
            <>
              <p role="status">
                If eligible, a code was requested for {codeEmail}.
              </p>
              <Input
                id="login-email-code"
                label="Email verification code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={emailCode}
                maxLength={6}
                onChange={(e) =>
                  setEmailCode(e.target.value.replace(/\D/g, ""))
                }
              />
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  setCodeEmail("");
                  setEmailCode("");
                }}
              >
                Request another code or change email
              </Button>
            </>
          ) : null
        ) : (
          <>
            <Input
              id="login-password"
              label={t("login.password")}
              type="password"
              autoComplete="current-password"
              required
              minLength={MIN_PASSWORD_LENGTH_LOCAL}
              value={password}
              error={passwordError}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() =>
                setBlurred((previous) => ({ ...previous, password: true }))
              }
              showPasswordLabel={t("common.showPassword")}
              hidePasswordLabel={t("common.hidePassword")}
            />
            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="text-sm font-medium text-forge-cyan hover:underline"
              >
                {t("login.forgot")}
              </Link>
            </div>
          </>
        )}
        <Button
          type="submit"
          className="w-full"
          loading={pending || completingConfirmation}
          disabled={
            pending ||
            completingConfirmation ||
            !email.trim() ||
            (codeMode
              ? !!codeEmail && emailCode.length !== 6
              : password.length < MIN_PASSWORD_LENGTH_LOCAL)
          }
        >
          {pending
            ? t("login.pending")
            : codeMode
              ? codeEmail
                ? "Verify code"
                : "Send email code"
              : t("login.submit")}
        </Button>
      </form>

      {ssoInfo?.ssoAvailable && (
        <div className="mt-6 border-t border-forge-border pt-6">
          <p className="mb-3 text-sm text-forge-text-muted">
            {t("login.ssoUses", {
              org: ssoInfo.orgName ?? "",
              provider: ssoInfo.provider?.toUpperCase() ?? "",
            })}
          </p>
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={startSso}
          >
            {t("login.signInWithSso")}
          </Button>
        </div>
      )}
    </AuthShell>
  );
}
