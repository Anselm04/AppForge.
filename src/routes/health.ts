import { Router, Request, Response } from "express";
import { db } from "../db.js";
import { sql } from "drizzle-orm";
import { summarizeTeamIntegrations } from "../config/teamIntegrations.js";
import { logger } from "../_core/logger.js";
import { getStartupReadiness } from "../services/startupState.js";
import { checkSharedRedis } from "../middleware/rateLimiter.js";
import {
  createSignupConfirmation,
  requestPasswordlessRegistration,
} from "../services/authEmailDelivery.js";
import { hasPrivilegedSignupClaim } from "./authSignup.js";
import {
  incrementOperationalMetric,
  setOperationalGauge,
  startOperationalTrace,
} from "../lib/operationsObservability.js";

import { signupRedirect } from "../services/authRedirect.js";
import { signupAbuseLimiter, resendConfirmationHandler } from "./authSignup.js";
const router = Router();
router.post(
  "/auth-resend-verification",
  signupAbuseLimiter,
  (req, res, next) => {
    if (!getStartupReadiness().ready) {
      setNoStoreHeaders(res);
      res.status(503).json({
        error: "Service temporarily unavailable",
        code: "STARTUP_NOT_READY",
      });
      return;
    }
    void resendConfirmationHandler(req, res, next);
  },
);

