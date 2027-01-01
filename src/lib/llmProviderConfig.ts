import { listConfiguredLlmProviders } from "./llmProviders.js";
export { LLM_PROVIDER_ENV_HINT } from "./llmProviders.js";

export type LlmProviderEnv = Record<string, string | undefined>;

/** Preflight and the worker resolve the same ordered provider list. */
export function hasConfiguredLlmProvider(
  env: LlmProviderEnv = process.env,
): boolean {
  return listConfiguredLlmProviders(env).length > 0;
}
