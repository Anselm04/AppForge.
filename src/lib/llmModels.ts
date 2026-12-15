/** Per-agent model overrides for the runtime provider router. */

export type AgentRole =
  "planner" | "coder" | "reviewer" | "moderation" | "senior_dev";

export function modelForAgent(role: AgentRole): string | undefined {
  const model =
    process.env[`LLM_MODEL_${role.toUpperCase()}`] ??
    process.env.LLM_MODEL_DEFAULT;
  return model?.trim() || undefined;
}
