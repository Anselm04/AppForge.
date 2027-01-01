import { useCallback, useEffect, useRef, useState } from "react";
import { STARTER_TEMPLATES } from "../lib/starterTemplates.js";

/**
 * Starter template carousel.
 *
 * A native scroll-snap rail, so swiping works without JavaScript and the arrow
 * buttons are an extra affordance rather than the only way to move. Choosing a
 * template only appends its brief to the customer's own text.
 */
export function StarterTemplates({
  brief,
  onUse,
}: {
  brief: string;
  onUse: (text: string) => void;
}) {
  const railRef = useRef<HTMLUListElement | null>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const sync = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const max = rail.scrollWidth - rail.clientWidth;
    setAtStart(rail.scrollLeft <= 2);
    setAtEnd(max <= 2 || rail.scrollLeft >= max - 2);
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    sync();
    rail.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      rail.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [sync]);

  const scrollBy = (direction: 1 | -1) => {
    const rail = railRef.current;
    if (!rail) return;
    const reduce =
      document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollBy({
      left: direction * Math.max(240, rail.clientWidth * 0.8),
      behavior: reduce ? "auto" : "smooth",
    });
  };

  return (
    <section aria-label="Starter templates">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-forge-text-muted uppercase">
          Or start from a template
        </p>
        <div className="flex gap-1.5">
          <button
            type="button"
            className="af-rail-nav"
            onClick={() => scrollBy(-1)}
            disabled={atStart}
            aria-label="Previous templates"
          >
            ←
          </button>
          <button
            type="button"
            className="af-rail-nav"
            onClick={() => scrollBy(1)}
            disabled={atEnd}
            aria-label="More templates"
          >
            →
          </button>
        </div>
      </div>

      <ul
        ref={railRef}
        className="af-rail"
        tabIndex={0}
        aria-label="Starter templates"
      >
        {STARTER_TEMPLATES.map((template) => {
          const used = brief.includes(template.brief);
          return (
            <li key={template.id} className="af-rail-card">
              <button
                type="button"
                className="af-rail-tile"
                onClick={() => onUse(template.brief)}
                aria-pressed={used}
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  {template.glyph}
                </span>
                <span className="mt-2 text-sm font-semibold text-forge-text-primary">
                  {template.name}
                </span>
                <span className="mt-1 line-clamp-3 text-[12px] leading-5 text-forge-text-muted">
                  {template.brief}
                </span>
                <span className="mt-2 text-[11px] font-semibold tracking-[0.1em] text-forge-gold uppercase">
                  {used ? "✓ Added" : "Use template"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
