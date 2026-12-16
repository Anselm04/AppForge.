import { FormEvent, useEffect, useMemo, useState, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import {
  getSession,
  normalizePhone,
  safeAuthDestination,
  requestPasswordlessRegistration,
  signUp,
  verifyEmailCode,
} from "../lib/auth.js";
import { isValidEmail, MIN_PASSWORD_LENGTH } from "../lib/passwordStrength.js";
import { trpc } from "../utils/trpc.js";
import { useLocale } from "../i18n/LocaleContext.js";
import { AuthShell } from "../components/auth/AuthShell.js";
import { SocialAuthButtons } from "../components/auth/SocialAuthButtons.js";
import { PasswordStrengthMeter } from "../components/auth/PasswordStrengthMeter.js";
import { Button } from "../design-system/Button.js";
import { Input } from "../design-system/Input.js";

export function Signup() {
  const navigate = useNavigate();
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const next = useMemo(
    () => safeAuthDestination(searchParams.get("next")),
    [searchParams],
  );

  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [checkEmail, setCheckEmail] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [passwordlessMode, setPasswordlessMode] = useState(false);
  const emailCodeEnabled =
    import.meta.env.VITE_APPFORGE_EMAIL_OTP_ENABLED === "true";
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [touchedPhone, setTouchedPhone] = useState(false);

  const emailError =
    touchedEmail && email.length > 0 && !isValidEmail(email)
      ? t("common.emailInvalid")
      : undefined;

  let phoneError: string | undefined;
  if (touchedPhone && phone.trim()) {
    try {
      normalizePhone(phone);
    } catch (err) {
      phoneError =
        err instanceof Error
          ? err.message
          : "Enter your mobile number in international format.";
    }
  }

  const confirmError =
    confirm.length > 0 && confirm !== password
      ? t("signup.mismatch")
      : undefined;

  const { data: me } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => trpc.auth.me.query(),
  });

  useEffect(() => {
    if (me && !checkEmail) {
      if (me.isOwner && !me.phoneVerified) {
        navigate(next, { replace: true });
      } else {
        navigate(next, { replace: true });
      }
    }
  }, [me, checkEmail, next, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);

    if (!isValidEmail(email)) {
      setTouchedEmail(true);
      return;
    }

    let normalizedPhone = "";
    if (phone.trim()) {
      try {
        normalizedPhone = normalizePhone(phone);
      } catch (err) {
        setTouchedPhone(true);
        setError(
          err instanceof Error
            ? err.message
            : "Enter a valid mobile number in international format.",
        );
        return;
      }
    }

    if (!passwordlessMode && password.length < MIN_PASSWORD_LENGTH) {
      setError(t("signup.minChars"));
      return;
    }
    if (!passwordlessMode && password !== confirm) {
      setError(t("signup.mismatch"));
      return;
    }

    submitting.current = true;
    setPending(true);
    try {
      if (passwordlessMode) {
        await requestPasswordlessRegistration(
          email.trim(),
          normalizedPhone,
          next,
        );
        setCheckEmail(true);
        return;
      }
      await signUp(email.trim(), normalizedPhone, password, next);
      if (getSession()) {
        await queryClient.invalidateQueries({ queryKey: ["auth"] });
        // A newly authenticated customer should enter the requested page;
        // SMS enrolment is reserved for privileged owner flows.
        navigate(next, { replace: true });
        return;
      }
      setCheckEmail(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("signup.failed"));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  };

  const confirmByCode = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current || !/^\d{6}$/.test(emailCode)) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      await verifyEmailCode(
        email,
        emailCode,
        passwordlessMode ? "email" : "signup",
      );
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
      navigate(next, { replace: true });
    } catch {
      setError(
        "Unable to verify email code. Check the code or request another email.",
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  };

  if (checkEmail) {
    return (
      <AuthShell title={t("signup.checkTitle")}>
        <div className="space-y-5 text-center">
          <div
            aria-hidden="true"
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-forge-cyan/30 bg-forge-cyan/10 text-forge-cyan"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
              <path d="m3 6.5 9 6.5 9-6.5" />
            </svg>
          </div>
          <p className="text-sm leading-relaxed text-forge-text-muted">
            {t("signup.checkBody", { email: email.trim() })}
          </p>
          <p
            data-testid="signup-verification-note"
            className="rounded-lg border border-forge-border bg-forge-surface/60 px-3 py-2 text-xs text-forge-text-muted"
          >
            Confirm your email first, then sign in to your AppForge account.
            Ordinary customers do not need SMS verification.
          </p>
          {emailCodeEnabled && (
            <form onSubmit={confirmByCode} className="space-y-3">
              <Input
                id="signup-email-code"
                label="Email verification code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={emailCode}
                onChange={(event) =>
                  setEmailCode(event.target.value.replace(/\D/g, ""))
                }
              />
              {error && <p role="alert">{error}</p>}
              <Button
                type="submit"
                className="w-full"
                loading={pending}
                disabled={pending || emailCode.length !== 6}
              >
                Verify email code
              </Button>
              {passwordlessMode && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={pending}
                  onClick={() => {
                    setEmailCode("");
                    setError(null);
                    void requestPasswordlessRegistration(
                      email.trim(),
                      phone,
                      next,
                    );
                  }}
                >
                  Resend email code
                </Button>
              )}
            </form>
          )}
          <Button
            className="w-full"
            onClick={() => navigate(`/login?next=${encodeURIComponent(next)}`)}
          >
            {t("signup.goToLogin")}
          </Button>
          <Link
            to={`/resend-verification?email=${encodeURIComponent(email.trim())}&next=${encodeURIComponent(next)}`}
            className="block text-sm font-medium text-forge-cyan hover:underline"
          >
            Resend verification email
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={t("signup.title")}
      subtitle={
        passwordlessMode
          ? "Create your AppForge account with an email verification code. A password and mobile number are optional."
          : "Create your AppForge account with an email and password. Mobile number is optional; email confirmation is required."
      }
      footer={
        <>
          {t("signup.hasAccount")}{" "}
          <Link
            to={`/login?next=${encodeURIComponent(next)}`}
            className="font-medium text-forge-cyan hover:underline"
          >
            {t("signup.logIn")}
          </Link>
        </>
      }
    >
      {error && (
        <p
          role="alert"
          data-testid="signup-error"
          className="mb-5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-200"
        >
          {error}
        </p>
      )}

      <SocialAuthButtons next={next} />

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <Input
          id="signup-email"
          label={t("signup.email")}
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={email}
          error={emailError}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setTouchedEmail(true)}
        />
        <Input
          id="signup-phone"
          label="Mobile number (optional)"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+6421…"
          value={phone}
          error={phoneError}
          onChange={(e) => setPhone(e.target.value)}
          onBlur={() => setTouchedPhone(true)}
        />
        <p className="-mt-3 text-xs text-forge-text-muted">
          Use international format including the country code. New Zealand
          example: +64 followed by your number without the first 0.
        </p>
        {emailCodeEnabled && (
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={pending}
            onClick={() => {
              setPasswordlessMode((current) => !current);
              setError(null);
              setPassword("");
              setConfirm("");
            }}
          >
            {passwordlessMode
              ? "Use a password instead"
              : "Register with an email code"}
          </Button>
        )}
        {passwordlessMode ? null : (
          <>
            <div>
              <Input
                id="signup-password"
                label={t("signup.password")}
                type="password"
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                showPasswordLabel={t("common.showPassword")}
                hidePasswordLabel={t("common.hidePassword")}
              />
              <PasswordStrengthMeter password={password} />
            </div>
            <Input
              id="signup-confirm"
              label={t("signup.confirm")}
              type="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={confirmError}
              showPasswordLabel={t("common.showPassword")}
              hidePasswordLabel={t("common.hidePassword")}
            />
          </>
        )}
        <Button
          type="submit"
          className="w-full"
          loading={pending}
          disabled={
            pending ||
            !email.trim() ||
            (!passwordlessMode &&
              (password.length < MIN_PASSWORD_LENGTH ||
                confirm.length < MIN_PASSWORD_LENGTH))
          }
        >
          {pending
            ? t("signup.pending")
            : passwordlessMode
              ? "Send email code"
              : t("signup.submit")}
        </Button>
      </form>
    </AuthShell>
  );
}
