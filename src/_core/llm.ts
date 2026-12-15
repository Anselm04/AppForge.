import { ENV } from "./env.js";
import { randomUUID } from "node:crypto";
import { recoverBoltJsonToolCalls } from "../lib/boltToolCallRecovery.js";
import { llmRetryWait } from "../lib/llmRetryPolicy.js";
import { llmDeadlineSignal } from "../lib/llmRequestDeadline.js";
import { recordModelUsage } from "../lib/operationsObservability.js";
import { currentBuildExecutionLease } from "../services/buildExecutionLease.js";
import { assertCustomerComputeLaunchCertified } from "../services/customerComputeLaunchGate.js";
import { dispatchCostedLlmAttempt } from "../services/llmProviderSpend.js";
import { trustedRates } from "../lib/providerCostEnvelope.js";
import { selectRatedLlmProviders } from "../lib/ratedLlmProviders.js";
import {
  assertAnyLlmProviderConfigured,
  chatCompletionsUrl,
  listConfiguredLlmProviders,
  modelsUrl,
  shouldFailoverStatus,
  type LlmProvider,
} from "../lib/llmProviders.js";

export type Role = "system" | "user" | "assistant" | "tool" | "function";

export type TextContent = {
  type: "text";
  text: string;
};

export type ImageContent = {
  type: "image_url";
  image_url: {
    url: string;
    detail?: "auto" | "low" | "high";
  };
};

export type FileContent = {
  type: "file_url";
  file_url: {
    url: string;
    mime_type?:
      | "audio/mpeg"
      | "audio/wav"
      | "application/pdf"
      | "audio/mp4"
      | "video/mp4";
  };
};

export type MessageContent = string | TextContent | ImageContent | FileContent;

export type Message = {
  role: Role;
  content: MessageContent | MessageContent[];
  name?: string;
  tool_call_id?: string;
};

export type Tool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type ToolChoicePrimitive = "none" | "auto" | "required";
export type ToolChoiceByName = { name: string };
export type ToolChoiceExplicit = {
  type: "function";
  function: {
    name: string;
  };
};

export type ToolChoice =
  ToolChoicePrimitive | ToolChoiceByName | ToolChoiceExplicit;

