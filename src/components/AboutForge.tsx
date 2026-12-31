import { HeroEmblem } from "./brand/HeroEmblem.js";

const CARDS = [
  {
    title: "Describe",
    body: "Tell AppForge what you want to create.",
  },
  {
    title: "Build",
    body: "Turn your instructions into working software.",
  },
  {
    title: "Improve",
    body: "Refine your product through simple conversations.",
  },
] as const;

/**
 * About AppForge.
 *
 * Two columns on desktop: the product story on the left, the official emblem on
 * a brushed-metal plate on the right. The primary action returns the customer to
 * the working build box rather than to a separate page.
 */
export function AboutForge({
  onStartBuilding,
}: {
  onStartBuilding: () => void;
}) {
  return (
    <section id="about" className="forge-section border-b border-forge-border">
      <div className="forge-container">
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.2em] text-forge-gold uppercase">
              About AppForge
            </p>
            <h2 className="forge-h2 mt-3">
              Your imagination.
              <br />
              Our engineering.
            </h2>

            <div className="mt-5 space-y-3">
              <p className="forge-body">
                AppForge is an AI-powered development platform designed to turn
                ideas into websites, applications and working software.
              </p>
              <p className="forge-body">
                Describe what you want to create in your own words. AppForge
                helps you build, preview, refine and prepare your product for
                launch.
              </p>
              <p className="forge-body">
                Whether you are starting your first business, developing an
                existing company or creating your next software product,
                AppForge puts the development process within reach.
              </p>
              <p className="text-base font-semibold text-forge-text-primary">
                You bring the idea. AppForge helps you build it.
              </p>
            </div>

            <div className="mt-7 grid gap-3 sm:grid-cols-3">
              {CARDS.map((card) => (
                <div
                  key={card.title}
                  className="rounded-xl border border-forge-border bg-forge-surface p-4"
                >
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-forge-gold uppercase">
                    {card.title}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-forge-text-muted">
                    {card.body}
                  </p>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onStartBuilding}
              className="forge-gold-btn mt-7 px-5 py-2.5 text-sm font-semibold"
            >
              Start Building
            </button>
          </div>

          <div className="relative flex min-h-[18rem] items-center justify-center">
            <div className="af-about-plate" aria-hidden="true" />
            <HeroEmblem size="hero" className="relative z-10" />
          </div>
        </div>
      </div>
    </section>
  );
}
