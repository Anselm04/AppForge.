import { CAPABILITY_GRAPHICS } from "../lib/brandAssets.js";

/**
 * The six product capability cards.
 *
 * Each card carries its own cinematic artwork, a heading and a description, and
 * an action that appends a relevant starter brief to the customer's own text.
 * Games is marked as in development and its action is disabled, so the grid
 * never implies unavailable functionality is live.
 *
 * Selecting a card never submits a build and never consumes credits.
 */
export type CapabilityId = keyof typeof CAPABILITY_GRAPHICS;

type Capability = {
  id: CapabilityId;
  label: string;
  heading: string;
  description: string;
  action: string;
  brief: string;
  /** Present only while the engine support is still being built. */
  status?: string;
  disabled?: boolean;
};

export const CAPABILITIES: readonly Capability[] = [
  {
    id: "apps",
    label: "Apps",
    heading: "Build the next app people love.",
    description:
      "Turn your idea into an intuitive application designed around the people who will use it.",
    action: "Build an App",
    brief:
      "Build a responsive web application with user accounts, a dashboard, persistent data and an administration area. Keep the interface simple enough for a first-time visitor to use without instructions.",
  },
  {
    id: "games",
    label: "Games",
    heading: "Create worlds worth exploring.",
    description:
      "Bring your gaming concepts to life through the future integration of TrillionEngine.",
    action: "Games in development",
    brief:
      "Build a browser game with player movement, objectives, scoring, collision detection and a restart control.",
    status: "In development",
    disabled: true,
  },
  {
    id: "tools",
    label: "Tools",
    heading: "Make everyday tasks easier.",
    description:
      "Create practical digital tools that simplify work, save time and automate repetitive processes.",
    action: "Build a Tool",
    brief:
      "Build a practical business tool that replaces a repetitive manual process. Include clear inputs, validation, saved records and a summary view of what the tool has produced.",
  },
  {
    id: "software",
    label: "Software",
    heading: "Software built around your needs.",
    description:
      "Create custom software designed around your business, your processes and your ambitions.",
    action: "Build Software",
    brief:
      "Build business management software with customers, invoices, inventory and reporting. Include search, a monthly revenue summary, role-based staff permissions and persistent data.",
  },
  {
    id: "websites",
    label: "Websites",
    heading: "Make your first impression unforgettable.",
    description:
      "Create beautiful, responsive websites that showcase your brand and connect you with customers.",
    action: "Build a Website",
    brief:
      "Build a responsive business website with a homepage, services, an about section, opening hours, a contact form and a private staff inbox for enquiries.",
  },
  {
    id: "agents",
    label: "AI Agents",
    heading: "Put intelligence to work.",
    description:
      "Create AI assistants and agents designed to communicate, organise information and automate supported tasks.",
    action: "Build an AI Agent",
    brief:
      "Build an AI customer support assistant that answers questions from an approved business knowledge base, keeps conversation context and escalates unresolved enquiries to a person.",
  },
] as const;

export function ProductCapabilities({
  brief,
  onApplyPrompt,
  onStartBuilding,
  onCompare,
  compared,
}: {
  brief: string;
  onApplyPrompt: (text: string) => void;
  onStartBuilding: () => void;
  onCompare: (id: CapabilityId) => void;
  compared: CapabilityId[];
}) {
  return (
    <section
      id="capabilities"
      className="forge-section border-b border-forge-border"
    >
      <div className="forge-container">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-forge-gold uppercase">
            What you can build
          </p>
          <h2 className="forge-h2 mt-3">Six ways to start.</h2>
          <p className="forge-body mt-3">
            Choose the closest match. AppForge adds a starter brief to your own
            text — edit it however you like before you build.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((capability, index) => {
            const added = brief.includes(capability.brief);
            const isCompared = compared.includes(capability.id);
            return (
              <article
                key={capability.id}
                className="af-card-rise group flex h-full flex-col overflow-hidden rounded-card border border-forge-border bg-forge-surface shadow-[var(--forge-shadow-soft)] transition-colors hover:border-forge-gold/40"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950">
                  <img
                    src={CAPABILITY_GRAPHICS[capability.id]}
                    alt={`${capability.label} artwork`}
                    loading="lazy"
                    decoding="async"
                    width={640}
                    height={360}
                    className="h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                  <span className="absolute top-3 left-3 rounded-full bg-slate-950/70 px-2.5 py-1 text-[10px] font-semibold tracking-[0.14em] text-white uppercase">
                    {capability.label}
                  </span>
                  {capability.status && (
                    <span className="absolute top-3 right-3 rounded-full border border-forge-gold/50 bg-slate-950/70 px-2.5 py-1 text-[10px] font-semibold tracking-[0.1em] text-forge-gold uppercase">
                      {capability.status}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-base font-semibold text-forge-text-primary">
                    {capability.heading}
                  </h3>
                  <p className="mt-2 flex-1 text-sm leading-6 text-forge-text-muted">
                    {capability.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={capability.disabled}
                      onClick={() => {
                        onApplyPrompt(capability.brief);
                        onStartBuilding();
                      }}
                      className={[
                        "px-4 py-2 text-sm font-semibold",
                        capability.disabled
                          ? "cursor-not-allowed rounded-xl border border-forge-border text-forge-text-muted opacity-60"
                          : "forge-gold-btn",
                      ].join(" ")}
                    >
                      {added ? "✓ Added to brief" : capability.action}
                    </button>

                    {!capability.disabled && (
                      <button
                        type="button"
                        aria-pressed={isCompared}
                        onClick={() => onCompare(capability.id)}
                        className={[
                          "text-[12px] font-semibold underline decoration-dotted underline-offset-4",
                          isCompared
                            ? "text-forge-gold decoration-forge-gold"
                            : "text-forge-text-muted decoration-forge-border hover:text-forge-text-primary",
                        ].join(" ")}
                      >
                        {isCompared ? "✓ Comparing" : "Compare"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
