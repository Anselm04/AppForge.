import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { createClient } from "redis";
import { logger } from "../_core/logger.js";

const LOCK_TTL_SECONDS = 10;
const RESULT_TTL_SECONDS = 15;
const WAIT_TIMEOUT_MS = 4_000;
const POLL_INTERVAL_MS = 80;
const KEY_PREFIX = "appforge:auth-refresh";

type JsonObject = Record<string, unknown>;

type RefreshStore = {
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options?: { EX?: number; NX?: boolean },
  ): Promise<string | null>;
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
};

type ConcreteRedisClient = ReturnType<typeof createClient>;
let redisClient: ConcreteRedisClient | null = null;
let redisConnectPromise: Promise<RefreshStore | null> | null = null;

async function productionRedisStore(): Promise<RefreshStore | null> {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;
  if (redisClient?.isReady) return redisClient as unknown as RefreshStore;
  if (redisConnectPromise) return redisConnectPromise;

  redisConnectPromise = (async (): Promise<RefreshStore | null> => {
    const client = createClient({ url });
    client.on("error", (error) =>
      logger.error({ error }, "auth_refresh_redis_error"),
    );
    try {
      await client.connect();
      redisClient = client;
      return client as unknown as RefreshStore;
    } catch (error) {
      logger.error({ error }, "auth_refresh_redis_connect_failed");
      try {
        client.destroy();
      } catch {
        // Connection cleanup is best-effort; authentication remains fail-closed.
      }
      return null;
    } finally {
      redisConnectPromise = null;
    }
  })();

  return redisConnectPromise;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Encrypt short-lived rotated credentials before they leave the process.
function cacheKey(): Buffer | null {
  const secret = process.env.COOKIE_SECRET ?? process.env.JWT_SECRET ?? "";
  if (Buffer.byteLength(secret) < 32) return null;
  return Buffer.from(
    hkdfSync("sha256", secret, "", "appforge:auth-refresh-cache:v1", 32),
  );
}

function sealCached(value: JsonObject, key: Buffer, context: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    nonce.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

function parseCached<T extends JsonObject>(
  raw: string | null,
  key: Buffer,
  context: string,
): T | null {
  if (!raw) return null;
  try {
    const [version, nonce, tag, ciphertext, ...extra] = raw.split(".");
    if (version !== "v1" || !nonce || !tag || !ciphertext || extra.length)
      return null;
    const iv = Buffer.from(nonce, "base64url");
    const authTag = Buffer.from(tag, "base64url");
    if (iv.length !== 12 || authTag.length !== 16) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(authTag);
    const result: unknown = JSON.parse(
      Buffer.concat([
        decipher.update(Buffer.from(ciphertext, "base64url")),
        decipher.final(),
      ]).toString("utf8"),
    );
    return result && typeof result === "object" && !Array.isArray(result)
      ? (result as T)
      : null;
  } catch {
    return null;
  }
}

async function releaseOwnedLock(
  store: RefreshStore,
  lockKey: string,
  owner: string,
): Promise<void> {
  const script =
    "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
  await store.eval(script, { keys: [lockKey], arguments: [owner] });
}

/**
 * Serialize one-time Supabase refresh-token rotation across separate Node
 * processes. Callers pass only a SHA-256 digest as key material; the original credential is not used as key material.
 * Rotated credentials are authenticated-encrypted before Redis storage.
 */
export async function coordinateRefreshAcrossMachines<T extends JsonObject>(
  tokenDigest: string,
  refresh: () => Promise<T | null>,
  storeOverride?: RefreshStore | null,
): Promise<T | null> {
  const hasConfiguredRedis = Boolean(process.env.REDIS_URL?.trim());
  const store =
    storeOverride === undefined ? await productionRedisStore() : storeOverride;

  if (!store) {
    if (process.env.NODE_ENV === "production" && hasConfiguredRedis) {
      logger.warn({}, "auth_refresh_coordination_unavailable");
      return null;
    }
    // Local/test environments without REDIS_URL keep the existing single-process
    // behavior. Production requires REDIS_URL at the release gate.
    return refresh();
  }

  const key = cacheKey();
  if (!key) {
    logger.warn({}, "auth_refresh_cache_key_unavailable");
    return null;
  }
  const lockKey = `${KEY_PREFIX}:lock:${tokenDigest}`;
  const resultKey = `${KEY_PREFIX}:result:${tokenDigest}`;
  const cached = parseCached<T>(await store.get(resultKey), key, resultKey);
  if (cached) return cached;

  const owner = randomUUID();
  const acquired = await store.set(lockKey, owner, {
    EX: LOCK_TTL_SECONDS,
    NX: true,
  });

  if (acquired === "OK") {
    try {
      const result = await refresh();
      if (result) {
        await store.set(resultKey, sealCached(result, key, resultKey), {
          EX: RESULT_TTL_SECONDS,
        });
      }
      return result;
    } finally {
      try {
        await releaseOwnedLock(store, lockKey, owner);
      } catch (error) {
        logger.warn({ error }, "auth_refresh_lock_release_failed");
      }
    }
  }

  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    const result = parseCached<T>(await store.get(resultKey), key, resultKey);
    if (result) return result;
  }

  logger.warn({}, "auth_refresh_coordination_wait_timeout");
  return null;
}
