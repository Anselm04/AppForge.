/**
 * Multi-provider LLM router (OpenAI-compatible chat completions).
 * Free tiers + open-source / self-hostable / OSS-friendly APIs.
 * Priority order — skip if no key/URL; failover on 429 / 5xx / auth failure.
 * Never ship template/guaranteed-green apps when zero providers are configured.
 */

export type LlmProviderId =
  | "groq"
  | "deepseek"
  | "gemini"
  | "openrouter"
  | "cerebras"
  | "mistral"
  | "together"
  | "fireworks"
  | "huggingface"
  | "ollama"
  | "openai_compat"
  | "forge"
  | "openai";

export type LlmProvider = {
  id: LlmProviderId;
  baseUrl: string;
  apiKey: string;
  /** Default chat model when caller does not pass one */
  defaultModel: string;
  /** Optional extra headers (e.g. OpenRouter referer) */
  headers?: Record<string, string>;
};

function truthy(v: string | undefined): string {
  return (v ?? "").trim();
}

function flagEnabled(v: string | undefined): boolean {
  return ["1", "true", "yes", "on"].includes((v ?? "").trim().toLowerCase());
}

type ProviderEnv = Record<string, string | undefined>;

export const LLM_PROVIDER_ENV_HINT =
  "APPFORGE_AI_PROVIDERS with matching provider settings, or GROQ_API_KEY, DEEPSEEK_API_KEY, GEMINI_API_KEY/GOOGLE_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY, MISTRAL_API_KEY, TOGETHER_API_KEY, FIREWORKS_API_KEY, HF_TOKEN/HUGGINGFACE_API_KEY, OLLAMA_BASE_URL/OLLAMA_ENABLED, OPENAI_COMPAT_BASE_URL, BUILT_IN_FORGE_API_KEY/FORGE_API_KEY, or OPENAI_API_KEY";

/**
 * Build the ordered provider list from env. Missing keys/URLs are skipped.
 * Never returns an empty list silently — callers must throw a clear error.
 *
 * Priority (skip if unset):
 * 1. Groq (free, fast coder)
 * 2. DeepSeek (strong code, open-weight lineage)
 * 3. Gemini free tier
 * 4. OpenRouter :free
 * 5. Cerebras
 * 6. Mistral
 * 7. Together / Fireworks (trial keys)
 * 8. Hugging Face Inference Providers
 * 9. Ollama (local / self-host)
 * 10. Generic OpenAI-compatible server (vLLM, LM Studio, LocalAI, OpenWebUI)
 * 11. Built-in Forge / OpenAI last
 */
