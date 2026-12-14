import { useEffect } from "react";
import { usePingActivityMutation } from "../redux/api/loginActivityApi";
import type { UserRole } from "../types";

/** Whose use of the software the school admin sees: the people who work there (the server keeps no others). */
const WATCHED: readonly UserRole[] = ["teacher", "principal", "accountant", "receptionist", "management", "staff"];
const EVERY_MS = 60_000;
/** A tab left open with nobody at it stops counting after this. */
const IDLE_MS = 3 * 60_000;
const SIGNS_OF_LIFE = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;

/**
 * "My screen is in use" (docs/login-activity.md): told when the app is opened and then once a minute, only while the tab is in front and
 * the person has moved, typed or scrolled lately.
 */
export function useActivityPing(role: UserRole | undefined): void {
  const [ping] = usePingActivityMutation();
  const watched = !!role && WATCHED.includes(role);

  useEffect(() => {
    if (!watched) return;
    let lastSign = Date.now();
    const alive = () => {
      lastSign = Date.now();
    };
    const tell = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastSign > IDLE_MS) return;
      void ping();
    };
    for (const sign of SIGNS_OF_LIFE) window.addEventListener(sign, alive, { capture: true, passive: true });
    tell();
    const timer = window.setInterval(tell, EVERY_MS);
    return () => {
      window.clearInterval(timer);
      for (const sign of SIGNS_OF_LIFE) window.removeEventListener(sign, alive, { capture: true });
    };
  }, [watched, ping]);
}
