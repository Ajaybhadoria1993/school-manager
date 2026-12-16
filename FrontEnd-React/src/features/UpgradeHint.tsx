import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { Lock } from "lucide-react";
import { cn } from "../utils/helpers";
import type { CoverBox } from "../types/features";
import { UPGRADE_WORDS, isPathOff, useFeaturesOff } from "./featureFlags";

/** The smallest the cover is drawn, so its words fit over a small icon too. */
const MIN_WIDTH = 160;
const MIN_HEIGHT = 34;

function boxOf(element: Element): CoverBox {
  const r = element.getBoundingClientRect();
  const width = Math.max(r.width, MIN_WIDTH);
  const height = Math.max(r.height, MIN_HEIGHT);
  const inside = (at: number, size: number, room: number) => Math.min(Math.max(at, 4), Math.max(room - size - 4, 4));
  return { width, height, left: inside(r.left - (width - r.width) / 2, width, window.innerWidth), top: inside(r.top - (height - r.height) / 2, height, window.innerHeight) };
}

/**
 * Over whatever of a switched off feature the mouse is on (a greyed control, a menu row, a tile, the chat button): a blurred cover of the
 * same place with "Upgrade your plan". One cover for the whole app, so no greyed thing's own fading or clipping touches it. It also keeps a
 * click on a switched off link from going anywhere.
 */
export function UpgradeHint() {
  const off = useFeaturesOff();
  const { pathname } = useLocation();
  const [box, setBox] = useState<CoverBox | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setShown(false);
  }, [pathname]);

  useEffect(() => {
    if (off.length === 0) return;

    const linkOff = (from: Element) => {
      const link = from.closest("a[href]");
      return link && isPathOff((link.getAttribute("href") ?? "").split(/[?#]/)[0], off) ? link : null;
    };
    const deadUnder = (target: EventTarget | null) => (target instanceof Element ? (target.closest("[data-feature-off]") ?? linkOff(target)) : null);

    let current: Element | null = null;
    const hide = () => {
      current = null;
      setShown(false);
    };
    const over = (event: Event) => {
      const found = deadUnder(event.target);
      if (!found) return hide();
      if (found === current) return;
      current = found;
      setBox(boxOf(found));
      setShown(true);
    };
    const click = (event: Event) => {
      if (event.target instanceof Element && linkOff(event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    document.addEventListener("mouseover", over);
    document.addEventListener("click", click, true);
    document.documentElement.addEventListener("mouseleave", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("mouseover", over);
      document.removeEventListener("click", click, true);
      document.documentElement.removeEventListener("mouseleave", hide);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
    // A new page starts the watching afresh, so the same row under the mouse is covered again.
  }, [off, pathname]);

  if (off.length === 0 || !box) return null;
  return (
    <div
      aria-hidden={!shown}
      data-testid="upgrade-hint"
      style={box}
      className={cn(
        "pointer-events-none fixed z-[1000] flex items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-xl border border-primary/30 bg-surface/70 text-sm font-bold text-primary shadow-card backdrop-blur-[3px] transition-[opacity,transform] duration-300 ease-out print:hidden",
        shown ? "scale-100 opacity-100" : "scale-95 opacity-0",
      )}
    >
      <Lock className="size-4" aria-hidden />
      {UPGRADE_WORDS}
    </div>
  );
}
