function placeholders(value: string): string {
  return [...new Set(value.match(/\{\w+\}/g))].sort().join(",");
}

// Use the same contract in the language menu and the rendering path.
export function usableTranslation(
  source: string,
  candidate: unknown,
): candidate is string {
  return (
    typeof candidate === "string" &&
    Boolean(candidate.trim()) &&
    placeholders(source) === placeholders(candidate)
  );
}

export function resolveTranslation(
  key: string,
  source: string | undefined,
  candidate: string | undefined,
): string {
  if (source === undefined) return candidate?.trim() ? candidate : key;
  return usableTranslation(source, candidate) ? candidate : source;
}