export function listConfiguredLlmProviders(
  env: ProviderEnv = process.env,
): LlmProvider[] {
  const raw = env.APPFORGE_AI_PROVIDERS ?? env.APPFORGE_AI_PROVIDER;
  const order = [
    ...new Set(
      (raw ?? "")
        .split(",")
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  // An explicit list is an allowlist. Never fall back to unrelated host credentials.
  if (raw !== undefined && !order.length) return [];
  // The local alias uses the existing compatible endpoint. Never forward a generic
  // API key to another vendor or guess which endpoint owns it.
  const key = (id: LlmProviderId, value: string | undefined) =>
    truthy(value) ||
    (order.includes(id)
      ? truthy(env[`APPFORGE_AI_API_KEY_${id.toUpperCase()}`])
      : "");
  const GROQ_DEFAULT = truthy(env.GROQ_MODEL) || "llama-3.3-70b-versatile";
  const DEEPSEEK_DEFAULT = truthy(env.DEEPSEEK_MODEL) || "deepseek-chat";
  const GEMINI_DEFAULT = truthy(env.GEMINI_MODEL) || "gemini-2.0-flash";
  const OPENROUTER_FREE_DEFAULT =
    truthy(env.OPENROUTER_MODEL) || "meta-llama/llama-3.3-70b-instruct:free";
  const CEREBRAS_DEFAULT = truthy(env.CEREBRAS_MODEL) || "llama-3.3-70b";
  const MISTRAL_DEFAULT = truthy(env.MISTRAL_MODEL) || "mistral-small-latest";
  const TOGETHER_DEFAULT =
    truthy(env.TOGETHER_MODEL) ||
    "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo";
  const FIREWORKS_DEFAULT =
    truthy(env.FIREWORKS_MODEL) ||
    "accounts/fireworks/models/llama-v3p3-70b-instruct";
  const HF_DEFAULT = truthy(env.HF_MODEL) || "Qwen/Qwen2.5-Coder-32B-Instruct";
  const OLLAMA_DEFAULT = truthy(env.OLLAMA_MODEL) || "qwen2.5-coder";
  const OPENAI_COMPAT_DEFAULT =
    truthy(env.OPENAI_COMPAT_MODEL) ||
    truthy(env.LLM_MODEL_DEFAULT) ||
    "local-model";

  const providers: LlmProvider[] = [];

  const groq = key("groq", env.GROQ_API_KEY);
  if (groq) {
    providers.push({
      id: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: groq,
      defaultModel: GROQ_DEFAULT,
    });
  }

  const deepseek = key("deepseek", env.DEEPSEEK_API_KEY);
  if (deepseek) {
    providers.push({
      id: "deepseek",
      baseUrl: truthy(env.DEEPSEEK_BASE_URL) || "https://api.deepseek.com/v1",
      apiKey: deepseek,
      defaultModel: DEEPSEEK_DEFAULT,
    });
  }

  const gemini =
    key("gemini", env.GEMINI_API_KEY) || truthy(env.GOOGLE_API_KEY);
  if (gemini) {
    providers.push({
      id: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: gemini,
      defaultModel: GEMINI_DEFAULT,
    });
  }

  const openrouter = key("openrouter", env.OPENROUTER_API_KEY);
  if (openrouter) {
    const headers: Record<string, string> = {};
    const referer = truthy(env.OPENROUTER_HTTP_REFERER) || truthy(env.APP_URL);
    const title = truthy(env.OPENROUTER_APP_TITLE) || "AppForge";
    if (referer) headers["HTTP-Referer"] = referer;
    if (title) headers["X-Title"] = title;
    providers.push({
      id: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: openrouter,
      defaultModel: OPENROUTER_FREE_DEFAULT,
      headers,
    });
  }

  const cerebras = key("cerebras", env.CEREBRAS_API_KEY);
  if (cerebras) {
    providers.push({
      id: "cerebras",
      baseUrl: "https://api.cerebras.ai/v1",
      apiKey: cerebras,
      defaultModel: CEREBRAS_DEFAULT,
    });
  }

  const mistral = key("mistral", env.MISTRAL_API_KEY);
  if (mistral) {
    providers.push({
      id: "mistral",
      baseUrl: "https://api.mistral.ai/v1",
      apiKey: mistral,
      defaultModel: MISTRAL_DEFAULT,
    });
  }

  const together = key("together", env.TOGETHER_API_KEY);
  if (together) {
    providers.push({
      id: "together",
      baseUrl: "https://api.together.xyz/v1",
      apiKey: together,
      defaultModel: TOGETHER_DEFAULT,
    });
  }

  const fireworks = key("fireworks", env.FIREWORKS_API_KEY);
  if (fireworks) {
    providers.push({
      id: "fireworks",
      baseUrl: "https://api.fireworks.ai/inference/v1",
      apiKey: fireworks,
      defaultModel: FIREWORKS_DEFAULT,
    });
  }

  const hf =
    truthy(env.HF_TOKEN) || key("huggingface", env.HUGGINGFACE_API_KEY);
  if (hf) {
    providers.push({
      id: "huggingface",
      baseUrl: truthy(env.HF_BASE_URL) || "https://router.huggingface.co/v1",
      apiKey: hf,
      defaultModel: HF_DEFAULT,
    });
  }

  // Ollama: enable when URL/key/flag set (do not always hit localhost on Fly).
  const ollamaUrl = truthy(env.OLLAMA_BASE_URL);
  const ollamaKey = key("ollama", env.OLLAMA_API_KEY);
  const ollamaOn =
    order.includes("ollama") ||
    flagEnabled(env.OLLAMA_ENABLED) ||
    !!ollamaUrl ||
    !!ollamaKey;
  if (ollamaOn) {
    providers.push({
      id: "ollama",
      baseUrl:
        ollamaUrl ||
        // Docker Desktop / Compose often need host.docker.internal
        truthy(env.OLLAMA_DOCKER_URL) ||
        "http://127.0.0.1:11434/v1",
      // Ollama ignores auth locally; send a placeholder Bearer if none set.
      apiKey: ollamaKey || "ollama",
      defaultModel: OLLAMA_DEFAULT,
    });
  }

  // Generic OpenAI-compatible server (vLLM, LM Studio, LocalAI, OpenWebUI, etc.)
  const compatUrl = truthy(env.OPENAI_COMPAT_BASE_URL);
  const compatKey = key("openai_compat", env.OPENAI_COMPAT_API_KEY);
  if (compatUrl) {
    providers.push({
      id: "openai_compat",
      baseUrl: compatUrl,
      apiKey: compatKey || "local",
      defaultModel: OPENAI_COMPAT_DEFAULT,
    });
  }

  const forgeKey =
    truthy(env.BUILT_IN_FORGE_API_KEY) || key("forge", env.FORGE_API_KEY);
  const forgeUrl = truthy(env.BUILT_IN_FORGE_API_URL);
  if (forgeKey) {
    providers.push({
      id: "forge",
      baseUrl: forgeUrl || "https://forge.manus.im/v1",
      apiKey: forgeKey,
      defaultModel: truthy(env.LLM_MODEL_DEFAULT) || "gpt-4o-mini",
    });
  }

  const openai = key("openai", env.OPENAI_API_KEY);
  if (openai) {
    providers.push({
      id: "openai",
      baseUrl: truthy(env.OPENAI_BASE_URL) || "https://api.openai.com/v1",
      apiKey: openai,
      defaultModel:
        truthy(env.OPENAI_MODEL) ||
        truthy(env.LLM_MODEL_DEFAULT) ||
        "gpt-4o-mini",
    });
  }

  if (!order.length) return providers;
  const result: LlmProvider[] = [];
  for (const name of order) {
    const id = name === "local" ? "openai_compat" : name;
    const provider = providers.find((item) => item.id === id);
    if (!provider || result.some((item) => item.id === id)) continue;
    const model = truthy(env[`APPFORGE_AI_MODEL_${name.toUpperCase()}`]);
    result.push(model ? { ...provider, defaultModel: model } : provider);
  }
  return result;
}

export function assertAnyLlmProviderConfigured(): LlmProvider[] {
  const providers = listConfiguredLlmProviders();
  if (providers.length === 0) {
    throw new Error(
      `No LLM providers configured. Set at least one of: ${LLM_PROVIDER_ENV_HINT}. Template/guaranteed-green apps will not be shipped as a substitute.`,
    );
  }
  return providers;
}

/** Join base + /chat/completions without duplicating path segments. */
export function chatCompletionsUrl(baseUrl: string): string {
  const raw = (baseUrl || "").trim().replace(/\/$/, "");
  if (!raw) return "https://api.openai.com/v1/chat/completions";
  if (/\/v1\/chat\/completions$/i.test(raw)) return raw;
  if (/\/chat\/completions$/i.test(raw)) return raw;
  if (/\/v1$/i.test(raw)) return `${raw}/chat/completions`;
  if (/\/openai$/i.test(raw)) return `${raw}/chat/completions`;
  if (/\/inference\/v1$/i.test(raw)) return `${raw}/chat/completions`;
  return `${raw}/v1/chat/completions`;
}

export function modelsUrl(baseUrl: string): string {
  const raw = (baseUrl || "").trim().replace(/\/$/, "");
  if (!raw) return "https://api.openai.com/v1/models";
  if (/\/v1\/models$/i.test(raw)) return raw;
  if (/\/models$/i.test(raw)) return raw;
  if (/\/v1$/i.test(raw)) return `${raw}/models`;
  if (/\/openai$/i.test(raw)) return `${raw}/models`;
  if (/\/inference\/v1$/i.test(raw)) return `${raw}/models`;
  return `${raw}/v1/models`;
}

/** Status codes that should trigger failover to the next provider. */
export function shouldFailoverStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 429 || status >= 500;
}

/**
 * Default model for the first configured free/priority provider.
 * Used by llmModels.ts when LLM_MODEL_* is unset.
 */
export function defaultModelFromProviders(): string {
  const providers = listConfiguredLlmProviders();
  if (providers[0]) return providers[0].defaultModel;
  return truthy(process.env.LLM_MODEL_DEFAULT) || "llama-3.3-70b-versatile";
}
