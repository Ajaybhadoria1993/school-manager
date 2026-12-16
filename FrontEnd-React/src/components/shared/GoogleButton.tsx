import { useEffect, useRef, useState } from "react";
import { loadScript } from "../../utils/loadScript";

const SCRIPT = "https://accounts.google.com/gsi/client";

/**
 * Google's own "Sign in with Google" button (Google Identity Services). It gives a signed ID token, which the server checks.
 * Nothing is shown until VITE_GOOGLE_CLIENT_ID is set.
 */
export function GoogleButton({ text, onCredential }: { text: "signin_with" | "signup_with"; onCredential: (credential: string) => void }) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // Google keeps the callback it was given, so it goes through a ref: the latest one is always called.
  const latest = useRef(onCredential);
  useEffect(() => {
    latest.current = onCredential;
  });

  useEffect(() => {
    if (!clientId) return;
    let gone = false;
    let watch: ResizeObserver | undefined;
    const target = box.current;
    loadScript(SCRIPT)
      .then(() => {
        const google = window.google?.accounts.id;
        if (gone || !target || !google) return;
        google.initialize({ client_id: clientId, callback: ({ credential }) => latest.current(credential) });
        let drawn = 0;
        const draw = () => {
          // Google draws the button itself, between 200 and 400 pixels wide, and never resizes it: a new width is a new button.
          const width = Math.min(400, Math.max(200, target.offsetWidth));
          if (width === drawn) return;
          drawn = width;
          target.replaceChildren();
          google.renderButton(target, { type: "standard", theme: "outline", size: "large", shape: "pill", text, width });
        };
        draw();
        watch = new ResizeObserver(draw);
        watch.observe(target);
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      watch?.disconnect();
      target?.replaceChildren();
    };
  }, [clientId, text]);

  if (!clientId) return null;
  if (failed) return <p className="text-center text-xs text-foreground-muted">Google sign-in could not load. Check your connection.</p>;
  return <div ref={box} className="flex min-h-10 w-full min-w-0 justify-center overflow-hidden" />;
}
