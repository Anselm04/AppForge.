import { useEffect, useId, useMemo, useRef, useState } from "react";
import { LOCALES, type LocaleCode } from "../i18n/locales.js";
import { useLocale } from "../i18n/LocaleContext.js";

type LanguageSwitcherProps = {
  /** `panel` expands in-flow so the list is not clipped inside a mobile drawer. */
  variant?: "dropdown" | "panel";
};

/**
 * Case- and accent-insensitive search key, so "maori" finds "Māori" and a
 * customer never has to reproduce a macron to reach their own language.
 */
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function displayNames(locale: string) {
  try {
    return new Intl.DisplayNames([locale], { type: "language" });
  } catch {
    return undefined;
  }
}

function displayName(names: Intl.DisplayNames | undefined, code: string) {
  try {
    return names?.of(code) ?? "";
  } catch {
    return "";
  }
}

/**
 * Use the translated catalogue entry when the catalogue ships that key, and the
 * English source text otherwise. A missing key must never surface as a raw key
 * such as `nav.languageSearch` in an accessible name.
 */
function label(t: (key: string) => string, key: string, fallback: string) {
  const value = t(key);
  return value && value !== key ? value : fallback;
}

export function LanguageSwitcher({
  variant = "dropdown",
}: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<LocaleCode>(locale);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const isPanel = variant === "panel";

  // Each option is searchable by its own name, its code, and the language's
  // name in the current interface language and in English.
  const options = useMemo(() => {
    const local = displayNames(locale);
    const english = displayNames("en");
    return LOCALES.map((item) => ({
      ...item,
      searchText: fold(
        [
          item.nativeName,
          item.code,
          displayName(local, item.code),
          displayName(english, item.code),
        ].join(" "),
      ),
    }));
  }, [locale]);

  const needle = fold(query.trim());
  const matches = options.filter((item) => item.searchText.includes(needle));
  const current = matches.find((item) => item.code === active) ?? matches[0];
  const currentCode = current?.code;

  const searchLabel = label(t, "nav.languageSearch", "Search languages");
  const clearLabel = label(t, "nav.languageClear", "Clear search");
  const emptyLabel = label(t, "nav.languageEmpty", "No languages found");

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function pick(code: LocaleCode) {
    setLocale(code);
    close();
  }

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  // Keep the keyboard-active option inside the scrollable list.
  useEffect(() => {
    if (!open || !currentCode) return;
    document
      .getElementById(`${listId}-${currentCode}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, listId, currentCode, query]);

  return (
    <div
      ref={rootRef}
      className={isPanel ? "relative w-full" : "relative"}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setActive(locale);
          setQuery("");
          setOpen(!open);
        }}
        className={
          isPanel
            ? "w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-start"
            : "p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
        }
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("nav.language")}
      >
        <span>🌐 {t("nav.language")}</span>
        {isPanel && <span aria-hidden>{open ? "▴" : "▾"}</span>}
      </button>
      {open && (
        <div
          className={`mt-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1 z-200 ${
            isPanel ? "relative w-full" : "absolute inset-e-0 w-64 max-w-[90vw]"
          }`}
        >
          <div className="flex items-center gap-1 px-2">
            <input
              ref={searchRef}
              role="combobox"
              autoComplete="off"
              className="w-full min-w-0 bg-transparent px-1 py-2 text-start text-slate-900 dark:text-white"
              aria-label={searchLabel}
              placeholder={searchLabel}
              aria-controls={listId}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-activedescendant={
                current ? `${listId}-${current.code}` : undefined
              }
              value={query}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setQuery(value);
                setActive(
                  options.find((item) =>
                    item.searchText.includes(fold(value.trim())),
                  )?.code ?? locale,
                );
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (current) pick(current.code);
                  return;
                }
                if (
                  !current ||
                  (event.key !== "ArrowDown" && event.key !== "ArrowUp")
                ) {
                  return;
                }
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                const index = matches.indexOf(current);
                setActive(
                  matches[(index + step + matches.length) % matches.length]
                    .code,
                );
              }}
            />
            {query !== "" && (
              <button
                type="button"
                className="shrink-0 rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                aria-label={clearLabel}
                onClick={() => {
                  setQuery("");
                  setActive(locale);
                  searchRef.current?.focus();
                }}
              >
                ✕
              </button>
            )}
          </div>
          <ul
            id={listId}
            role="listbox"
            aria-label={t("nav.language")}
            className="max-h-[min(50vh,18rem)] overflow-auto"
          >
            {matches.map((item) => (
              <li
                key={item.code}
                id={`${listId}-${item.code}`}
                role="option"
                aria-selected={locale === item.code}
                aria-label={item.nativeName}
                onMouseDown={(event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  pick(item.code);
                }}
                onClick={() => pick(item.code)}
                className={`cursor-pointer px-4 py-3 text-start text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 ${
                  currentCode === item.code
                    ? "bg-slate-100 dark:bg-slate-700 outline -outline-offset-2"
                    : ""
                }`}
              >
                <bdi lang={item.code} dir={item.dir}>
                  {item.nativeName}
                </bdi>
                {locale === item.code && <span aria-hidden> ✓</span>}
              </li>
            ))}
          </ul>
          {!current && (
            <p
              role="status"
              className="px-3 py-2 text-sm text-slate-600 dark:text-slate-300"
            >
              {emptyLabel}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
