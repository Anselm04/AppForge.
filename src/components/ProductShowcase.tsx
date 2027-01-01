import { APPFORGE_PRODUCT_CARD_URL } from "../lib/brandAssets.js";

/**
 * Featured showcase, directly below the hero build window.
 *
 * Uses the official AppForge product artwork: floating metallic laptop, tablet
 * and smartphone with illuminated golden wireframes on midnight sapphire.
 */
export function ProductShowcase({
  onStartBuilding,
  onExploreCapabilities,
}: {
  onStartBuilding: () => void;
  onExploreCapabilities: () => void;
}) {
  return (
    <section className="forge-section" aria-labelledby="af-showcase-title">
      <div className="forge-container">
        <div className="overflow-hidden rounded-card border border-forge-border bg-forge-surface shadow-[var(--forge-shadow)]">
          <div className="grid items-center gap-0 lg:grid-cols-[1.05fr_1fr]">
            <div className="order-2 p-6 sm:p-9 lg:order-1">
              <p className="text-[11px] font-semibold tracking-[0.2em] text-forge-gold uppercase">
                AppForge
              </p>
              <h2
                id="af-showcase-title"
                className="forge-h2 mt-3 text-balance"
              >
                One idea. Endless possibilities.
              </h2>
              <p className="mt-2 text-lg font-medium text-forge-text-primary">
                From imagination to creation.
              </p>
              <p className="forge-body mt-4 max-w-prose">
                Build apps, websites, software, intelligent tools and AI-powered experiences
                using everyday language.
              </p>
              <p className="forge-body mt-2 max-w-prose">
                Describe your idea. Watch it take shape. Refine it until it feels right.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onStartBuilding}
                  className="forge-gold-btn px-5 py-2.5 text-sm font-semibold"
                >
                  Start Building
                </button>
                <button
                  type="button"
                  onClick={onExploreCapabilities}
                  className="forge-ghost-btn px-5 py-2.5 text-sm font-semibold"
                >
                  Explore What You Can Create
                </button>
              </div>
            </div>

            {/* Full-bleed artwork. The aspect box reserves the space so the card
                never jumps while the image streams in. */}
            <div className="order-1 aspect-[16/10] w-full overflow-hidden bg-slate-950 lg:order-2 lg:aspect-auto lg:h-full lg:min-h-[22rem]">
              <img
                src={APPFORGE_PRODUCT_CARD_URL}
                alt="AppForge product artwork: a floating metallic laptop, tablet and smartphone connected by illuminated golden wireframes on a midnight blue background"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover object-center"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
