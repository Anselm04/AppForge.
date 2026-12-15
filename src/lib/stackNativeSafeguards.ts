/**
 * Insert the same baseline controls already used by the stack scaffolds.
 * Public resources stay public: this never adds an authentication wall.
 */

const NODE_HTTP_STACKS = new Set([
  "api-service",
  "node-service",
  "ai-agent-node",
  "browser-automation",
]);

const PYTHON_HTTP_STACKS = new Set(["python-service", "ai-agent-python"]);

const HELMET_VERSION = "^8.1.0";
const RATE_LIMIT_VERSION = "^7.5.1";
const SLOWAPI_REQUIREMENT = "slowapi>=0.1.9,<1";

function nodeEntrypoint(files: Record<string, string>): string | null {
  const preferred = ["src/server.ts", "src/index.ts", "server.ts", "index.ts"];
  for (const path of preferred) {
    if (files[path] && /express\s*\(\s*\)/.test(files[path])) return path;
  }
  return (
    Object.keys(files).find(
      (path) =>
        /\.(?:[cm]?[jt]s)$/.test(path) &&
        /express\s*\(\s*\)/.test(files[path] ?? ""),
    ) ?? null
  );
}

function pythonEntrypoint(files: Record<string, string>): string | null {
  const preferred = ["app/main.py", "main.py", "src/main.py"];
  for (const path of preferred) {
    if (files[path] && /^\w+\s*=\s*FastAPI\s*\(/m.test(files[path]))
      return path;
  }
  return (
    Object.keys(files).find(
      (path) =>
        path.endsWith(".py") &&
        /^\w+\s*=\s*FastAPI\s*\(/m.test(files[path] ?? ""),
    ) ?? null
  );
}

function ensureNodeSource(source: string): string {
  const appMatch = source.match(
    /(?:const|let|var)\s+(\w+)\s*=\s*express\s*\(\s*\)\s*;?/,
  );
  if (!appMatch || !appMatch[1]) return source;
  const app = appMatch[1];
  let next = source;
  const usesRequire = /require\(\s*["']express["']\s*\)/.test(source);
  if (!/\bhelmet\s*\(/.test(next)) {
    const importLine = usesRequire
      ? 'const helmet = require("helmet");\n'
      : 'import helmet from "helmet";\n';
    next = importLine + next;
    next = next.replace(
      appMatch[0],
      `${appMatch[0]}\n${app}.use(helmet({\n  contentSecurityPolicy: true,\n  crossOriginResourcePolicy: { policy: "same-site" },\n}));`,
    );
  }
  if (!/\brateLimit\s*\(/.test(next)) {
    const importLine = usesRequire
      ? 'const { rateLimit } = require("express-rate-limit");\n'
      : 'import { rateLimit } from "express-rate-limit";\n';
    next = importLine + next;
    const anchor = next.match(
      new RegExp(
        `(?:const|let|var)\\s+${app}\\s*=\\s*express\\s*\\(\\s*\\)\\s*;?`,
      ),
    );
    if (anchor) {
      next = next.replace(
        anchor[0],
        `${anchor[0]}\n${app}.use(rateLimit({\n  windowMs: 15 * 60 * 1000,\n  limit: 300,\n  standardHeaders: "draft-7",\n  legacyHeaders: false,\n}));`,
      );
    }
  }
  if (
    /express\.json\(\s*\)/.test(next) &&
    !/express\.json\(\s*\{[^}]*limit\s*:/.test(next)
  ) {
    next = next.replace(
      /express\.json\(\s*\)/,
      'express.json({ limit: "1mb" })',
    );
  }
  return next;
}

function ensureNodeDependencies(files: Record<string, string>): void {
  const raw = files["package.json"];
  if (!raw) return;
  let pkg: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
    pkg = parsed as Record<string, unknown>;
  } catch {
    return;
  }
  const dependencies =
    pkg.dependencies &&
    typeof pkg.dependencies === "object" &&
    !Array.isArray(pkg.dependencies)
      ? { ...(pkg.dependencies as Record<string, string>) }
      : null;
  if (!dependencies?.express) return;
  let changed = false;
  if (!dependencies.helmet) {
    dependencies.helmet = HELMET_VERSION;
    changed = true;
  }
  if (!dependencies["express-rate-limit"]) {
    dependencies["express-rate-limit"] = RATE_LIMIT_VERSION;
    changed = true;
  }
  if (!changed) return;
  pkg.dependencies = dependencies;
  files["package.json"] = JSON.stringify(pkg, null, 2);
}

function ensurePythonSource(
  source: string,
  requirementsExist: boolean,
): string {
  const appMatch = source.match(/^(\w+)\s*=\s*FastAPI\s*\([^\n]*\)\s*$/m);
  if (!appMatch || !appMatch[1]) return source;
  const app = appMatch[1];
  let next = source;
  if (
    requirementsExist &&
    !/slowapi/.test(next) &&
    !/\bLimiter\s*\(/.test(next)
  ) {
    next =
      "from slowapi import Limiter, _rate_limit_exceeded_handler\n" +
      "from slowapi.errors import RateLimitExceeded\n" +
      "from slowapi.middleware import SlowAPIMiddleware\n" +
      "from slowapi.util import get_remote_address\n" +
      next;
    next = next.replace(
      appMatch[0],
      `${appMatch[0]}\nlimiter = Limiter(key_func=get_remote_address, default_limits=["300/15minutes"])\n${app}.state.limiter = limiter\n${app}.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)\n${app}.add_middleware(SlowAPIMiddleware)`,
    );
  }
  if (!/X-Content-Type-Options/.test(next) && !/MAX_BODY_BYTES/.test(next)) {
    next += `

@${app}.middleware("http")
async def appforge_baseline_headers(request, call_next):
    from fastapi.responses import JSONResponse
    raw_length = request.headers.get("content-length")
    if raw_length and raw_length.isdigit() and int(raw_length) > 1048576:
        return JSONResponse(status_code=413, content={"detail": "Request too large"})
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response
`;
  }
  return next;
}

function ensurePythonRequirements(files: Record<string, string>): void {
  const raw = files["requirements.txt"];
  if (typeof raw !== "string" || /slowapi/.test(raw)) return;
  const suffix = raw.endsWith("\n") || raw.length === 0 ? "" : "\n";
  files["requirements.txt"] = `${raw}${suffix}${SLOWAPI_REQUIREMENT}\n`;
}

/** Apply scaffold baseline controls when the generated service already uses that stack. */
export function applyStackNativeSafeguards(
  files: Record<string, string>,
  techStack: string,
): Record<string, string> {
  if (NODE_HTTP_STACKS.has(techStack)) {
    const entry = nodeEntrypoint(files);
    if (!entry) return files;
    const updated = ensureNodeSource(files[entry] ?? "");
    if (updated === files[entry]) return files;
    files[entry] = updated;
    ensureNodeDependencies(files);
    return files;
  }
  if (PYTHON_HTTP_STACKS.has(techStack)) {
    const entry = pythonEntrypoint(files);
    if (!entry) return files;
    const hasRequirements = typeof files["requirements.txt"] === "string";
    const updated = ensurePythonSource(files[entry] ?? "", hasRequirements);
    if (updated === files[entry]) return files;
    files[entry] = updated;
    if (hasRequirements && /slowapi/.test(updated))
      ensurePythonRequirements(files);
    return files;
  }
  return files;
}
