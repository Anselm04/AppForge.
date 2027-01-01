import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LocaleProvider } from "../i18n/LocaleContext.js";
import { LOCALES, LOCALE_STORAGE_KEY } from "../i18n/locales.js";
import { LanguageSwitcher } from "../components/LanguageSwitcher.js";

function Probe({ variant }: { variant?: "dropdown" | "panel" }) {
  return <LanguageSwitcher variant={variant} />;
}

type OpenOptions = {
  stored?: string;
  variant?: "dropdown" | "panel";
  triggerName?: string;
};

function openSwitcher({
  stored = "en",
  variant,
  triggerName = "Language",
}: OpenOptions = {}) {
  vi.mocked(localStorage.getItem).mockImplementation((key) =>
    key === LOCALE_STORAGE_KEY ? stored : null,
  );
  render(
    <LocaleProvider>
      <Probe variant={variant} />
    </LocaleProvider>,
  );
  const trigger = screen.getByRole("button", { name: triggerName });
  fireEvent.click(trigger);
  const search = screen.getByRole("combobox");
  // The provider persists the active locale on mount, so "no write" assertions
  // compare against the number of writes that had already happened by now.
  const writes = vi.mocked(localStorage.setItem).mock.calls.length;
  return { trigger, search, writes };
}

const options = () => screen.queryAllByRole("option");
const localeWrites = () =>
  vi
    .mocked(localStorage.setItem)
    .mock.calls.filter(([key]) => key === LOCALE_STORAGE_KEY);

afterEach(() => {
  cleanup();
  document.documentElement.lang = "";
  document.documentElement.dir = "";
  document.documentElement.removeAttribute("data-locale");
});

