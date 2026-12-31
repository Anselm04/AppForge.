import { LOCALES, type LocaleCode } from "./locales.js";
import enJson from "./data/en.json";
type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>;
};

export type Messages = DeepString<typeof enJson>;
export const en: Messages = enJson;

// A catalogue may be partial. LocaleContext falls back per key, never by
// replacing a whole customer session with a different language.
const catalogs = import.meta.glob("./data/*.json", {
  eager: true,
  import: "default",
});
export const messages: Partial<Record<LocaleCode, unknown>> = { en };
for (const { code } of LOCALES) {
  const catalog = catalogs["./data/" + code + ".json"];
  if (catalog) messages[code] = catalog;
}

// Count only usable strings at the same path as the English source. Extra
// keys, blank strings and missing interpolation variables cannot fill gaps.
function usableKeys(source: unknown, target: unknown): number {
  if (typeof source === "string") {
    if (typeof target !== "string" || !target.trim()) return 0;
    const variables = (s: string) =>
      [...new Set(s.match(/\{\w+\}/g))].sort().join(",");
    return variables(source) === variables(target) ? 1 : 0;
  }
  if (
    !source ||
    !target ||
    typeof source !== "object" ||
    typeof target !== "object"
  )
    return 0;
  return Object.entries(source).reduce(
    (sum, [key, child]) =>
      sum + usableKeys(child, (target as Record<string, unknown>)[key]),
    0,
  );
}

export const sourceKeyCount = usableKeys(en, en);
export const localeKeyCounts = new Map(
  LOCALES.map(({ code }) => [code, usableKeys(en, messages[code])] as const),
);
