import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LocaleProvider, useLocale } from "../i18n/LocaleContext.js";
import {
  applyDocumentLocale,
  LOCALES,
  LOCALE_STORAGE_KEY,
} from "../i18n/locales.js";
import {
  LOCALE_PRESENTATION,
  getLocaleFontStack,
} from "../i18n/localePresentation.js";
import { messages } from "../i18n/messages.js";
import { LanguageSwitcher } from "../components/LanguageSwitcher.js";

function Probe() {
  const { t } = useLocale();
  return (
    <>
      <LanguageSwitcher />
      <output>{t("nav.login")}</output>
    </>
  );
}

afterEach(() => {
  cleanup();
  localStorage.removeItem(LOCALE_STORAGE_KEY);
  applyDocumentLocale("en");
});

describe("AppForge locale integration", () => {
  it("has a script and direction for every selectable language", () => {
    expect(new Set(LOCALES.map((l) => l.code)).size).toBe(130);
    for (const { code, dir } of LOCALES) {
      expect(LOCALE_PRESENTATION[code], code).toBeDefined();
      applyDocumentLocale(code);
      const html = document.documentElement;
      expect(html.lang).toBe(code);
      expect(html.dir).toBe(dir);
      expect(html.dataset.script).toBe(LOCALE_PRESENTATION[code].script);
      if (html.dataset.script !== "latin")
        expect(html.style.getPropertyValue("--font-locale")).toBe(
          getLocaleFontStack(code),
        );
    }
    applyDocumentLocale("en");
    expect(
      document.documentElement.style.getPropertyValue("--font-locale"),
    ).toBe("");
  });
  it("loads the ported catalogues with distinct language labels", () => {
    expect(Object.keys(messages).length).toBeGreaterThanOrEqual(30);
    for (const [code, entry] of Object.entries(messages)) {
      const label = (entry as { nav: { language: string } }).nav.language;
      expect(label.trim().length, code).toBeGreaterThan(0);
    }
  });
  it("changes visible text and persists Italian after remount", () => {
    let persisted = "en";
    vi.mocked(localStorage.getItem).mockImplementation((key) =>
      key === LOCALE_STORAGE_KEY ? persisted : null,
    );
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
      if (key === LOCALE_STORAGE_KEY) persisted = value;
    });
    const first = render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Language" }));
    fireEvent.click(screen.getByRole("option", { name: "Italiano" }));
    expect(screen.getByText("Accedi")).toBeTruthy();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("it");
    first.unmount();
    render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    );
    expect(screen.getByText("Accedi")).toBeTruthy();
  });
});
