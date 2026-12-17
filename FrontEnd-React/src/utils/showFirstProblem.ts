const timers = new WeakMap<Element, number>();
const SHAKE_MS = 500;

/**
 * Shakes a message once, and again the next time even when it says the same words (the class is taken off and put back, by a timer: an
 * animation that is switched off, or a child's own animation, would never say when it ended). Nothing moves for a person who asked their
 * device for less motion.
 */
export function shake(message: Element): void {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  window.clearTimeout(timers.get(message));
  message.classList.remove("shake");
  void (message as HTMLElement).offsetWidth;
  message.classList.add("shake");
  timers.set(
    message,
    window.setTimeout(() => message.classList.remove("shake"), SHAKE_MS)
  );
}

/**
 * The form is long: a problem far up the page is brought into view, or the school would only see that nothing happened. Every message of
 * the form shakes each time Save is pressed, so it is clear what has to be fixed (2026-12-17, the owner). Used by every form of the sign-up
 * and of Add branch.
 */
export function showFirstProblem(): void {
  requestAnimationFrame(() => {
    document.querySelector('[aria-invalid="true"], [data-invalid="true"], form [role="alert"]')?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    document.querySelectorAll('form [role="alert"]').forEach(shake);
  });
}
