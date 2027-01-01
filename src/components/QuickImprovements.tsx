import { useMemo, useState } from "react";
import { QUICK_IMPROVEMENTS } from "../lib/quickImprovements.js";

/**
 * Quick improvements.
 *
 * A compact row of suggestions directly above the build box. Hovering or
 * focusing one reveals the complete engineering instruction it would insert;
 * selecting it appends that instruction to the customer's own editable brief.
 *
 * Deliberately text-only — no pill chrome, no cards. The row is a set of
 * underlined labels so it reads as an aid to the brief rather than as a second
 * navigation.
 *
 * Selecting a suggestion never submits a build, never reserves credits and
 * never overwrites existing text: the parent owns the append and the de-dupe.
 */
export function QuickImprovements({
  brief,
  onInsert,
}: {
  brief: string;
  onInsert: (instruction: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const visible = showAll ? QUICK_IMPROVEMENTS : QUICK_IMPROVEMENTS.slice(0, 5);
  const active = useMemo(
    () => QUICK_IMPROVEMENTS.find((item) => item.id === activeId) ?? null,
    [activeId],
  );

  return (
    <div className="mb-2">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[11px] font-semibold tracking-[0.14em] text-forge-text-muted uppercase">
          Quick improvements
        </span>
        <span className="text-[11px] text-forge-text-muted">
          — tap to add to your brief
        </span>
      </div>

      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {visible.map((item) => {
          const added = brief.includes(item.instruction);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={added}
                aria-describedby={
                  activeId === item.id ? "af-qi-tip" : undefined
                }
                onMouseEnter={() => setActiveId(item.id)}
                onMouseLeave={() =>
                  setActiveId((current) =>
                    current === item.id ? null : current,
                  )
                }
                onFocus={() => setActiveId(item.id)}
                onBlur={() =>
                  setActiveId((current) =>
                    current === item.id ? null : current,
                  )
                }
                onClick={() => onInsert(item.instruction)}
                className={[
                  "border-b border-dotted pb-0.5 text-[13px] leading-5 transition-colors",
                  added
                    ? "border-forge-gold/60 text-forge-gold"
                    : "border-forge-border text-forge-text-muted hover:border-forge-gold/60 hover:text-forge-text-primary",
                ].join(" ")}
              >
                {added ? "✓ " : "+ "}
                {item.label}
              </button>
            </li>
          );
        })}

        {QUICK_IMPROVEMENTS.length > 5 && (
          <li>
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              aria-expanded={showAll}
              className="text-[13px] font-semibold text-forge-gold underline decoration-forge-gold/40 underline-offset-4 hover:decoration-forge-gold"
            >
              {showAll ? "Fewer improvements" : "More improvements"}
            </button>
          </li>
        )}
      </ul>

      {/*
        The full instruction. Rendered rather than a title attribute so it is
        reachable on touch (tap focuses the button) and readable by screen
        readers through aria-describedby.
      */}
      <div
        id="af-qi-tip"
        role="status"
        aria-live="polite"
        className="mt-2 min-h-[2.5rem] rounded-lg border border-forge-border bg-forge-surface/70 px-3 py-2 text-[12px] leading-5 text-forge-text-muted"
      >
        {active
          ? active.instruction
          : "Select an improvement to add its full instruction to your brief."}
      </div>
    </div>
  );
}
