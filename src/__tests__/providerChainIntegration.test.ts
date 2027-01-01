import { describe, expect, it } from "vitest";
import { hasConfiguredLlmProvider } from "../lib/llmProviderConfig.js";
import { listConfiguredLlmProviders as resolve } from "../lib/llmProviders.js";

describe("one provider chain for readiness and runtime", () => {
  const host = { GROQ_API_KEY: "test-groq", OPENAI_API_KEY: "test-openai" };
  it("keeps the existing order without a selector", () => {
    expect(resolve(host).map((p) => p.id)).toEqual(["groq", "openai"]);
  });
  it("orders and deduplicates the allowlist and excludes other configured vendors", () => {
    const env = {
      ...host,
      APPFORGE_AI_PROVIDERS: " Ollama, OPENAI,ollama ",
      APPFORGE_AI_PROVIDER: "groq",
      APPFORGE_AI_MODEL_OLLAMA: "local-test",
    };
    const providers = resolve(env);
    expect(providers.map((p) => p.id)).toEqual(["ollama", "openai"]);
    expect(providers[0]).toMatchObject({
      baseUrl: "http://127.0.0.1:11434/v1",
      defaultModel: "local-test",
      apiKey: "ollama",
    });
    expect(hasConfiguredLlmProvider(env)).toBe(true);
  });
  it("keeps credentials and overrides bound to each vendor", () => {
    const env = {
      APPFORGE_AI_PROVIDERS: "gemini,groq",
      APPFORGE_AI_API_KEY_GEMINI: "test-gemini",
      APPFORGE_AI_API_KEY_GROQ: "test-groq",
      APPFORGE_AI_MODEL_GROQ: "test-model",
    };
    expect(resolve(env).map((p) => p.apiKey)).toEqual([
      "test-gemini",
      "test-groq",
    ]);
    expect(resolve(env)[1].defaultModel).toBe("test-model");
    expect(resolve({ ...env, GROQ_API_KEY: "native" })[1].apiKey).toBe(
      "native",
    );
  });
  it.each(["", ",", "missing", "auto", "gemini"])(
    "fails closed for unavailable selection %s",
    (selection) => {
      const env = {
        ...host,
        APPFORGE_AI_PROVIDERS: selection,
        APPFORGE_AI_API_KEY: "not-vendor-specific",
      };
      expect(resolve(env)).toEqual([]);
      expect(hasConfiguredLlmProvider(env)).toBe(false);
    },
  );
  it("uses the local alias only with an explicit compatible endpoint", () => {
    const env = { APPFORGE_AI_PROVIDER: "local" };
    expect(resolve(env)).toEqual([]);
    expect(
      resolve({ ...env, OPENAI_COMPAT_BASE_URL: "http://localhost:9090/v1" })[0]
        .id,
    ).toBe("openai_compat");
  });
  it("does not infer credentials or carry settings between environments", () => {
    expect(resolve({ APPFORGE_AI_API_KEY_GROQ: "fixture" })).toEqual([]);
    expect(resolve({ ...host, GROQ_MODEL: "custom" })[0].defaultModel).toBe(
      "custom",
    );
    expect(resolve(host)[0].defaultModel).not.toBe("custom");
  });
});