export type InvokeParams = {
  messages: Message[];
  tools?: Tool[];
  toolChoice?: ToolChoice;
  tool_choice?: ToolChoice;
  maxTokens?: number;
  max_tokens?: number;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  model?: string;
  /** Internal agent selections may switch to available free models on quota failure. */
  allowModelFallback?: boolean;
  thinking?: Record<string, unknown>;
  reasoning?: Record<string, unknown>;
  /** Prefer this provider id first (failover still tries the rest). */
  preferredProviderId?: string;
  /** Rotate provider list so this index is tried first (never-give-up escalate). */
  startProviderIndex?: number;
  /** Abort in-flight provider requests and retry backoff when the caller cancels. */
  signal?: AbortSignal;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type InvokeResult = {
  providerId?: LlmProvider["id"];
  id: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: Role;
      content: string | Array<TextContent | ImageContent | FileContent>;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

export type JsonSchema = {
  name: string;
  schema: Record<string, unknown>;
  strict?: boolean;
};

export type OutputSchema = JsonSchema;

export type ResponseFormat =
  | { type: "text" }
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: JsonSchema };

const ensureArray = (
  value: MessageContent | MessageContent[],
): MessageContent[] => (Array.isArray(value) ? value : [value]);

const normalizeContentPart = (
  part: MessageContent,
): TextContent | ImageContent | FileContent => {
  if (typeof part === "string") {
    return { type: "text", text: part };
  }

  if (part.type === "text") {
    return part;
  }

  if (part.type === "image_url") {
    return part;
  }

  if (part.type === "file_url") {
    return part;
  }

  throw new Error("Unsupported message content part");
};

const normalizeMessage = (message: Message) => {
  const { role, name, tool_call_id } = message;

  if (role === "tool" || role === "function") {
    const content = ensureArray(message.content)
      .map((part) => (typeof part === "string" ? part : JSON.stringify(part)))
      .join("\n");

    return {
      role,
      name,
      tool_call_id,
      content,
    };
  }

  const contentParts = ensureArray(message.content).map(normalizeContentPart);

  // If there's only text content, collapse to a single string for compatibility
  if (contentParts.length === 1 && contentParts[0].type === "text") {
    return {
      role,
      name,
      content: contentParts[0].text,
    };
  }

  return {
    role,
    name,
    content: contentParts,
  };
};

const normalizeToolChoice = (
  toolChoice: ToolChoice | undefined,
  tools: Tool[] | undefined,
): "none" | "auto" | ToolChoiceExplicit | undefined => {
  if (!toolChoice) return undefined;

  if (toolChoice === "none" || toolChoice === "auto") {
    return toolChoice;
  }

  if (toolChoice === "required") {
    if (!tools || tools.length === 0) {
      throw new Error(
        "tool_choice 'required' was provided but no tools were configured",
      );
    }

    if (tools.length > 1) {
      throw new Error(
        "tool_choice 'required' needs a single tool or specify the tool name explicitly",
      );
    }

    return {
      type: "function",
      function: { name: tools[0].function.name },
    };
  }

  if ("name" in toolChoice) {
    return {
      type: "function",
      function: { name: toolChoice.name },
    };
  }

  return toolChoice;
};

/** Join OpenAI-compatible chat URL. Bases that already end in /v1 must not get another /v1. */
export function resolveForgeChatCompletionsUrl(forgeApiUrl: string): string {
  const raw = (forgeApiUrl || "").trim();
  if (!raw) return "https://forge.manus.im/v1/chat/completions";
  const base = raw.replace(/\/$/, "");
  if (/\/v1\/chat\/completions$/i.test(base)) return base;
  if (/\/chat\/completions$/i.test(base)) return base;
  if (/\/v1$/i.test(base)) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

export function resolveForgeModelsUrl(forgeApiUrl: string): string {
  const raw = (forgeApiUrl || "").trim();
  if (!raw) return "https://forge.manus.im/v1/models";
  const base = raw.replace(/\/$/, "");
  if (/\/v1\/models$/i.test(base)) return base;
  if (/\/models$/i.test(base)) return base;
  if (/\/v1$/i.test(base)) return `${base}/models`;
  return `${base}/v1/models`;
}

const resolveApiUrl = () => resolveForgeChatCompletionsUrl(ENV.forgeApiUrl);

/** @deprecated Prefer provider.defaultModel from llmProviders */
const DEFAULT_CHAT_MODEL =
  (process.env.LLM_MODEL_DEFAULT ?? "").trim() || "gpt-4o-mini";

const assertApiKey = () => {
  // Multi-provider: any configured key is enough. Throws clear error if zero.
  assertAnyLlmProviderConfigured();
};

const normalizeResponseFormat = ({
  responseFormat,
  response_format,
  outputSchema,
  output_schema,
}: {
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
}):
  | { type: "json_schema"; json_schema: JsonSchema }
  | { type: "text" }
  | { type: "json_object" }
  | undefined => {
  const explicitFormat = responseFormat || response_format;
  if (explicitFormat) {
    if (
      explicitFormat.type === "json_schema" &&
      !explicitFormat.json_schema?.schema
    ) {
      throw new Error(
        "responseFormat json_schema requires a defined schema object",
      );
    }
    return explicitFormat;
  }

  const schema = outputSchema || output_schema;
  if (!schema) return undefined;

  if (!schema.name || !schema.schema) {
    throw new Error("outputSchema requires both name and schema");
  }

  return {
    type: "json_schema",
    json_schema: {
      name: schema.name,
      schema: schema.schema,
      ...(typeof schema.strict === "boolean" ? { strict: schema.strict } : {}),
    },
  };
};

const RETRY_MAX_RETRIES = 4;
const RETRY_BASE_DELAY_MS = 500;
const RETRY_MAX_DELAY_MS = 30_000;

type FetchInit = NonNullable<Parameters<typeof fetch>[1]>;

const abortError = () => {
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
};

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(abortError());
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
  });

const computeBackoffDelay = (
  attempt: number,
  retryAfterMs?: number,
): number => {
  const cap = Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, RETRY_MAX_DELAY_MS);
  const jittered = cap / 2 + Math.random() * (cap / 2);
  return Math.min(Math.max(jittered, retryAfterMs ?? 0), RETRY_MAX_DELAY_MS);
};

class ProviderTransportError extends Error {
  readonly original: unknown;

  constructor(original: unknown) {
    super("Provider transport failed after a reserved dispatch");
    this.name = "ProviderTransportError";
    this.original = original;
  }
}

