import { useCallback, useState } from "react";

/**
 * The state behind a form's captcha box (components/shared/Turnstile):
 * `<Turnstile key={captcha.round} onToken={captcha.setToken} />`, send `captcha.token`, then `captcha.reset()`.
 */
export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reset = useCallback(() => {
    setToken(null);
    setRound((n) => n + 1);
  }, []);
  return {
    token,
    setToken,
    round,
    reset,
    /** The form cannot be sent yet: there is a captcha and it has not been answered. */
    waiting: Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY) && !token,
  };
}
