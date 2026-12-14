import { useEffect, useRef, useState } from "react";
import { loadScript } from "../../utils/loadScript";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/**
 * Cloudflare's captcha box. `onToken` gets the answer to send with the form, or null when it has run out. An answer works once:
 * give the box a new `key` after each send (hooks/useCaptcha). Nothing is shown until VITE_TURNSTILE_SITE_KEY is set.
 */
export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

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
  return <div ref={box} className="min-h-[65px] w-full" />;
}