function setNoStoreHeaders(res: Response) {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate",
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

router.get("/", async (_req: Request, res: Response) => {
  const startup = getStartupReadiness();
  const health = {
    status: startup.ready ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: "unknown",
    redis: process.env.NODE_ENV === "production" ? "unknown" : "not-required",
    startup: startup.phase,
    version: process.env.npm_package_version ?? "unknown",
    environment: process.env.NODE_ENV ?? "unknown",
  };

  const databaseTrace = startOperationalTrace({
    component: "database",
    operation: "health_probe",
  });
  try {
    await db.execute(sql`SELECT 1`);
    health.database = "connected";
    databaseTrace.end("ok");
    setOperationalGauge("appforge_database_connected", 1);
  } catch (error) {
    databaseTrace.end("error");
    incrementOperationalMetric("appforge_database_errors_total", {
      operation: "health_probe",
    });
    setOperationalGauge("appforge_database_connected", 0);
    health.status = "degraded";
    health.database = "disconnected";
    logger.error({ error }, "health_database_check_failed");
  }

  if (process.env.NODE_ENV === "production") {
    const redisReady = await checkSharedRedis();
    health.redis = redisReady ? "connected" : "disconnected";
    setOperationalGauge("appforge_redis_connected", redisReady ? 1 : 0);
    if (!redisReady) {
      incrementOperationalMetric("appforge_redis_errors_total", {
        operation: "health_probe",
      });
      health.status = "degraded";
    }
  }

  const statusCode = health.status === "ok" ? 200 : 503;
  setNoStoreHeaders(res);
  return res.status(statusCode).json(health);
});

router.get("/live", (_req: Request, res: Response) => {
  setNoStoreHeaders(res);
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

router.get("/ready", async (_req: Request, res: Response) => {
  setNoStoreHeaders(res);
  const startup = getStartupReadiness();
  if (!startup.ready) {
    return res.status(503).json({
      status: "degraded",
      ready: false,
      reason: startup.reason || startup.phase,
    });
  }

  try {
    await db.execute(sql`SELECT 1`);
    setOperationalGauge("appforge_database_connected", 1);
  } catch (error) {
    setOperationalGauge("appforge_database_connected", 0);
    logger.error({ error }, "readiness_database_check_failed");
    return res
      .status(503)
      .json({ status: "degraded", ready: false, reason: "database" });
  }

  if (process.env.NODE_ENV === "production") {
    const redisReady = await checkSharedRedis();
    setOperationalGauge("appforge_redis_connected", redisReady ? 1 : 0);
    if (!redisReady) {
      logger.error({}, "readiness_redis_check_failed");
      return res
        .status(503)
        .json({ status: "degraded", ready: false, reason: "redis" });
    }
  }

  return res.status(200).json({ status: "ok", ready: true });
});

// Keep the public readiness endpoint deliberately coarse in production. The
// old response exposed which security/communications/monitoring integrations
// were configured, giving unauthenticated callers a useful map of deployment
// gaps. Detailed integration status belongs behind the authenticated admin UI.
router.get("/integrations", (_req: Request, res: Response) => {
  const summary = summarizeTeamIntegrations();
  setNoStoreHeaders(res);

  if (process.env.NODE_ENV === "production") {
    return res.status(summary.productionReady ? 200 : 503).json({
      status: summary.productionReady ? "configured" : "incomplete",
      productionReady: summary.productionReady,
    });
  }

  return res.status(200).json({
    status: summary.productionReady ? "configured" : "incomplete",
    configured: summary.configured,
    required: summary.required,
    productionReady: summary.productionReady,
    integrations: summary.integrations,
  });
});

function safeNext(value: unknown): string {
  if (typeof value !== "string") return "/";
  return value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\")
    ? value
    : "/";
}

function normalizeSignupPhone(value: unknown): string {
  if (typeof value !== "string") return "";
  const phone = value.trim().replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : "";
}

// Public signup confirmation delivery lives on the only pre-authenticated API
// router in the current server composition. CSRF/global abuse controls still run
// before this router. The endpoint itself fails closed unless startup readiness,
// Supabase service-role link generation and email delivery all succeed.
router.post(
  "/auth-signup",
  signupAbuseLimiter,
  async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const startup = getStartupReadiness();
    if (!startup.ready) {
      return res.status(503).json({
        error: "Service temporarily unavailable",
        code: "STARTUP_NOT_READY",
      });
    }

    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const phone = normalizeSignupPhone(req.body?.phone);
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";
    const next = safeNext(req.body?.next);
    const passwordless = req.body?.passwordless === true;

    if (hasPrivilegedSignupClaim(req.body)) {
      return res.status(400).json({
        error: "That signup request is not allowed.",
        code: "SIGNUP_PRIVILEGE_REJECTED",
      });
    }

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      (req.body?.phone && !phone) ||
      (!passwordless && password.length < 8)
    ) {
      return res.status(400).json({
        error: passwordless
          ? "A valid email is required. If provided, the mobile number must use international format."
          : "A valid email and password of at least 8 characters are required. If provided, the mobile number must use international format.",
        code: "INVALID_SIGNUP_INPUT",
      });
    }

    if (passwordless) {
      if (process.env.APPFORGE_EMAIL_OTP_ENABLED !== "true") {
        return res.status(503).json({
          error: "Email code registration is unavailable.",
          code: "EMAIL_OTP_DISABLED",
        });
      }
      try {
        await requestPasswordlessRegistration({
          email,
          phone,
          redirectTo: signupRedirect(next),
        });
        return res.status(202).json({
          message: "If eligible, a verification code has been sent.",
          confirmationSent: true,
          phoneVerificationRequired: false,
        });
      } catch (error) {
        logger.error({ error }, "passwordless_registration_delivery_failed");
        incrementOperationalMetric(
          "appforge_auth_confirmation_delivery_failures_total",
        );
        return res.status(503).json({
          error:
            "We could not create and verify your account right now. Please try again shortly.",
          code: "CONFIRMATION_DELIVERY_FAILED",
        });
      }
    }

    try {
      const redirectTo = signupRedirect(next);
      const result = await createSignupConfirmation({
        email,
        phone,
        password,
        redirectTo,
      });
      return res.status(202).json({
        user: { id: result.userId, email, phone },
        confirmationSent: true,
        phoneVerificationRequired: false,
      });
    } catch (error) {
      logger.error({ error }, "signup_confirmation_delivery_failed");
      incrementOperationalMetric(
        "appforge_auth_confirmation_delivery_failures_total",
      );
      return res.status(503).json({
        error:
          "We could not create and verify your account right now. Please try again shortly.",
        code: "CONFIRMATION_DELIVERY_FAILED",
      });
    }
  },
);

export default router;

export const healthRouter = router;
