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
