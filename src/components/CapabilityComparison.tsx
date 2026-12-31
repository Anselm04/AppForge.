import { CAPABILITIES, type CapabilityId } from "./ProductCapabilities.js";

/**
 * Side-by-side comparison of two capability starter briefs.
 *
 * The point is to show what each brief actually asks AppForge to build, so a
 * customer can pick the closer match before spending a credit. It compares the
 * briefs, not marketing copy.
 */
export function CapabilityComparison({
  ids,
  onClear,
}: {
  ids: CapabilityId[];
  onClear: () => void;
}) {
  const selected = CAPABILITIES.filter((capability) =>
    ids.includes(capability.id),
  );
  if (selected.length !== 2) return null;

  return (
    <section
      aria-labelledby="af-compare-title"
      className="forge-section border-b border-forge-border bg-forge-bg"
    >
      <div className="forge-container">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="af-compare-title" className="forge-h2">
            Comparing two starts
          </h2>
          <button
            type="button"
            onClick={onClear}
            className="text-sm font-semibold text-forge-gold underline decoration-forge-gold/40 underline-offset-4"
          >
            Clear comparison
          </button>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {selected.map((capability) => (
            <article
              key={capability.id}
              className="rounded-card border border-forge-border bg-forge-surface p-5"
            >
              <p className="text-[11px] font-semibold tracking-[0.16em] text-forge-gold uppercase">
                {capability.label}
              </p>
              <h3 className="mt-2 text-base font-semibold text-forge-text-primary">
                {capability.heading}
              </h3>
              <p className="mt-2 text-sm leading-6 text-forge-text-muted">
                {capability.description}
              </p>

              <p className="mt-4 text-[11px] font-semibold tracking-[0.14em] text-forge-text-muted uppercase">
                The starter brief includes
              </p>
              <ul className="mt-2 space-y-1.5">
                {capability.brief
                  .replace(/^Build\s+/i, "")
                  .split(/(?<=[.;])\s+/)
                  .filter(Boolean)
                  .map((sentence) => (
                    <li
                      key={sentence}
                      className="flex items-start gap-2 text-sm leading-6 text-forge-text-muted"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 text-forge-gold"
                      >
                        •
                      </span>
                      <span>{sentence}</span>
                    </li>
                  ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
