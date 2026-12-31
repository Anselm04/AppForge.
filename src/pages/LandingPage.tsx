import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import "../landing.css";
import { BuildPromptComposer } from "../components/BuildPromptComposer.js";
import {
  DaylightSlider,
  DAYLIGHT_MANUAL_KEY,
  DAYLIGHT_STORAGE_KEY,
  daylightForLocalTime,
  daylightPhase,
  daylightTints,
} from "../components/DaylightSlider.js";
import { QuickImprovements } from "../components/QuickImprovements.js";
import { StarterTemplates } from "../components/StarterTemplates.js";
import { ProductShowcase } from "../components/ProductShowcase.js";
import {
  ProductCapabilities,
  type CapabilityId,
} from "../components/ProductCapabilities.js";
import { CapabilityComparison } from "../components/CapabilityComparison.js";
import { AboutForge } from "../components/AboutForge.js";
import { FaqSection } from "../components/FaqSection.js";
import { HeroEmblem } from "../components/brand/HeroEmblem.js";
import { PageMeta } from "../components/layout/PageMeta.js";
import { Button } from "../design-system/Button.js";
import { GlassCard } from "../design-system/GlassCard.js";
import { Section } from "../design-system/Section.js";
import { useHeroParallax } from "../hooks/useHeroParallax.js";
import { useLocale } from "../i18n/LocaleContext.js";
import { BUILD_CREDIT_COST } from "../lib/credits.js";
import { useMotionPreference } from "../lib/motionPreference.js";
import { FEATURE_GRAPHICS } from "../lib/brandAssets.js";
import { PLATFORM_FEATURES, featurePath } from "../lib/platformFeatures.js";
import { PROMPT_MAX_CHARS } from "../lib/prompt.js";
import { readPromptDraft, writePromptDraft } from "../lib/promptDraft.js";
import { publicClaimForEvidence } from "../lib/publicCapabilityClaims.js";

const LANDING_PLANS = [
  {
    key: "free",
    nameKey: "pricing.freeName",
    descriptionKey: "pricing.freeDesc",
    price: "$0",
    featureKeys: [
      "pricing.freeF1",
      "pricing.freeF2",
      "pricing.freeF3",
      "pricing.freeF4",
    ],
  },
  {
    key: "starter",
    nameKey: "pricing.starterName",
    descriptionKey: "pricing.starterDesc",
    price: "$79",
    featureKeys: [
      "pricing.starterF1",
      "pricing.starterF2",
      "pricing.starterF3",
      "pricing.starterF4",
      "pricing.starterF5",
      "pricing.starterF6",
    ],
  },
  {
    key: "builder",
    nameKey: "pricing.builderName",
    descriptionKey: "pricing.builderDesc",
    price: "$199",
    featureKeys: [
      "pricing.builderF1",
      "pricing.builderF2",
      "pricing.builderF3",
      "pricing.builderF4",
      "pricing.builderF5",
      "pricing.builderF6",
    ],
  },
  {
    key: "studio",
    nameKey: "pricing.studioName",
    descriptionKey: "pricing.studioDesc",
    price: "$499",
    featureKeys: [
      "pricing.studioF1",
      "pricing.studioF2",
      "pricing.studioF3",
      "pricing.studioF4",
      "pricing.studioF5",
      "pricing.studioF6",
    ],
  },
  {
    key: "enterprise",
    nameKey: "pricing.enterpriseName",
    descriptionKey: "pricing.enterpriseDesc",
    price: "$2,499+",
    featureKeys: [
      "pricing.enterpriseF1",
      "pricing.enterpriseF2",
      "pricing.enterpriseF3",
      "pricing.enterpriseF4",
      "pricing.enterpriseF5",
      "pricing.enterpriseF6",
    ],
  },
] as const;

const BUILD_SUGGESTION_KEYS = [
  "landing.suggestion1",
  "landing.suggestion2",
  "landing.suggestion3",
] as const;

const WORKFLOW_STEPS = [
  {
    number: "01",
    titleKey: "landing.flowStep1Title",
    bodyKey: "landing.flowStep1Body",
  },
  {
    number: "02",
    titleKey: "landing.flowStep2Title",
    bodyKey: "landing.flowStep2Body",
  },
  {
    number: "03",
    titleKey: "landing.flowStep3Title",
    bodyKey: "landing.flowStep3Body",
  },
  {
    number: "04",
    titleKey: "landing.flowStep4Title",
    bodyKey: "landing.flowStep4Body",
  },
] as const;