describe("LanguageSwitcher keyboard and search picker", () => {
  it("lists every registered language at rest and focuses the search field", () => {
    const { trigger, search } = openSwitcher();

    expect(search).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("listbox", { name: "Language" })).toBeVisible();
    expect(options()).toHaveLength(LOCALES.length);
    expect(LOCALES.length).toBe(130);
    expect(screen.getByRole("option", { name: "English" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("finds Māori without a macron and applies it with Enter", () => {
    const { trigger, search } = openSwitcher();

    fireEvent.change(search, { target: { value: "maori" } });

    expect(options()).toHaveLength(1);
    expect(screen.getByRole("option", { name: "Māori" })).toBeVisible();

    fireEvent.keyDown(search, { key: "Enter" });

    expect(document.documentElement.lang).toBe("mi");
    expect(localeWrites().at(-1)).toEqual([LOCALE_STORAGE_KEY, "mi"]);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("searches by language code and keeps mouse selection working", () => {
    const { search } = openSwitcher();

    fireEvent.change(search, { target: { value: "zh" } });

    const chinese = screen.getByRole("option", { name: "中文" });
    expect(chinese).toBeVisible();

    fireEvent.mouseDown(chinese, { button: 0 });

    expect(document.documentElement.lang).toBe("zh");
    expect(localeWrites().at(-1)).toEqual([LOCALE_STORAGE_KEY, "zh"]);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("moves the active option with the arrow keys and wraps at both ends", () => {
    const { search } = openSwitcher();
    const activeId = () => search.getAttribute("aria-activedescendant");

    expect(activeId()).toMatch(/-en$/);

    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(activeId()).toMatch(/-mi$/);

    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(activeId()).toMatch(/-en$/);

    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(activeId()).toMatch(
      new RegExp(`-${LOCALES[LOCALES.length - 1].code}$`),
    );

    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(activeId()).toMatch(/-en$/);
  });

  it("selects the arrowed option with Enter", () => {
    const { search } = openSwitcher();

    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(document.documentElement.lang).toBe("mi");
    expect(localeWrites().at(-1)).toEqual([LOCALE_STORAGE_KEY, "mi"]);
  });

  it("reports no matches, keeps focus and does not commit on Enter", () => {
    const { search, writes } = openSwitcher();

    fireEvent.change(search, { target: { value: "zzzz-no-such-language" } });

    expect(options()).toHaveLength(0);
    const status = screen.getByRole("status");
    expect(status.textContent?.trim()).not.toBe("");
    expect(status.textContent).not.toContain("nav.");
    expect(search).not.toHaveAttribute("aria-activedescendant");

    fireEvent.keyDown(search, { key: "Enter" });

    expect(document.documentElement.lang).toBe("en");
    expect(search).toHaveFocus();
    expect(screen.getByRole("listbox")).toBeVisible();
    expect(vi.mocked(localStorage.setItem).mock.calls).toHaveLength(writes);
  });

  it("clears the search and restores the full list", () => {
    const { search } = openSwitcher();

    fireEvent.change(search, { target: { value: "maori" } });
    expect(options()).toHaveLength(1);

    const clear = screen.getByText("✕").closest("button");
    expect(clear).not.toBeNull();
    fireEvent.click(clear as HTMLButtonElement);

    expect(search).toHaveValue("");
    expect(search).toHaveFocus();
    expect(options()).toHaveLength(LOCALES.length);
  });

  it("closes on Escape and returns focus to the trigger without changing language", () => {
    const { trigger, search, writes } = openSwitcher();

    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Escape" });

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(document.documentElement.lang).toBe("en");
    expect(vi.mocked(localStorage.setItem).mock.calls).toHaveLength(writes);
  });

  it("closes on an outside click but stays open for clicks inside the picker", () => {
    const { trigger } = openSwitcher();

    fireEvent.pointerDown(screen.getByRole("listbox"));
    expect(screen.getByRole("listbox")).toBeVisible();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.click(trigger);
    expect(screen.getByRole("listbox")).toBeVisible();
  });

  it("scrolls the keyboard-active option into view", () => {
    const scrollIntoView = vi.fn();
    const original = Object.getOwnPropertyDescriptor(
      Element.prototype,
      "scrollIntoView",
    );
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      value: scrollIntoView,
      writable: true,
      configurable: true,
    });
    try {
      const { search } = openSwitcher();

      expect(scrollIntoView).toHaveBeenCalled();
      scrollIntoView.mockClear();

      fireEvent.keyDown(search, { key: "ArrowDown" });

      const maori = screen.getByRole("option", { name: "Māori" });
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
      expect(scrollIntoView.mock.instances).toContain(maori);
    } finally {
      if (original) {
        Object.defineProperty(Element.prototype, "scrollIntoView", original);
      } else {
        delete (Element.prototype as { scrollIntoView?: unknown })
          .scrollIntoView;
      }
    }
  });

  it("renders native names in their own language and direction", () => {
    const { search } = openSwitcher();

    const arabic = screen.getByRole("option", { name: "العربية" });
    const bdi = arabic.querySelector("bdi");
    expect(bdi).toHaveAttribute("lang", "ar");
    expect(bdi).toHaveAttribute("dir", "rtl");

    fireEvent.change(search, { target: { value: "arabic" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: "العربية" }), {
      button: 0,
    });

    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("uses translated accessible names and never exposes a raw catalogue key", () => {
    const { trigger } = openSwitcher({ stored: "de", triggerName: "Sprache" });

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("listbox", { name: "Sprache" })).toBeVisible();

    const search = screen.getByRole("combobox");
    const searchName = search.getAttribute("aria-label") ?? "";
    expect(searchName.trim()).not.toBe("");
    expect(searchName).not.toContain("nav.");
  });

  it("works as an in-flow panel inside the mobile drawer", () => {
    const { trigger, search } = openSwitcher({
      variant: "panel",
      triggerName: "Language",
    });

    expect(search).toHaveFocus();
    expect(options()).toHaveLength(LOCALES.length);

    fireEvent.change(search, { target: { value: "maori" } });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(document.documentElement.lang).toBe("mi");
    expect(trigger).toHaveFocus();
  });

  it("closes again when the trigger is clicked a second time", () => {
    const { trigger, writes } = openSwitcher();

    fireEvent.click(trigger);

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(document.documentElement.lang).toBe("en");
    expect(vi.mocked(localStorage.setItem).mock.calls).toHaveLength(writes);
  });
});
