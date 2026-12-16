import { useEffect, useRef, useState } from "react";
import { loadScript } from "../../utils/loadScript";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** The narrowest Cloudflare draws its "flexible" box. */
const MIN_WIDTH = 300;

/**
 * Cloudflare's captcha box. `onToken` gets the answer to send with the form, or null when it has run out. An answer works once:
 * give the box a new `key` after each send (hooks/useCaptcha). Nothing is shown until VITE_TURNSTILE_SITE_KEY is set.
 */
export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  // In a form narrower than Cloudflare's box (a small phone) the box is shown smaller, so it never sticks out.
  useEffect(() => {
    const outer = frame.current;
    if (!siteKey || !outer) return;
    const watch = new ResizeObserver(() => {
      const width = outer.offsetWidth;
      if (box.current) box.current.style.zoom = width > 0 && width < MIN_WIDTH ? String(width / MIN_WIDTH) : "";
    });
    watch.observe(outer);
    return () => watch.disconnect();
  }, [siteKey]);

  useEffect(() => {
    if (!siteKey) return;
    let gone = false;
    let id: string | undefined;
    loadScript(SCRIPT)
      .then(() => {
        if (gone || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, {
          sitekey: siteKey,
          size: "flexible",
          theme: "light",
          callback: (token) => onToken(token),
          "expired-callback": () => onToken(null),
          "error-callback": () => onToken(null),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey, onToken]);

  if (!siteKey) return null;
  if (failed) return <p className="text-center text-xs text-danger">The security check could not load. Check your connection and reload the page.</p>;
  return (
    <div ref={frame} className="w-full">
      <div ref={box} className="min-h-[65px] min-w-[300px]" />
    </div>
  );
}