class RetryUsageEvidenceError extends Error {
  readonly cause: unknown;

  constructor(cause: unknown) {
    super("Provider retry was stopped because usage accounting failed");
    this.name = "RetryUsageEvidenceError";
    this.cause = cause;
  }
}

// prettier-ignore
export const fetchWithBackoff = async (
  url: string,
  init: FetchInit,
  onRetry?: () => Promise<void>,
  attemptDispatch?: (url: string, init: FetchInit, attempt: number) => Promise<Response>,
): Promise<Response> => {
  let lastError: unknown;

  for (let attempt = 0; attempt <= RETRY_MAX_RETRIES; attempt++) {
    if (init.signal?.aborted) throw abortError();
    try {
      const response = attemptDispatch
        ? await attemptDispatch(url, init, attempt)
        : await fetch(url, init);
      if (response.ok || attempt === RETRY_MAX_RETRIES) {
        return response;
      }

      let details: unknown;
      if (response.status === 429 && typeof response.clone === "function") {
        try {
          details = await response.clone().json();
        } catch {
          // Non-JSON responses still use status and Retry-After.
        }
      }
      const retryAfterMs = llmRetryWait(
        response.status,
        response.headers.get("retry-after"),
        details,
      );
      if (retryAfterMs === null) return response;
      try {
        await response.body?.cancel();
      } catch {
        // Body already settled; nothing to clean up.
      }

      if (onRetry) {
        try {
          await onRetry();
        } catch (evidenceError) {
          throw new RetryUsageEvidenceError(evidenceError);
        }
      }
      console.warn(
        `LLM request retry ${attempt + 1}/${RETRY_MAX_RETRIES} after status ${response.status}`,
      );
      await sleep(
        computeBackoffDelay(attempt, retryAfterMs),
        init.signal ?? undefined,
      );
    } catch (error) {
      lastError = error;
      // Accounting errors are not transport failures and must never trigger
      // another potentially billable provider attempt.
      if (error instanceof RetryUsageEvidenceError) throw error;
      if (
        init.signal?.aborted ||
        (error instanceof Error && error.name === "AbortError")
      ) {
        throw error;
      }
      if (attempt === RETRY_MAX_RETRIES) throw error;

      if (onRetry) {
        try {
          await onRetry();
        } catch (evidenceError) {
          throw new RetryUsageEvidenceError(evidenceError);
        }
      }
      console.warn(
        `LLM request retry ${attempt + 1}/${RETRY_MAX_RETRIES} after network error`,
      );
      await sleep(computeBackoffDelay(attempt), init.signal ?? undefined);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("LLM request failed after exhausting retries");
};

function orderProviders(
  providers: LlmProvider[],
  preferredProviderId?: string,
  startProviderIndex?: number,
): LlmProvider[] {
  if (providers.length === 0) return providers;
  let list = [...providers];
  if (typeof startProviderIndex === "number" && startProviderIndex > 0) {
    const i = ((startProviderIndex % list.length) + list.length) % list.length;
    list = [...list.slice(i), ...list.slice(0, i)];
  }
  if (preferredProviderId) {
    const idx = list.findIndex((p) => p.id === preferredProviderId);
    if (idx > 0) {
      const [hit] = list.splice(idx, 1);
      list.unshift(hit);
    }
  }
  return list;
}

class ProviderUsagePersistenceError extends Error {
  readonly cause: unknown;

  constructor(cause: unknown) {
    super(
      "Provider operation stopped because build usage evidence was not persisted",
    );
    this.name = "ProviderUsagePersistenceError";
    this.cause = cause;
  }
}

export class LlmProviderError extends Error {
  constructor(
    message: string,
    readonly quotaExhausted = false,
  ) {
    super(message);
    this.name = "LlmProviderError";
  }
}

export function mustStopAgentRetries(error: unknown): boolean {
  return (
    error instanceof RetryUsageEvidenceError ||
    error instanceof ProviderUsagePersistenceError ||
    (error instanceof LlmProviderError && error.quotaExhausted)
  );
}

// prettier-ignore
export async function invokeLLM(params: InvokeParams): Promise<InvokeResult> {
  assertCustomerComputeLaunchCertified(false);
  // Never dispatch an unreserved, potentially billable model request in production.
  // Customer builds acquire a verified per-project lease before this call.
  if (process.env.NODE_ENV === "production" && !currentBuildExecutionLease()) {
    throw new Error("A project-scoped spending reservation is required for live AI requests");
  }
  const configuredProviders = assertAnyLlmProviderConfigured();
  const explicitModel = params.model?.trim() || "";
  const allowModelFallback = params.allowModelFallback === true;
  const rates = process.env.NODE_ENV === "production" ? trustedRates() : null;
  const orderedProviders = orderProviders(
    configuredProviders,
    params.preferredProviderId,
    params.startProviderIndex,
  );
  const isEligible = (provider: LlmProvider, model: string) =>
    !rates || selectRatedLlmProviders([provider], rates, model).length > 0;
  const routes = orderedProviders.flatMap((provider, index) => {
    const defaultModel = provider.defaultModel || DEFAULT_CHAT_MODEL;
    const model = !allowModelFallback || index === 0
      ? explicitModel || defaultModel
      : defaultModel;
    if (isEligible(provider, model)) return [{ provider, model }];
    if (allowModelFallback && model !== defaultModel && isEligible(provider, defaultModel)) {
      return [{ provider, model: defaultModel }];
    }
    return [];
  });
  if (routes.length === 0) {
    throw new Error("No reviewed provider/model price is available for this request");
  }

  const {
    messages,
    tools,
    toolChoice,
    tool_choice,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
    thinking,
    reasoning,
    maxTokens,
    max_tokens,
    signal,
  } = params;
  // One deadline spans retries and failovers, so a stalled provider cannot
  // leave a generation job indefinitely in progress.
  const requestSignal = llmDeadlineSignal(signal);

  const basePayload: Record<string, unknown> = {
    messages: messages.map(normalizeMessage),
  };

  if (tools && tools.length > 0) {
    basePayload.tools = tools;
  }

  const normalizedToolChoice = normalizeToolChoice(
    toolChoice || tool_choice,
    tools,
  );
  if (normalizedToolChoice) {
    basePayload.tool_choice = normalizedToolChoice;
  }

  const resolvedMaxTokens = max_tokens ?? maxTokens ?? 4096;
  if (typeof resolvedMaxTokens === "number") {
    basePayload.max_tokens = resolvedMaxTokens;
  }

  if (thinking) {
    basePayload.thinking = thinking;
  }
  if (reasoning) {
    basePayload.reasoning = reasoning;
  }

  const normalizedResponseFormat = normalizeResponseFormat({
    responseFormat,
    response_format,
    outputSchema,
    output_schema,
  });

  if (normalizedResponseFormat) {
    basePayload.response_format = normalizedResponseFormat;
  }

  const errors: string[] = [];
  const attemptedGeminiModels = new Set<string>();
  let quotaExhausted = false;
  if (requestSignal.aborted) throw abortError();

  for (let i = 0; i < routes.length; i++) {
    const { provider, model } = routes[i];
    const payload = { ...basePayload, model } as Record<string, unknown>;
    if (provider.id === "gemini") attemptedGeminiModels.add(model);
    const url = chatCompletionsUrl(provider.baseUrl);
    const requestStartedAt = Date.now();
    try {
      const response = await fetchWithBackoff(
        url,
        {
          method: "POST",
          redirect: "manual",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${provider.apiKey}`,
            ...(provider.headers ?? {}),
          },
          body: JSON.stringify(payload),
          signal: requestSignal,
        },
        async () => {
          // Each HTTP/network retry may incur a charge even if its result was
          // never observed. Record it independently of the final response.
          if (!currentBuildExecutionLease()) return;
          const { recordProviderUsageForCurrentBuild } =
            await import("../services/buildProviderUsage.js");
          await recordProviderUsageForCurrentBuild({
            provider: provider.id,
            model: String(payload.model),
            succeeded: false,
          });
        },
        async (endpoint, init) => {
          const lease = currentBuildExecutionLease();
          if (!lease) return fetch(endpoint, init);
          const requestBytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
          const maxInputTokens = requestBytes * 2;
          const maxOutputTokens = Number(payload.max_tokens);
          const costLimit = Number(process.env.APPFORGE_LLM_RUNTIME_MAX_CENTS);
          if (
            !Number.isSafeInteger(maxInputTokens) ||
            !Number.isSafeInteger(maxOutputTokens) ||
            maxOutputTokens < 1 ||
            maxOutputTokens > 32768 ||
            !Number.isSafeInteger(costLimit) ||
            costLimit < 1
          ) {
            throw new RetryUsageEvidenceError(
              new Error("Provider per-call maximum and runtime charge ceiling must be configured"),
            );
          }
          try {
            return await dispatchCostedLlmAttempt(
              {
                provider: provider.id,
                model: String(payload.model),
                maxInputTokens,
                maxOutputTokens,
                externalRuntimeStorageEgressCents: costLimit,
              },
              async () => {
                try {
                  return await fetch(endpoint, init);
                } catch (error) {
                  throw new ProviderTransportError(error);
                }
              },
            );
          } catch (error) {
            // Network retries retain the previous uncertain reservation and
            // must reserve their own distinct operation on the next attempt.
            if (error instanceof ProviderTransportError) throw error.original;
            // Pricing, monetary ledger and usage errors are never retried.
            throw new RetryUsageEvidenceError(error);
          }
        },
      );

      if (response.ok) {
        if (i > 0) {
          console.warn(`LLM failover succeeded with provider=${provider.id}`);
        }
        const result = (await response.json()) as InvokeResult;
        if (!result?.choices?.[0]?.message) {
          throw new Error("Provider returned no completion message");
        }
        recordModelUsage({
          provider: provider.id,
          model: result.model || String(payload.model),
          promptTokens: result.usage?.prompt_tokens,
          completionTokens: result.usage?.completion_tokens,
          totalTokens: result.usage?.total_tokens,
          durationMs: Date.now() - requestStartedAt,
          ok: true,
        });
        // Usage attribution supplements the separate atomic spending
        // reservation already completed before the billable dispatch.
        if (currentBuildExecutionLease()) {
          try {
            const { recordProviderUsageForCurrentBuild } =
              await import("../services/buildProviderUsage.js");
            await recordProviderUsageForCurrentBuild({
              provider: provider.id,
              model: result.model || String(payload.model),
              promptTokens: result.usage?.prompt_tokens,
              completionTokens: result.usage?.completion_tokens,
              totalTokens: result.usage?.total_tokens,
              succeeded: true,
            });
          } catch (meteringError) {
            throw new ProviderUsagePersistenceError(meteringError);
          }
        }
        // Bolt.diy source adaptation: some OpenAI-compatible models print a
        // required tool invocation as JSON rather than invoking the tool.
        // Recover only explicitly requested, allowlisted tools. No extra API
        // request is issued and the billable completion was already metered.
        const requiredName =
          normalizedToolChoice &&
          typeof normalizedToolChoice === "object"
            ? normalizedToolChoice.function.name
            : "";
        const firstChoice = result.choices?.[0];
        if (
          requiredName &&
          firstChoice &&
          !firstChoice.message.tool_calls?.length &&
          typeof firstChoice.message.content === "string" &&
          firstChoice.finish_reason === "stop"
        ) {
          const recovered = recoverBoltJsonToolCalls(
            firstChoice.message.content,
            (tools ?? []).map((tool) => tool.function.name),
            requiredName,
          );
          if (recovered.length > 0) {
            firstChoice.message.tool_calls = recovered.map((call) => ({
              id: `call_${randomUUID().replace(/-/g, "")}`,
              type: "function" as const,
              function: {
                name: call.name,
                arguments: JSON.stringify(call.input),
              },
            }));
            firstChoice.message.content = "";
            firstChoice.finish_reason = "tool_calls";
          }
        }
        return { ...result, providerId: provider.id };
      }

      await response.body?.cancel().catch(() => undefined);
      recordModelUsage({
        provider: provider.id,
        model: String(payload.model),
        durationMs: Date.now() - requestStartedAt,
        ok: false,
      });
      // Unsuccessful provider responses can still have unreported charges.
      // Record evidence without inventing a zero-dollar cost.
      if (currentBuildExecutionLease()) {
        try {
          const { recordProviderUsageForCurrentBuild } =
            await import("../services/buildProviderUsage.js");
          await recordProviderUsageForCurrentBuild({
            provider: provider.id,
            model: String(payload.model),
            succeeded: false,
          });
        } catch (meteringError) {
          throw new ProviderUsagePersistenceError(meteringError);
        }
      }
      const { status } = response;
      const detail = `${provider.id} HTTP ${status}`;
      errors.push(detail);
      quotaExhausted ||= status === 429;
      const transient = status === 408 || status === 429 || (status >= 500 && status <= 599);
      const modelUnavailable = status === 404 && allowModelFallback;
      if (
        (transient || modelUnavailable) &&
        provider.id === "gemini" &&
        (!explicitModel || allowModelFallback)
      ) {
        const fallback = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"].find(
          (candidate) => !attemptedGeminiModels.has(candidate) && isEligible(provider, candidate),
        );
        if (fallback) routes.splice(i + 1, 0, { provider, model: fallback });
      }

      if (modelUnavailable && provider.id !== "gemini" && model !== provider.defaultModel &&
          isEligible(provider, provider.defaultModel)) {
        routes.splice(i + 1, 0, { provider, model: provider.defaultModel });
      }

      if (transient || modelUnavailable || shouldFailoverStatus(status)) {
        if (i < routes.length - 1) {
          console.warn(`LLM provider ${provider.id} failed (${status}); trying next`);
        }
        continue;
      }
      throw new LlmProviderError(`LLM invoke failed: ${detail}`);
    } catch (err) {
      // Never route an unaccounted retry to another provider: this is a
      // monetary integrity failure, not a recoverable network outage.
      if (err instanceof RetryUsageEvidenceError) throw err;
      if (err instanceof ProviderUsagePersistenceError) throw err;
      if (
        requestSignal.aborted ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        // Aborting a request does not prove that a provider did not receive or
        // charge it. Preserve unknown-cost evidence before propagating abort.
        if (currentBuildExecutionLease()) {
          try {
            const { recordProviderUsageForCurrentBuild } =
              await import("../services/buildProviderUsage.js");
            await recordProviderUsageForCurrentBuild({
              provider: provider.id,
              model: String(payload.model),
              succeeded: false,
            });
          } catch (meteringError) {
            throw new ProviderUsagePersistenceError(meteringError);
          }
        }
        if (!signal?.aborted && requestSignal.aborted) {
          throw new Error(
            "LLM request exceeded its configured deadline; provider usage may still require reconciliation",
          );
        }
        throw abortError();
      }
      if (err instanceof LlmProviderError) throw err;
      if (currentBuildExecutionLease()) {
        try {
          const { recordProviderUsageForCurrentBuild } =
            await import("../services/buildProviderUsage.js");
          await recordProviderUsageForCurrentBuild({
            provider: provider.id,
            model,
            succeeded: false,
          });
        } catch (meteringError) {
          throw new ProviderUsagePersistenceError(meteringError);
        }
      }
      recordModelUsage({
        provider: provider.id,
        model,
        durationMs: Date.now() - requestStartedAt,
        ok: false,
      });
      errors.push(`${provider.id} transport or response error`);
      if (i < routes.length - 1) {
        console.warn(`LLM provider ${provider.id} transport or response error; trying next`);
      }
    }
  }

  throw new LlmProviderError(
    `LLM invoke failed after all providers: ${errors.join(" | ")}`,
    quotaExhausted,
  );
}

export type ModelInfo = {
  id: string;
  object: string;
  created: number;
  owned_by: string;
};

export type ModelsResponse = {
  object: string;
  data: ModelInfo[];
};

export async function listLLMModels(): Promise<ModelsResponse> {
  const providers = assertAnyLlmProviderConfigured();
  const errors: string[] = [];
  const signal = llmDeadlineSignal();

  for (const provider of providers) {
    let response: Response;
    try {
      response = await fetchWithBackoff(modelsUrl(provider.baseUrl), {
        redirect: "manual",
        signal,
        headers: {
          authorization: `Bearer ${provider.apiKey}`,
          ...(provider.headers ?? {}),
        },
      });
      if (response.ok) return (await response.json()) as ModelsResponse;
    } catch {
      if (signal.aborted)
        throw new Error("List LLM models exceeded its deadline");
      errors.push(`${provider.id} transport or response error`);
      continue;
    }
    await response.body?.cancel().catch(() => undefined);
    const detail = `${provider.id} HTTP ${response.status}`;
    if (!shouldFailoverStatus(response.status) && response.status !== 408) {
      throw new Error(`List LLM models failed: ${detail}`);
    }
    errors.push(detail);
  }

  throw new Error(`List LLM models failed: ${errors.join(" | ")}`);
}

/** Expose configured providers for diagnostics (ids only — no keys). */
export function configuredLlmProviderIds(): string[] {
  return listConfiguredLlmProviders().map((p: LlmProvider) => p.id);
}
