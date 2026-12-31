import { useEffect, type RefObject } from "react";

/**
 * Very subtle scenery drift for the alpine hero.
 *
 * Writes two CSS custom properties on the hero section; the stylesheet turns
 * them into a transform. Pointer movement contributes a few pixels, scrolling
 * contributes a few more, and both are throttled to one animation frame so the
 * handler never runs more than once per paint.
 *
 * Parked entirely when motion is reduced, and the properties are removed on
 * cleanup so a later re-enable starts from a still frame.
 */
export function useHeroParallax(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let frame = 0;
    let offsetX = 0;
    let offsetY = 0;

    const write = () => {
      frame = 0;
      element.style.setProperty("--hero-parallax-x", `${offsetX.toFixed(2)}px`);
      element.style.setProperty("--hero-parallax-y", `${offsetY.toFixed(2)}px`);
    };

    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(write);
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      offsetX = ((event.clientX - rect.left) / rect.width - 0.5) * 14;
      offsetY = ((event.clientY - rect.top) / rect.height - 0.5) * 10;
      schedule();
    };

    const onScroll = () => {
      const rect = element.getBoundingClientRect();
      offsetY = Math.max(-16, Math.min(16, -rect.top * 0.06));
      schedule();
    };

    element.addEventListener("pointermove", onPointerMove);
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      element.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      element.style.removeProperty("--hero-parallax-x");
      element.style.removeProperty("--hero-parallax-y");
    };
  }, [ref, enabled]);
}
