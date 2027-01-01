import { useRef, type PointerEvent } from "react";
import { LOGO_MARK_URL } from "../../lib/brandAssets.js";
import { useMotionPreference } from "../../lib/motionPreference.js";
import { cn } from "../../lib/cn.js";

type Size = "hero" | "nav";

const SIZES: Record<Size, string> = {
  /* 180-220px on desktop, 120-150px on phones. */
  hero: "w-[clamp(7.5rem,15vw,13.75rem)]",
  /* Small enough that the crest only glints in the header. */
  nav: "w-11",
};

/**
 * The official metallic emblem.
 *
 * Self-contained on purpose: it renders the artwork directly from the single
 * asset module rather than depending on LogoMark exports, which differ between
 * branches. The pointer tilt and the alpha-masked sheen are decorative only and
 * are switched off when the visitor has asked for reduced motion.
 */
export function HeroEmblem({
  size = "hero",
  className,
}: {
  size?: Size;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const { reduceMotion } = useMotionPreference();

  const handlePointerMove = (event: PointerEvent<HTMLSpanElement>) => {
    if (reduceMotion) return;
    const element = ref.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    /* The header crest gets a much smaller amplitude so it stays subtle. */
    const amplitude = size === "hero" ? 9 : 3.5;
    element.style.setProperty("--tilt-y", `${(x * amplitude).toFixed(2)}deg`);
    element.style.setProperty("--tilt-x", `${(-y * amplitude).toFixed(2)}deg`);
  };

  const handlePointerLeave = () => {
    const element = ref.current;
    if (!element) return;
    element.style.removeProperty("--tilt-x");
    element.style.removeProperty("--tilt-y");
  };

  return (
    <span
      ref={ref}
      className={cn(
        "af-emblem af-emblem-tilt af-emblem-sheen",
        SIZES[size],
        className,
      )}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={
        {
          /* Masks the sheen to the artwork's own alpha channel. */
          "--logo-mask": `url("${LOGO_MARK_URL}")`,
        } as React.CSSProperties
      }
    >
      <img
        src={LOGO_MARK_URL}
        alt="AppForge"
        width={220}
        height={220}
        decoding="async"
        /* Above the fold: never lazy. */
        fetchPriority="high"
      />
    </span>
  );
}
