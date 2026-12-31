import { useEffect, useId, useMemo, useRef, useState } from "react";
import { localeKeyCounts, sourceKeyCount } from "../i18n/messages.js";
import { getLocaleFontStack } from "../i18n/localePresentation.js";
import { LOCALES, type LocaleCode } from "../i18n/locales.js";
import { useLocale } from "../i18n/LocaleContext.js";

type LanguageSwitcherProps = {
  variant?: "dropdown" | "panel";
};

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function displayNames(code: string) {
  try {
    return new Intl.DisplayNames([code], { type: "language" });
  } catch {
    return undefined;
  }
}

export function LanguageSwitcher({
  variant = "dropdown",
}: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<LocaleCode>(locale);
  const rootRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();
  const isPanel = variant === "panel";
  const options = useMemo(() => {
    const local = displayNames(locale);
    const english = displayNames("en");
    return LOCALES.map((item) => ({
      ...item,
      searchText: fold(
        [
          item.nativeName,
          item.code,
          local?.of(item.code),
          english?.of(item.code),
        ].join(" "),
      ),
    }));
  }, [locale]);
  const matches = options.filter((item) =>
    item.searchText.includes(fold(query.trim())),
  );
  const current = matches.find((item) => item.code === active) ?? matches[0];

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function pick(code: LocaleCode) {
    setLocale(code);
    close();
  }

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    if (open && current)
      document
        .getElementById(listId + "-" + current.code)
        ?.scrollIntoView?.({ block: "nearest" });
  }, [open, listId, current, query]);

  return (
    <div
      ref={rootRef}
      className={isPanel ? "relative w-full" : "relative"}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <button
        ref={trigger}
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
        aria-expanded={open}
        aria-label={t("nav.language")}
      >
        <span>🌐 {t("nav.language")}</span>
        {isPanel && <span aria-hidden>{open ? "▴" : "▾"}</span>}
      </button>
      {open && (
        <div
          className={`mt-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1 z-200 ${isPanel ? "relative w-full" : "absolute inset-e-0 w-64 max-w-[90vw]"}`}
        >
          <input
            ref={search}
            role="combobox"
            autoComplete="off"
            className="w-full bg-transparent px-3 py-2 text-start text-slate-900 dark:text-white"
            aria-label={t("nav.languageSearch")}
            placeholder={t("nav.languageSearch")}
            aria-controls={listId}
            aria-expanded="true"
            aria-autocomplete="list"
            aria-activedescendant={
              current ? listId + "-" + current.code : undefined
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
              }
              if (
                !current ||
                (event.key !== "ArrowDown" && event.key !== "ArrowUp")
              )
                return;
              event.preventDefault();
              const next =
                matches.indexOf(current) + (event.key === "ArrowDown" ? 1 : -1);
              setActive(matches[(next + matches.length) % matches.length].code);
            }}
          />
          <ul
            id={listId}
            role="listbox"
            aria-label={t("nav.language")}
            className="max-h-[min(50vh,18rem)] overflow-auto"
          >
            {matches.map((item) => {
              const count = localeKeyCounts.get(item.code) ?? 0;
              return (
                <li
                  key={item.code}
                  id={listId + "-" + item.code}
                  role="option"
                  aria-selected={locale === item.code}
                  aria-label={item.nativeName}
                  aria-describedby={
                    count < sourceKeyCount
                      ? listId + "-note-" + item.code
                      : undefined
                  }
                  onMouseDown={(event) => {
                    if (event.button !== 0) return;
                    event.preventDefault();
                    event.stopPropagation();
                    pick(item.code);
                  }}
                  onClick={() => pick(item.code)}
                  className={`cursor-pointer px-4 py-3 text-start text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 ${current?.code === item.code ? "bg-slate-100 dark:bg-slate-700 outline -outline-offset-2" : ""}`}
                >
                  <bdi
                    lang={item.code}
                    dir={item.dir}
                    style={{ fontFamily: getLocaleFontStack(item.code) }}
                  >
                    {item.nativeName}
                  </bdi>
                  {locale === item.code && <span aria-hidden> ✓</span>}
                  {count < sourceKeyCount && (
                    <small className="block" id={listId + "-note-" + item.code}>
                      {t("nav.languageEnglishOnly")}{" "}
                      <bdi dir="ltr">
                        {sourceKeyCount - count}/{sourceKeyCount}
                      </bdi>
                    </small>
                  )}
                </li>
              );
            })}
          </ul>
          {!current && (
            <p role="status" className="px-3 py-2">
              {t("nav.languageEmpty")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