const PRICING_PROMISE_KEYS = [
  "landing.promise1",
  "landing.promise2",
  "landing.promise3",
  "landing.promise4",
] as const;

/**
 * The six product categories under the hero emblem. Each one is a real control:
 * selecting it appends a starter brief to the build box. `noteKey` marks a
 * category whose full engine support is still in development, so the row never
 * implies unavailable functionality is live.
 */
const HERO_CAPABILITIES = [
  {
    id: "apps",
    labelKey: "landing.capabilityApps",
    promptKey: "landing.starterApps",
  },
  {
    id: "games",
    labelKey: "landing.capabilityGames",
    promptKey: "landing.starterGames",
    noteKey: "landing.capabilityGamesNote",
    hintKey: "landing.capabilityGamesHint",
  },
  {
    id: "tools",
    labelKey: "landing.capabilityTools",
    promptKey: "landing.starterTools",
  },
  {
    id: "software",
    labelKey: "landing.capabilitySoftware",
    promptKey: "landing.starterSoftware",
  },
  {
    id: "websites",
    labelKey: "landing.capabilityWebsites",
    promptKey: "landing.starterWebsites",
  },
  {
    id: "agents",
    labelKey: "landing.capabilityAgents",
    promptKey: "landing.starterAgents",
  },
] as const;

/** The textarea id the composer owns, used to return focus to the build box. */
const BUILD_TEXTAREA_ID = "appforge-build-prompt";

