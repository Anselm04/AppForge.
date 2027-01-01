import { describe, expect, it } from "vitest";
import { resolveTranslation, usableTranslation } from "../i18n/translation.js";

describe("catalogue fallback", () => {
  const source = "Hello {name}, {count} left";
  const invalid = [
    undefined,
    "",
    "  ",
    "Hi",
    "{name}",
    "{count} {user}",
    "{name} {count} {extra}",
  ];
  it.each(invalid)("rejects unusable translations (%s)", (candidate) => {
    expect(usableTranslation(source, candidate)).toBe(false);
    expect(resolveTranslation("label", source, candidate)).toBe(source);
  });
  it("accepts reordered or repeated variables", () => {
    const valid = "{count} pour {name} ({name})";
    expect(resolveTranslation("label", source, valid)).toBe(valid);
  });
  it("preserves translated extensions or displays the missing key", () => {
    expect(resolveTranslation("k", undefined, "Aide")).toBe("Aide");
    expect(resolveTranslation("k", undefined, " ")).toBe("k");
  });
});
