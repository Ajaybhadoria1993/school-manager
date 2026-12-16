import { useLayoutEffect, useRef, type ReactNode } from "react";
import { SoftControls } from "../ui/Input";

/**
 * The frame of every screen of the sign-in family (2026-11-21, from the school's own picture): sign in, register your school, forgot
 * password, choose a new password and set up the school's account. The picture (`School Login.webp`, 2944 x 1400) fills the window as it
 * is, with the logo and the children at the left and a big circle at the right; **the form is a round white card ON that circle** (the user:
 * "wahi login form rakho circle mein hi", then "forget aur registration par bhi same ui rkho, puran hta do": the old split screen with a
 * campus photo and three points is gone). The circle's place and size are worked out from the picture's own numbers (`.login-page` in
 * index.css), so the form stays in the circle however the window is shaped.
 *
 *  - Every form is the circle itself (2026-12-01: the ones with a password, its rules and a confirmation were a card before). A form taller
 *    than its share of the circle (`--lp-fit` in index.css: a notice, an error, a long form in a short window) is shown smaller, so nothing
 *    in the circle ever scrolls.
 *  - A phone, or a window less than 19:10 wide, gets a card in the middle of a sky-blue to white gradient, with the logo in it and no
 *    picture (2026-12-16).
 *  - In a wide window the picture fills it (`.login-picture` in index.css), never cut at a side, so its ring is always behind the form: a
 *    squeeze of under 10% at most, or a trim in a very wide window. The user turned down blur, margins at the sides, a plain 15% stretch
 *    (faces pulled wide) and sky above a picture pushed to the bottom.
 *  - The form's sizes follow the height of the screen (`.login-card` in index.css), and in the circle follow the circle's own size.
 */
export function AuthShell({
  title,
  subtitle,
  extraSubtitle = false,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  /** The line only welcomes: a circle in a short window goes without it. */
  extraSubtitle?: boolean;
  children: ReactNode;
  /** What stands under the form: the way to another screen of the family (the sign-in page has "or" and a way to register). */
  footer?: ReactNode;
}) {
  const frame = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);

  // Measured, not guessed: whatever the form holds, and again when it changes (a notice, an error) or the window does.
  useLayoutEffect(() => {
    const circle = frame.current;
    const form = content.current;
    if (!circle || !form) return;
    const fit = () => {
      // The share is set only where there is a circle; a card on a small screen grows with its form.
      const room = circle.clientHeight * (parseFloat(getComputedStyle(circle).getPropertyValue("--lp-fit")) || 0);
      const height = form.offsetHeight;
      form.style.transform = room > 0 && height > room ? `scale(${room / height})` : "";
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(circle);
    watch.observe(form);
    return () => watch.disconnect();
  }, []);

  return (
    <div className="login-card login-page relative isolate min-h-dvh overflow-hidden bg-[#d6ebfb]">
      {/* The picture: decoration, so no text of its own. */}
      <img
        src="/images/School%20Login.webp"
        alt=""
        aria-hidden
        width={2944}
        height={1400}
        className="login-picture absolute -z-10"
        fetchPriority="high"
        decoding="async"
      />

      <div className="login-slot mx-auto flex min-h-dvh w-full items-center justify-center px-2 py-4 min-[400px]:px-4 sm:px-8 lg:py-6">
        <main
          ref={frame}
          className="login-main rise-in w-full max-w-[34rem] rounded-[1.75rem] border border-white/70 bg-white/95 px-3 pb-[var(--lp-pb)] pt-[var(--lp-pt)] shadow-float backdrop-blur-sm min-[400px]:px-6 sm:px-10"
        >
          <div ref={content} className="login-content">
            {/* The logo is in the picture when the form is in its circle; a card on a small screen has it here. */}
            <img src="/images/educentrex_logo.png" alt="EduCentrex" width={1620} height={1049} className="login-logo mx-auto h-auto w-[var(--lp-logo)]" decoding="async" />

            <p className="login-portal mt-[calc(var(--lp-gap)*0.75)] flex items-center gap-4 text-sm font-semibold text-primary-deep">
              <span aria-hidden className="h-px flex-1 bg-primary-deep/25" />
              Student &amp; School Portal
              <span aria-hidden className="h-px flex-1 bg-primary-deep/25" />
            </p>

            <h1 className="mt-[var(--lp-block)] text-center text-[length:var(--lp-title)] font-bold leading-tight text-primary-deep">{title}</h1>
            {subtitle && (
              <p className={`login-subtitle mt-[calc(var(--lp-gap)*0.5)] text-center text-[15px] text-foreground-muted${extraSubtitle ? " login-subtitle--extra" : ""}`}>{subtitle}</p>
            )}

            <div className="mt-[var(--lp-block)]">
              {/* The tall white boxes with a blue icon inside, like the sign-up form's. */}
              <SoftControls>{children}</SoftControls>
            </div>

            {footer && <div className="login-footer mt-[var(--lp-block)] text-center">{footer}</div>}
          </div>
        </main>
      </div>
    </div>
  );
}