export function LandingPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [daylight, setDaylight] = useState(50);
  const [daylightManual, setDaylightManual] = useState(false);
  const [compared, setCompared] = useState<CapabilityId[]>([]);
  const heroRef = useRef<HTMLElement | null>(null);
  const { reduceMotion, setReduceMotion } = useMotionPreference();
  useHeroParallax(heroRef, !reduceMotion);

  // sessionStorage is read after mount: doing it in the initialiser makes the
  // first client render disagree with the server HTML (hydration mismatch).
  useEffect(() => {
    setPrompt(readPromptDraft());
  }, []);

  useEffect(() => {
    try {
      const storedManual =
        window.localStorage.getItem(DAYLIGHT_MANUAL_KEY) === "true";
      const stored = window.localStorage.getItem(DAYLIGHT_STORAGE_KEY);
      if (storedManual && stored !== null) {
        const parsed = Number(stored);
        if (Number.isFinite(parsed)) {
          setDaylight(Math.max(0, Math.min(100, Math.round(parsed))));
          setDaylightManual(true);
          return;
        }
      }
    } catch {
      /* ignore quota / private mode */
    }
    setDaylight(daylightForLocalTime());
  }, []);

  const setDaylightValue = (next: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(next)));
    setDaylight(clamped);
    setDaylightManual(true);
    try {
      window.localStorage.setItem(DAYLIGHT_STORAGE_KEY, String(clamped));
      window.localStorage.setItem(DAYLIGHT_MANUAL_KEY, "true");
    } catch {
      /* ignore quota / private mode */
    }
  };

  const phase = daylightPhase(daylight);
  const tints = daylightTints(daylight);

  const handlePromptSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) return;
    writePromptDraft(cleanPrompt);
    navigate("/signup?next=/");
  };

  /**
   * Appends text to the build box without ever overwriting what the customer
   * already wrote, without duplicating an identical block, without submitting a
   * build and without reserving credits. Shared by the capability row, the
   * Quick improvements row and the starter templates.
   */
  const appendToBrief = (raw: string) => {
    const addition = raw.trim();
    if (!addition) return;
    const current = prompt.trim();
    if (current.includes(addition)) {
      focusBuildBox();
      return;
    }
    const next = (current ? `${current}\n\n${addition}` : addition).slice(
      0,
      PROMPT_MAX_CHARS,
    );
    setPrompt(next);
    writePromptDraft(next);
    // Focus after the value lands so the caret sits at the end of the brief.
    window.requestAnimationFrame(() => {
      const field = document.getElementById(
        BUILD_TEXTAREA_ID,
      ) as HTMLTextAreaElement | null;
      if (!field) return;
      field.focus();
      field.setSelectionRange(next.length, next.length);
    });
  };

  const applyCapability = (promptKey: string) => appendToBrief(t(promptKey));

  /**
   * Returns the customer to the working build box and focuses the field, keeping
   * whatever draft is already there. Scrolling is instant when the visitor has
   * asked for reduced motion (OS setting or the explicit switch).
   */
  function focusBuildBox() {
    const field = document.getElementById(
      BUILD_TEXTAREA_ID,
    ) as HTMLTextAreaElement | null;
    if (!field) return;
    const reduce =
      document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    field.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "center",
    });
    field.focus({ preventScroll: true });
  }

  /** Secondary showcase action: reveals the six capability cards below. */
  const scrollToCapabilities = () => {
    const section = document.getElementById("capabilities");
    if (!section) return;
    const reduce =
      document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  };

  /**
   * Comparison holds at most two capabilities: selecting a third replaces the
   * oldest, so the panel never has to explain why a third was ignored.
   */
  const toggleCompare = (id: CapabilityId) => {
    setCompared((current) => {
      if (current.includes(id)) return current.filter((entry) => entry !== id);
      if (current.length < 2) return [...current, id];
      return [current[1], id];
    });
  };

  const suggestions = BUILD_SUGGESTION_KEYS.map((key) => t(key));

  return (
    <>
      <PageMeta
        title={t("landing.metaTitle")}
        description={t("landing.metaDesc")}
      />

      <section
        ref={heroRef}
        className="af-hero"
        data-phase={phase}
        style={
          {
            "--hero-sunrise": tints.sunrise,
            "--hero-day": tints.day,
            "--hero-night": tints.night,
          } as CSSProperties
        }
      >
        {/* Full-width scenic New Zealand alpine background */}
        <div className="af-hero-bg" aria-hidden="true" />

        {/* Three scene tints crossfade continuously as the daylight control
            moves: golden sunrise, bright midday, midnight starlight. */}
        <div className="af-hero-tint af-hero-tint-sunrise" aria-hidden="true" />
        <div className="af-hero-tint af-hero-tint-day" aria-hidden="true" />
        <div className="af-hero-tint af-hero-tint-night" aria-hidden="true" />
        <div className="af-hero-stars" aria-hidden="true" />

        {/* A soft bed behind the copy that flips with the phase, so the
            lettering is never mid-tone on a mid-tone photograph. */}
        <div className="af-hero-copy-light" aria-hidden="true" />
        <div className="af-hero-copy-dark" aria-hidden="true" />

        {/* Subtle, faint glint animating slowly along the existing gold trails */}
        <div className="af-hero-glint" aria-hidden="true" />

        {/* Blends the lower edge into the next section */}
        <div className="af-hero-blend" aria-hidden="true" />

        <div className="forge-container relative z-10 py-8 sm:py-10 lg:py-12">
          <div className="mx-auto max-w-6xl text-center">
            {/* The official badge already carries the AppForge wordmark, so no
                separate lettering sits beside it. */}
            <HeroEmblem size="hero" className="mx-auto mb-4" />

            <ul
              className="af-capability-row"
              aria-label={t("landing.capabilitiesLabel")}
            >
              {HERO_CAPABILITIES.map((capability, index) => {
                const starter = t(capability.promptKey);
                const selected = Boolean(starter) && prompt.includes(starter);
                return (
                  <li
                    key={capability.id}
                    className="inline-flex items-center gap-2"
                  >
                    {index > 0 && (
                      <span
                        aria-hidden="true"
                        className="af-capability-dot hidden sm:inline"
                      >
                        •
                      </span>
                    )}
                    <button
                      type="button"
                      aria-pressed={selected}
                      title={
                        "hintKey" in capability
                          ? t(capability.hintKey)
                          : undefined
                      }
                      onClick={() => applyCapability(capability.promptKey)}
                      className="af-capability"
                    >
                      <span className="af-metal-gold-text">
                        {t(capability.labelKey)}
                      </span>
                      {"noteKey" in capability && (
                        <span className="af-capability-note">
                          {t(capability.noteKey)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            <h1 className="forge-h1 mx-auto mt-5 max-w-3xl">
              <span className="af-hero-ink block">
                {t("landing.heroTitleLine1")}
              </span>
              <span className="af-metal-gold-text mt-1 block">
                {t("landing.heroTitleLine2")}
              </span>
            </h1>
            <p className="af-hero-ink-soft mx-auto mt-4 max-w-2xl text-base font-medium leading-7 sm:text-lg">
              {t("landing.heroSubtitle")}
            </p>
          </div>

          <div className="mx-auto mt-6 max-w-3xl text-start sm:mt-7">
            {/* Quick improvements sit directly above the build box: selecting one
                only edits the customer's own brief. */}
            <QuickImprovements brief={prompt} onInsert={appendToBrief} />
            <BuildPromptComposer
              value={prompt}
              onChange={(value) => {
                const next = value.slice(0, PROMPT_MAX_CHARS);
                setPrompt(next);
                writePromptDraft(next);
              }}
              onSubmit={handlePromptSubmit}
              submitLabel={t("landing.ctaPrimary")}
              placeholder={t("landing.heroPlaceholder")}
              maxLength={PROMPT_MAX_CHARS}
              helperText={t("landing.heroHelper")}
              /*
                `suggestions` is deliberately not passed. The composer renders
                each suggestion as a button that REPLACES the textarea value via
                onChange, which would discard a brief the customer has already
                written. Quick improvements above the box append instead.
              */
            />
          </div>

          {/* Starter templates sit directly below the build window. Choosing one
              only appends its brief to the customer's own text. */}
          <div className="mx-auto mt-6 max-w-5xl">
            <StarterTemplates brief={prompt} onUse={appendToBrief} />
          </div>

          <div className="af-hero-ink-soft mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm">
            <span className="font-medium">{t("landing.heroChip1")}</span>
            <span className="font-medium">{t("landing.heroChip2")}</span>
            <Link
              to="/pricing"
              className="af-hero-ink font-semibold underline decoration-forge-gold/60 underline-offset-4 hover:text-forge-gold"
            >
              {t("landing.ctaSecondary")}
            </Link>
          </div>

          {/* Daylight control: crossfades the scene without touching the brief,
              the build or the credits. It follows the visitor's clock until they
              choose a phase themselves. */}
          <DaylightSlider
            value={daylight}
            onChange={setDaylightValue}
            followingLocalTime={!daylightManual}
          />

          {/* Calm mode. The switch writes data-reduce-motion on <html>, which
              parks the scenery drift, the emblem tilt and the sheen. */}
          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={reduceMotion}
              onClick={() => setReduceMotion(!reduceMotion)}
              className="af-daylight-preset"
            >
              {reduceMotion ? "Reduce motion: on" : "Reduce motion: off"}
            </button>
          </div>
        </div>
      </section>

      {/* Featured AppForge Showcase: One Idea. Endless Possibilities. */}
      <ProductShowcase
        onStartBuilding={focusBuildBox}
        onExploreCapabilities={scrollToCapabilities}
      />

      {/* Coordinated Product Capability Cards */}
      <ProductCapabilities
        brief={prompt}
        onApplyPrompt={appendToBrief}
        onStartBuilding={focusBuildBox}
        onCompare={toggleCompare}
        compared={compared}
      />

      <CapabilityComparison ids={compared} onClear={() => setCompared([])} />

      <AboutForge onStartBuilding={focusBuildBox} />

      <section
        className="border-b border-forge-border bg-forge-surface"
        aria-label={t("landing.flowLabel")}
      >
        <div className="forge-container py-10 sm:py-12">
          <ol className="grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((step) => (
              <li key={step.number} className="flex items-start gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-forge-border bg-forge-bg text-xs font-semibold text-forge-gold">
                  {step.number}
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-forge-text-primary">
                    {t(step.titleKey)}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-forge-text-muted">
                    {t(step.bodyKey)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <Section
        id="features"
        title={t("landing.powerTitle")}
        subtitle={t("landing.powerSubtitle")}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_FEATURES.slice(0, 6).map((feature) => {
            const claim = publicClaimForEvidence(feature.evidence);
            const artwork = FEATURE_GRAPHICS[feature.id];
            return (
              <Link key={feature.id} to={featurePath(feature.id)}>
                <GlassCard className="h-full">
                  {artwork ? (
                    <div className="relative -mx-6 -mt-6 mb-4 aspect-[16/9] overflow-hidden rounded-t-card bg-slate-950">
                      <img
                        src={artwork}
                        alt={t(`${feature.i18nKey}.title`)}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                      <span className="forge-badge absolute top-3 right-3 text-xs">
                        {claim.customerLabel}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-2xl">{feature.icon}</span>
                      <span className="forge-badge text-xs">
                        {claim.customerLabel}
                      </span>
                    </div>
                  )}
                  <h3 className="mt-3 font-semibold">
                    {t(`${feature.i18nKey}.title`)}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-forge-text-muted">
                    {t(`${feature.i18nKey}.hero`)}
                  </p>
                  {!claim.canPromise && (
                    <p className="mt-3 text-xs leading-5 text-forge-text-muted">
                      {claim.explanation}
                    </p>
                  )}
                </GlassCard>
              </Link>
            );
          })}
        </div>
        <div className="mt-7 text-center">
          <Link to="/discover">
            <Button variant="secondary">{t("landing.allFeatures")}</Button>
          </Link>
        </div>
      </Section>

      <Section
        id="pricing"
        title={t("landing.pricingHeading")}
        subtitle={t("landing.pricingSubheading")}
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {LANDING_PLANS.map((plan) => {
            const featured = plan.key === "builder";
            return (
              <GlassCard
                key={plan.key}
                className={`relative flex h-full flex-col ${featured ? "forge-gradient-border" : ""}`}
                hover
              >
                {featured && (
                  <span className="absolute -top-3 left-5 rounded-full bg-forge-gold px-3 py-1 text-[10px] font-semibold tracking-wider text-forge-bg">
                    {t("pricing.mostPopular")}
                  </span>
                )}
                <h3 className="text-lg font-semibold text-forge-text-primary">
                  {t(plan.nameKey)}
                </h3>
                <p className="mt-2 min-h-10 text-sm leading-5 text-forge-text-muted">
                  {t(plan.descriptionKey)}
                </p>
                <div className="mt-5">
                  <span className="text-3xl font-bold text-forge-text-primary">
                    {plan.price}
                  </span>
                  <span className="text-sm text-forge-text-muted">
                    {t("pricing.perMonth")} USD
                  </span>
                </div>
                <ul className="mt-5 flex-1 space-y-2 text-sm text-forge-text-muted">
                  {plan.featureKeys.map((featureKey) => (
                    <li key={featureKey} className="flex items-start gap-2">
                      <span className="mt-0.5 text-forge-cyan">✓</span>
                      <span>{t(featureKey)}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/pricing"
                  className="mt-6 block"
                  aria-label={`${t("landing.viewPlan")} — ${t(plan.nameKey)}`}
                >
                  <Button
                    variant={featured ? "primary" : "secondary"}
                    className="w-full"
                  >
                    {t("landing.viewPlan")}
                  </Button>
                </Link>
              </GlassCard>
            );
          })}
        </div>

        <GlassCard className="mt-8" hover={false}>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
            <div>
              <div className="forge-badge inline-flex text-xs">
                {t("landing.costBadge")}
              </div>
              <h3 className="mt-4 text-2xl font-semibold text-forge-text-primary">
                Clear pricing. No unexpected surprises.
              </h3>
              <p className="mt-3 text-sm leading-6 text-forge-text-muted">
                Choose a plan that suits your project. Your included credits
                help you create, develop and improve your products.
              </p>
              <p className="mt-3 text-sm leading-6 text-forge-text-muted">
                More complex projects and additional development may require
                extra credits.
              </p>
              <p className="mt-3 text-sm leading-6 text-forge-text-muted">
                {t("landing.costBody", { buildCost: BUILD_CREDIT_COST })}
              </p>
              <p className="mt-3 text-sm leading-6 text-forge-text-muted">
                {t("landing.costBody2")}
              </p>
            </div>
            <div className="rounded-2xl border border-forge-border bg-forge-bg/50 p-5">
              <p className="font-semibold text-forge-text-primary">
                {t("landing.promiseTitle")}
              </p>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-forge-text-muted">
                {PRICING_PROMISE_KEYS.map((key) => (
                  <li key={key}>• {t(key)}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/pricing">
              <Button>{t("landing.viewPlans")}</Button>
            </Link>
            <Link to="/pricing#credits">
              <Button variant="secondary">{t("landing.viewTopUps")}</Button>
            </Link>
          </div>
        </GlassCard>
      </Section>

      <FaqSection />
    </>
  );
}
