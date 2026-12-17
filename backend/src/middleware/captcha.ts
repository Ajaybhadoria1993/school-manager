import { timingSafeEqual } from "crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";
import { logger } from "../utils/logger";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** The header the web app sends the widget's answer in. */
export const CAPTCHA_HEADER = "x-captcha-token";
/** The header the mobile app sends APP_CLIENT_KEY in. */
export const APP_KEY_HEADER = "x-app-key";

/** True when no key is asked for, or the request carries it. Compared in constant time, so the key cannot be found by timing. */
function isTheApp(req: Request): boolean {
  if (!env.appClientKey) return true;
  const sent = Buffer.from(req.header(APP_KEY_HEADER) ?? "");
  const kept = Buffer.from(env.appClientKey);
  return sent.length === kept.length && timingSafeEqual(sent, kept);
}

/**
 * Cloudflare Turnstile. Off until TURNSTILE_SECRET_KEY is set.
 *
 * `allowApp`: the mobile app cannot show the widget, so on the routes it uses, a request with no `Origin` header (a browser
 * always sends one on a POST) passes without it. A script can leave that header out too, so while APP_CLIENT_KEY is empty this
 * stops only bots that drive a browser, and the rate limiters remain the guard against the rest. With APP_CLIENT_KEY set, the
 * request must also carry that key in `x-app-key` (the app sends it); one without it is asked for the captcha like a browser.
 */
export function requireCaptcha(options: { allowApp?: boolean } = {}) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!env.turnstileSecretKey) return next();
    if (options.allowApp && !req.headers.origin && isTheApp(req)) return next();

    const token = req.header(CAPTCHA_HEADER);
    if (!token || token.length > 2048) {
      return next(ApiError.badRequest("Please complete the security check and try again.", "CAPTCHA_REQUIRED"));
    }

    try {
      const answer = await fetch(VERIFY_URL, {
        method: "POST",
        body: new URLSearchParams({ secret: env.turnstileSecretKey, response: token, remoteip: req.ip ?? "" }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!answer.ok) throw new Error(`siteverify ${answer.status}`);
      const { success } = (await answer.json()) as { success?: boolean };
      if (!success) return next(ApiError.badRequest("The security check failed. Please try again.", "CAPTCHA_FAILED"));
      next();
    } catch (err) {
      logger.error("Could not check the captcha", err);
      next(new ApiError(503, "The security check is not available right now. Please try again.", undefined, "CAPTCHA_UNAVAILABLE"));
    }
  };
}
